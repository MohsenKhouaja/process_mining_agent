"""Advisory/structural SQL check. sqlglot decides *safety* (one read-only statement) and extracts names
for warnings; it never rejects a query for grammar. DuckDB's EXPLAIN is the real validity check."""
from __future__ import annotations

import re
from dataclasses import dataclass, field

import sqlglot
from sqlglot import exp
from sqlglot.errors import SqlglotError

DEFAULT_LIMIT = 500
ALLOWED_FIRST = {"select", "with", "from", "values", "(", "table"}
FORBIDDEN_FUNCS = re.compile(
    r"\b(read_[a-z_]+|[a-z_]*_scan|glob|getenv|current_setting|load_extension|install_extension|"
    r"query_table|query|write_[a-z_]+|sniff_csv|duckdb_secrets|which_secret|read)\s*\(", re.I)
FILE_IN_FROM = re.compile(r"\b(from|join)\s+('|\"[^\"]*\.(csv|parquet|json|tsv|gz|db|duckdb)\")", re.I)


@dataclass
class Guard:
    ok: bool
    parsed: bool = False
    sql: str = ""
    reason: str = ""
    tables: list[str] = field(default_factory=list)
    string_literals: list[str] = field(default_factory=list)
    identifiers: list[str] = field(default_factory=list)
    base_sql: str = ""          # the query without an injected LIMIT
    injected_limit: bool = False
    malformed: bool = False     # the text is broken (unbalanced quote), not a wrong query: don't charge the budget


def _mask(sql: str) -> str:
    """Blank out string literals, quoted identifiers and comments so keyword/`;` scans can't be fooled."""
    out, i, n = [], 0, len(sql)
    while i < n:
        c = sql[i]
        if c == "'" or c == '"':
            j = i + 1
            while j < n:
                if sql[j] == c:
                    if j + 1 < n and sql[j + 1] == c:
                        j += 2
                        continue
                    break
                j += 1
            out.append(" " + "x" * max(0, j - i - 1) + " ")
            i = j + 1
        elif sql.startswith("--", i):
            j = sql.find("\n", i)
            i = n if j < 0 else j
        elif sql.startswith("/*", i):
            j = sql.find("*/", i + 2)
            i = n if j < 0 else j + 2
            out.append(" ")
        else:
            out.append(c)
            i += 1
    return "".join(out)


def open_quote(sql: str) -> str | None:
    """The quote character the query ends inside (an unterminated '...' literal or "..." identifier), else None.
    Comments are skipped; doubled quotes inside a literal or identifier are escapes."""
    i, n = 0, len(sql)
    while i < n:
        c = sql[i]
        if c == "'" or c == '"':
            j = i + 1
            while j < n:
                if sql[j] == c:
                    if j + 1 < n and sql[j + 1] == c:
                        j += 2
                        continue
                    break
                j += 1
            if j >= n:
                return c
            i = j + 1
        elif sql.startswith("--", i):
            j = sql.find("\n", i)
            i = n if j < 0 else j
        elif sql.startswith("/*", i):
            j = sql.find("*/", i + 2)
            i = n if j < 0 else j + 2
        else:
            i += 1
    return None


def _strip_trailing_semicolon(sql: str) -> str:
    s = sql.rstrip()
    while s.endswith(";"):
        s = s[:-1].rstrip()
    return s


def _has_top_level_limit_text(masked: str) -> bool:
    depth = 0
    pos = []
    for m in re.finditer(r"[()]|\blimit\b", masked, re.I):
        t = m.group(0)
        if t == "(":
            depth += 1
        elif t == ")":
            depth -= 1
        elif depth == 0:
            pos.append(m.start())
    return bool(pos)


def structural_check(query: str) -> Guard:
    raw = (query or "").strip()
    masked = _mask(raw).strip()
    if not masked.strip(" ;\n\t"):
        return Guard(False, reason="Empty query.")
    q = open_quote(raw)
    if q:
        kind = "double quote (\")" if q == '"' else "single quote (')"
        return Guard(False, malformed=True, reason=f"Unbalanced {kind}: a quoted literal or identifier is never closed. "
                                   "Check the end of the query for a stray quote.")
    body_masked = _strip_trailing_semicolon(masked)
    if ";" in body_masked:
        return Guard(False, reason="Send exactly one statement (one query per run_sql call).")
    first = re.match(r"\(*\s*([a-zA-Z_]+)", body_masked)
    kw = first.group(1).lower() if first else ""
    if kw not in ALLOWED_FIRST:
        return Guard(False, reason="Only SELECT / WITH / FROM / VALUES queries are allowed (read-only).")
    if FORBIDDEN_FUNCS.search(body_masked) or FILE_IN_FROM.search(_mask_keep_quotes(raw)):
        return Guard(False, reason="File access and system functions (read_*, *_scan, glob, getenv, files in FROM) are not allowed.")

    sql = _strip_trailing_semicolon(raw)
    parsed = False
    tables: list[str] = []
    literals: list[str] = []
    idents: list[str] = []
    has_limit: bool
    try:
        trees = [t for t in sqlglot.parse(sql, read="duckdb") if t is not None]
        parsed = True
    except SqlglotError:
        trees = []
    if parsed:
        if len(trees) != 1:
            return Guard(False, reason="Send exactly one statement (one query per run_sql call).")
        root = trees[0]
        safe_roots = (exp.Select, exp.Union, exp.Subquery, exp.Values, exp.Table)
        if not isinstance(root, safe_roots) or isinstance(root, (exp.Command, exp.Create, exp.Insert, exp.Update, exp.Delete, exp.Drop)):
            return Guard(False, reason="Only SELECT / WITH / FROM / VALUES queries are allowed (read-only).")
        for bad in (exp.Insert, exp.Update, exp.Delete, exp.Drop, exp.Create, exp.Command, exp.Alter):
            if root.find(bad):
                return Guard(False, reason="Only SELECT / WITH / FROM / VALUES queries are allowed (read-only).")
        tables = sorted({t.name for t in root.find_all(exp.Table) if t.name})
        literals = [l.this for l in root.find_all(exp.Literal) if l.is_string]
        idents = sorted({c.name for c in root.find_all(exp.Column)})
        has_limit = bool(root.args.get("limit")) or bool(root.args.get("fetch"))
        if isinstance(root, exp.Subquery):
            has_limit = _has_top_level_limit_text(body_masked)
    else:
        has_limit = _has_top_level_limit_text(body_masked)
        literals = re.findall(r"'((?:[^']|'')*)'", raw)
    final = sql if has_limit else f"{sql}\nLIMIT {DEFAULT_LIMIT}"
    return Guard(True, parsed=parsed, sql=final, tables=tables, string_literals=literals, identifiers=idents,
                 base_sql=sql, injected_limit=not has_limit)


def _mask_keep_quotes(sql: str) -> str:
    """Comments removed but quotes kept (to spot `FROM 'file.csv'`)."""
    sql = re.sub(r"--[^\n]*", " ", sql)
    return re.sub(r"/\*.*?\*/", " ", sql, flags=re.S)
