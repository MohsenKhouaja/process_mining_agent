FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:0.8 /uv /uvx /bin/
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy PYTHONUNBUFFERED=1 \
    UV_TOOL_DIR=/opt/uv/tools UV_CACHE_DIR=/opt/uv/cache HOME=/app/home \
    OBSERVE_STATE_DIR=/app/state OBSERVE_PREPARED_DIR=/app/datasets
WORKDIR /app
RUN mkdir -p /app/home /app/state
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY src ./src
COPY datasets.yaml ./
COPY cost_defaults ./cost_defaults
RUN uv sync --frozen --no-dev
# Pre-warm the two pinned MCP servers so the container starts offline-safe and fast.
RUN uvx mcp-server-motherduck==1.1.1 --help >/dev/null 2>&1 || true; \
    uvx --with pyarrow pm4py-mcp==0.4.1 --help >/dev/null 2>&1 || true
EXPOSE 8000
CMD ["uv", "run", "--no-sync", "uvicorn", "observe.api.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
