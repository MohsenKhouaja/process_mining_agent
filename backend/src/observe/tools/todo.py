"""todo_write: the model's planning checklist (replaces the list wholesale)."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from observe.tools.base import ToolContext, ToolResult


class Todo(BaseModel):
    id: str
    content: str = Field(max_length=120)
    status: Literal["pending", "in_progress", "completed"]


class TodoWriteArgs(BaseModel):
    todos: list[Todo] = Field(max_length=8)


async def todo_write(ctx: ToolContext, todos: list[dict]) -> ToolResult:
    try:
        parsed = TodoWriteArgs(todos=todos).todos
    except Exception as e:  # noqa: BLE001
        return ToolResult(f"Invalid todo list: {e}", None, is_error=True)
    if sum(t.status == "in_progress" for t in parsed) > 1:
        return ToolResult("At most one todo may be in_progress. Fix the list and call todo_write again.", None, is_error=True)
    data = [t.model_dump() for t in parsed]
    ctx.emit({"type": "data-todos", "id": "todos", "data": {"todos": data}})
    return ToolResult("Todos updated.", {"kind": "todos", "count": len(data)}, state_update={"todos": data})
