import { Todo, Usage } from "./schema";

export type ToolState = "input-streaming" | "input-available" | "output-available" | "output-error";
export type TextPart = { type: "text"; text: string; textId: string };
export type ToolPart = {
  type: "tool";
  toolCallId: string;
  toolName: string;
  state: ToolState;
  input?: unknown;
  output?: unknown;
  errorText?: string;
  /** latest transient progress message (data-status) */
  status?: string;
};
export type Part = TextPart | ToolPart;

export type TurnError = { errorText: string; code?: string };
export type AssistantTurn = {
  id: string;
  parts: Part[];
  todos: Todo[] | null;
  usage: Usage | null;
  error: TurnError | null;
  done: boolean;
  /** The visitor pressed Stop: the turn ended early, and what arrived so far is kept. */
  stopped?: boolean;
};

export type WireEvent = { type: string; [k: string]: unknown };

export const newTurn = (id = "pending"): AssistantTurn => ({ id, parts: [], todos: null, usage: null, error: null, done: false });

const str = (v: unknown): string => (typeof v === "string" ? v : "");

function mapTool(parts: Part[], id: string, f: (p: ToolPart) => ToolPart, create?: () => ToolPart): Part[] {
  const i = parts.findIndex((p) => p.type === "tool" && p.toolCallId === id);
  if (i < 0) return create ? [...parts, create()] : parts;
  return parts.map((p, j) => (j === i && p.type === "tool" ? f(p) : p));
}

/** Pure fold of one wire event into the turn. Unknown events are ignored (forward compatible). */
export function applyEvent(turn: AssistantTurn, ev: WireEvent): AssistantTurn {
  switch (ev.type) {
    case "start":
      return { ...turn, id: str(ev.messageId) || turn.id };
    case "text-start":
      return { ...turn, parts: [...turn.parts, { type: "text", text: "", textId: str(ev.id) }] };
    case "text-delta": {
      // Text ids restart at every model step (t_1, t_2… per step), so the same id can appear twice in one turn.
      // A delta belongs to the newest text part with its id, never to every part that shares it.
      const id = str(ev.id);
      const i = turn.parts.findLastIndex((p) => p.type === "text" && p.textId === id);
      const parts =
        i >= 0
          ? turn.parts.map((p, j) => (j === i && p.type === "text" ? { ...p, text: p.text + str(ev.delta) } : p))
          : [...turn.parts, { type: "text" as const, text: str(ev.delta), textId: id }];
      return { ...turn, parts };
    }
    case "tool-input-start": {
      const id = str(ev.toolCallId);
      return {
        ...turn,
        parts: mapTool(
          turn.parts,
          id,
          (p) => p,
          () => ({ type: "tool", toolCallId: id, toolName: str(ev.toolName), state: "input-streaming" }),
        ),
      };
    }
    case "tool-input-available": {
      const id = str(ev.toolCallId);
      return {
        ...turn,
        parts: mapTool(
          turn.parts,
          id,
          (p) => ({ ...p, input: ev.input, state: "input-available" }),
          () => ({ type: "tool", toolCallId: id, toolName: str(ev.toolName), state: "input-available", input: ev.input }),
        ),
      };
    }
    case "data-status": {
      const d = (ev.data ?? {}) as { toolCallId?: string; message?: string };
      return { ...turn, parts: mapTool(turn.parts, str(d.toolCallId), (p) => ({ ...p, status: d.message })) };
    }
    case "tool-output-available":
      return {
        ...turn,
        parts: mapTool(turn.parts, str(ev.toolCallId), (p) => ({ ...p, output: ev.output, state: "output-available", status: undefined })),
      };
    case "tool-output-error":
      return {
        ...turn,
        parts: mapTool(turn.parts, str(ev.toolCallId), (p) => ({ ...p, errorText: str(ev.errorText), state: "output-error", status: undefined })),
      };
    case "data-todos": {
      const todos = Todo.array().safeParse((ev.data as { todos?: unknown } | undefined)?.todos);
      return todos.success ? { ...turn, todos: todos.data } : turn;
    }
    case "data-usage": {
      const u = Usage.safeParse(ev.data);
      return u.success ? { ...turn, usage: u.data } : turn;
    }
    case "error":
      return { ...turn, error: { errorText: str(ev.errorText) || "Something went wrong.", code: typeof ev.code === "string" ? ev.code : undefined } };
    case "finish":
      return { ...turn, done: true };
    default:
      return turn;
  }
}

export const foldTurn = (events: WireEvent[]): AssistantTurn => events.reduce(applyEvent, newTurn());

/** Stored assistant message (GET /api/threads/{id}) → AssistantTurn. */
export type StoredPart =
  | { type: "text"; text: string }
  | { type: "todos"; todos: unknown }
  | { type: "tool"; toolCallId: string; toolName: string; state?: string; input?: unknown; output?: unknown; errorText?: string };
export type StoredMessage = { id: string; role: "user" | "assistant"; parts: StoredPart[]; metadata?: { usage?: unknown; error?: TurnError } };

export function turnFromStored(m: StoredMessage): AssistantTurn {
  const parts: Part[] = [];
  let todos: Todo[] | null = null;
  m.parts.forEach((p, i) => {
    if (p.type === "text") parts.push({ type: "text", text: p.text, textId: `h${i}` });
    else if (p.type === "tool" && (p.state === "output-available" || p.state === "output-error"))
      // a tool that never finished (the turn was stopped) is left out rather than shown loading forever
      parts.push({ type: "tool", toolCallId: p.toolCallId, toolName: p.toolName, state: p.state, input: p.input, output: p.output, errorText: p.errorText });
    else if (p.type === "todos") {
      const t = Todo.array().safeParse(p.todos);
      if (t.success) todos = t.data;
    }
  });
  const usage = Usage.safeParse(m.metadata?.usage);
  return { id: m.id, parts, todos, usage: usage.success ? usage.data : null, error: m.metadata?.error ?? null, done: true };
}
