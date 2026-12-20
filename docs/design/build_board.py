"""Regenerate board.html from board.template.html, injecting the Mermaid blocks of UX_STORY.md."""
import html, pathlib, re

here = pathlib.Path(__file__).parent
doc = (here / "UX_STORY.md").read_text()
parts = []
for m in re.finditer(r"^### (6\.\d [^\n]+)\n+```mermaid\n(.*?)```", doc, re.S | re.M):
    parts.append(f'<div class="dia"><h4>{html.escape(m.group(1))}</h4><pre class="mermaid">{html.escape(m.group(2))}</pre></div>')
tpl = (here / "board.template.html").read_text()
(here / "board.html").write_text(tpl.replace("<!--DIAGRAMS-->", "\n".join(parts)))
print(f"board.html written with {len(parts)} diagrams")
