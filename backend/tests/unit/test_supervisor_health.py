"""Health checks report liveness without queueing behind running MCP calls."""


async def test_health_does_not_wait_behind_a_running_call():
    import asyncio

    from observe.mcp.supervisor import McpSupervisor, ServerSpec

    sup = McpSupervisor([ServerSpec("pm4py", "true", [])])
    srv = sup._servers["pm4py"]
    srv.session = object()           # looks alive
    srv.task = asyncio.get_running_loop().create_future()
    async with srv.lock:             # a long call holds the lock
        h = await asyncio.wait_for(sup.health(), 0.5)
    assert h == {"pm4py": "up"}
