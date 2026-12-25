"use client";

import { AssistantRuntimeProvider, useExternalStoreRuntime, type AppendMessage, type ThreadMessageLike } from "@assistant-ui/react";
import type { ChatState, UiMessage } from "@/lib/useObserveChat";
import { Thread } from "./Thread";

type Json = string | number | boolean | null | Json[] | { [k: string]: Json };

export function convert(m: UiMessage): ThreadMessageLike {
  if (m.role === "user") return { id: m.id, role: "user", content: [{ type: "text", text: m.text }] };
  const t = m.turn;
  const content: Exclude<ThreadMessageLike["content"], string>[number][] = [];
  for (const p of t.parts) {
    if (p.type === "text") content.push({ type: "text", text: p.text });
    else
      content.push({
        type: "tool-call",
        toolCallId: p.toolCallId,
        toolName: p.toolName,
        args: ((p.input ?? {}) as Record<string, Json>) ?? {},
        result: p.state === "output-available" ? (p.output ?? {}) : p.state === "output-error" ? { error: p.errorText ?? "failed" } : undefined,
        isError: p.state === "output-error",
      });
  }
  return { id: m.id, role: "assistant", content, status: t.done ? { type: "complete", reason: "stop" } : { type: "running" } };
}

const textOf = (a: AppendMessage) => a.content.map((p) => (p.type === "text" ? p.text : "")).join("");

/** The running conversation. Loaded on its own (see ChatApp), so nothing on the company page may import it directly. */
export default function Conversation({ chat }: { chat: ChatState }) {
  const runtime = useExternalStoreRuntime<UiMessage>({
    messages: chat.messages,
    isRunning: chat.running,
    convertMessage: convert,
    onNew: async (a) => chat.send(textOf(a)),
    onCancel: async () => chat.cancel(),
  });
  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <Thread chat={chat} />
    </AssistantRuntimeProvider>
  );
}
