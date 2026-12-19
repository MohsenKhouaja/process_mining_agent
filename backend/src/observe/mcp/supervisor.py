"""Long-lived stdio MCP sessions owned by the FastAPI lifespan.

Each server runs in its own runner task, which owns the stdio/session context managers (anyio cancel
scopes must be entered and exited by one task). Calls are serialized by a per-server lock; a timeout or a
broken pipe restarts the server and raises `TransientToolError` so the calling tool can retry once.
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import shlex
from dataclasses import dataclass, field
from typing import Any

import anyio
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from mcp.shared.exceptions import MCPError as McpError

from observe.config import get_dataset

log = logging.getLogger("observe.mcp")


class TransientToolError(Exception):
    """A timeout or crash; the server was restarted. Safe to retry once."""


@dataclass
class ServerSpec:
    name: str
    command: str
    args: list[str]
    env: dict[str, str] = field(default_factory=dict)


@dataclass
class McpResult:
    is_error: bool
    text: str
    structured: dict[str, Any] | None = None


def _cmd(env_name: str, default: str) -> list[str]:
    return shlex.split(os.environ.get(env_name, default))


def default_specs(dataset_ids: list[str]) -> list[ServerSpec]:
    """One MotherDuck process per dataset (read-only, 20 s timeout) plus one shared pm4py process."""
    md = _cmd("OBSERVE_MOTHERDUCK_CMD", "uvx mcp-server-motherduck==1.1.1")
    pm = _cmd("OBSERVE_PM4PY_CMD", "uvx --with pyarrow pm4py-mcp==0.4.1")
    env = {"HOME": os.environ.get("OBSERVE_MCP_HOME", os.environ.get("HOME", "/tmp"))}
    specs = []
    for d in dataset_ids:
        db = str(get_dataset(d).duckdb_path)
        specs.append(ServerSpec(
            f"md-{d}", md[0],
            md[1:] + ["--db-path", db, "--max-rows", "1024", "--max-chars", "50000", "--query-timeout", "20"], env))
    specs.append(ServerSpec("pm4py", pm[0], pm[1:], env))
    return specs


class _Server:
    def __init__(self, spec: ServerSpec):
        self.spec = spec
        self.session: ClientSession | None = None
        self.lock = asyncio.Lock()
        self.task: asyncio.Task | None = None
        self.ready = asyncio.Event()
        self.stop = asyncio.Event()
        self.error: BaseException | None = None


class McpSupervisor:
    def __init__(self, specs: list[ServerSpec]):
        self._servers = {s.name: _Server(s) for s in specs}

    @property
    def names(self) -> list[str]:
        return list(self._servers)

    async def start(self, eager: list[str] | None = None) -> None:
        """Start the given servers (default all); the rest start on first call (lazy, saves memory)."""
        names = eager if eager is not None else list(self._servers)
        await asyncio.gather(*(self._start(self._servers[n]) for n in names))

    async def _start(self, srv: _Server) -> None:
        srv.ready, srv.stop, srv.error, srv.session = asyncio.Event(), asyncio.Event(), None, None
        srv.task = asyncio.create_task(self._run(srv), name=f"mcp-{srv.spec.name}")
        await asyncio.wait_for(srv.ready.wait(), timeout=120)
        if srv.session is None:
            raise RuntimeError(f"MCP server {srv.spec.name} failed to start: {srv.error!r}")

    async def _run(self, srv: _Server) -> None:
        spec = srv.spec
        params = StdioServerParameters(command=spec.command, args=spec.args, env={**os.environ, **spec.env})
        try:
            with open(os.devnull, "w") as devnull:
                async with stdio_client(params, errlog=devnull) as (r, w):
                    async with ClientSession(r, w) as s:
                        await s.initialize()
                        srv.session = s
                        srv.ready.set()
                        await srv.stop.wait()
        except BaseException as e:  # noqa: BLE001 - recorded, surfaced on the next call
            srv.error = e
            log.warning("mcp %s stopped: %r", spec.name, e)
        finally:
            srv.session = None
            srv.ready.set()

    async def _stop_server(self, srv: _Server) -> None:
        srv.stop.set()
        if srv.task:
            try:
                await asyncio.wait_for(srv.task, timeout=10)
            except (asyncio.TimeoutError, Exception):  # noqa: BLE001
                srv.task.cancel()
        srv.task = None

    async def restart(self, name: str) -> None:
        srv = self._servers[name]
        await self._stop_server(srv)
        await self._start(srv)

    async def stop(self) -> None:
        await asyncio.gather(*(self._stop_server(s) for s in self._servers.values()), return_exceptions=True)

    async def call(self, server: str, tool: str, args: dict[str, Any], timeout: float = 60.0) -> McpResult:
        srv = self._servers[server]
        async with srv.lock:
            if srv.session is None:
                await self._start(srv)
            try:
                res = await asyncio.wait_for(srv.session.call_tool(tool, args), timeout=timeout)  # type: ignore[union-attr]
            except (asyncio.TimeoutError, anyio.ClosedResourceError, anyio.BrokenResourceError,
                    BrokenPipeError, EOFError, McpError, ConnectionError) as e:
                log.warning("mcp %s.%s failed (%r); restarting", server, tool, e)
                try:
                    await self.restart(server)
                finally:
                    pass
                raise TransientToolError(f"{server}.{tool}: {type(e).__name__}") from e
        text = "\n".join(c.text for c in res.content if getattr(c, "text", None))
        structured = res.structured_content
        if isinstance(structured, dict) and set(structured) == {"result"} and isinstance(structured["result"], str):
            try:
                structured = json.loads(structured["result"])
            except json.JSONDecodeError:
                pass
        if structured is None:
            try:
                parsed = json.loads(text)
                structured = parsed if isinstance(parsed, dict) else None
            except (json.JSONDecodeError, TypeError):
                structured = None
        return McpResult(is_error=bool(res.is_error), text=text, structured=structured)

    async def health(self) -> dict[str, str]:
        out = {}
        for name, srv in self._servers.items():
            if srv.session is None and srv.task is None:
                out[name] = "idle"
                continue
            try:
                tool, args = ("ping", {}) if name == "pm4py" else ("list_databases", {})
                r = await self.call(name, tool, args, timeout=10)
                out[name] = "down" if r.is_error else "up"
            except Exception:  # noqa: BLE001
                out[name] = "down"
        return out
