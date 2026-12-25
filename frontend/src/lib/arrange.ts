import { resolveBlock } from "./blocks";
import { isHiddenStep } from "./steps";
import type { AssistantTurn, Part, TextPart, ToolPart } from "./wire/reducer";

/** Visuals a tool step draws once finished (charts, tiles, tables); 0 for steps that only show a line. */
export function visualCount(p: Part): number {
  if (p.type !== "tool" || p.state !== "output-available" || isHiddenStep(p)) return 0;
  const o = p.output as { kind?: unknown; blocks?: unknown; block?: unknown } | null | undefined;
  if (o?.kind === "chart") return resolveBlock(o.block).view === "error" ? 0 : 1;
  if ((o?.kind === "analysis" || o?.kind === "cost") && Array.isArray(o.blocks)) return o.blocks.filter((b) => resolveBlock(b).view !== "error").length;
  return 0;
}

const isCost = (p: Part) => p.type === "tool" && p.state === "output-available" && (p.output as { kind?: unknown } | null)?.kind === "cost";

/** Steps a reader would count: tool lines that are shown (not the plan, not hidden failures). */
export const shownSteps = (parts: Part[]) => parts.filter((p): p is ToolPart => p.type === "tool" && p.toolName !== "todo_write" && !isHiddenStep(p)).length;

export type Arranged = { lead: TextPart; open: Part[]; folded: Part[] };

/** A finished answer with more visuals than this leads with its conclusion and folds the work. */
export const MANY_VISUALS = 3;

/**
 * Answer first. A long finished answer (more than three visuals) is reordered so its closing text comes first, the
 * money estimate (or, without one, the first visual) stays open under it, and every other step folds away.
 * Returns null when the turn reads fine in stream order: still running, stopped, failed, short, or with no closing text.
 */
export function arrangeTurn(turn: AssistantTurn): Arranged | null {
  if (!turn.done || turn.error || turn.stopped) return null;
  const parts = turn.parts;
  if (parts.reduce((n, p) => n + visualCount(p), 0) <= MANY_VISUALS) return null;
  const lastTool = parts.findLastIndex((p) => p.type === "tool");
  const leadAt = parts.findLastIndex((p) => p.type === "text" && p.text.trim().length > 0);
  if (leadAt < 0 || leadAt < lastTool) return null;
  const lead = parts[leadAt] as TextPart;
  const rest = parts.filter((_, i) => i !== leadAt);
  let open = rest.filter(isCost);
  if (!open.length) {
    const first = rest.find((p) => visualCount(p) > 0);
    open = first ? [first] : [];
  }
  return { lead, open, folded: rest.filter((p) => !open.includes(p)) };
}
