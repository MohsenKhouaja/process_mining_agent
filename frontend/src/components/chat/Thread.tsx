"use client";

import { MessagePrimitive, ThreadPrimitive, useAuiState } from "@assistant-ui/react";
import { AlertCircle, Circle, CircleCheck, CircleDot, RotateCw } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Mascot } from "@/components/brand/Mascot";
import { ToolStep } from "@/components/tools/ToolStep";
import type { ChatState } from "@/lib/useObserveChat";
import type { AssistantTurn } from "@/lib/wire/reducer";
import { Composer } from "./Composer";
import { CurrentTurnContext, useRetry, useTurns } from "./context";

function Markdown({ text }: { text: string }) {
  return (
    <div className="prose-chat">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
    </div>
  );
}

function Todos({ turn }: { turn: AssistantTurn }) {
  if (!turn.todos?.length) return null;
  return (
    <ul className="space-y-1.5 rounded-lg border border-dashed bg-muted/40 px-3.5 py-3 text-[0.8125rem]" aria-label="Plan">
      {turn.todos.map((t) => (
        <li key={t.id} className="flex items-start gap-2">
          {t.status === "completed" ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-good" aria-label="Done" /> : t.status === "in_progress" ? <CircleDot className="mt-0.5 size-4 shrink-0 text-primary" aria-label="In progress" /> : <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-label="To do" />}
          <span className={t.status === "completed" ? "text-muted-foreground" : ""}>{t.content}</span>
        </li>
      ))}
    </ul>
  );
}

const ERROR_TEXT: Record<string, string> = {
  budget_exhausted: "The demo is out of credit right now. Please try again later.",
  provider_unavailable: "The model provider is unavailable. Please retry in a moment.",
};

function Footer({ turn }: { turn: AssistantTurn }) {
  const { retry, canRetry } = useRetry();
  const limited = turn.usage?.limitHit;
  return (
    <>
      {turn.error && (
        <div role="alert" className="flex items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
          <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
          <div className="flex-1">
            <p>{ERROR_TEXT[turn.error.code ?? ""] ?? turn.error.errorText}</p>
            {canRetry && turn.error.code !== "budget_exhausted" && (
              <button type="button" onClick={retry} className="mt-2.5 inline-flex h-8 items-center gap-1.5 rounded-md border bg-card px-3 text-xs font-medium transition-colors hover:bg-muted">
                <RotateCw className="size-3.5" aria-hidden /> Retry
              </button>
            )}
          </div>
        </div>
      )}
      {limited && <p className="text-xs text-muted-foreground">This answer stopped early to stay within the step limit. Ask a narrower follow-up for more detail.</p>}
    </>
  );
}

function AssistantMessage() {
  const id = useAuiState((s) => s.message.id);
  const turn = useTurns()[id];
  if (!turn) return null;
  const working = !turn.error && !turn.done;
  const empty = turn.parts.length === 0 && working;
  return (
    <MessagePrimitive.Root className="flex gap-3 py-4 sm:gap-4" data-role="assistant">
      <Mascot state={working ? "thinking" : "idle"} className="mt-0.5 size-7 shrink-0" />
      <div className="min-w-0 flex-1 space-y-3">
        <CurrentTurnContext.Provider value={turn}>
          <Todos turn={turn} />
          {empty && (
            <p className="flex h-7 items-center text-sm text-muted-foreground" role="status">
              Thinking…
            </p>
          )}
          <MessagePrimitive.Parts components={{ Text: ({ text }) => <Markdown text={text} />, tools: { Fallback: ({ toolCallId }) => <ToolStep toolCallId={toolCallId} /> } }} />
          <Footer turn={turn} />
        </CurrentTurnContext.Provider>
      </div>
    </MessagePrimitive.Root>
  );
}

function UserMessage() {
  return (
    <MessagePrimitive.Root className="flex justify-end pb-1 pt-6 first:pt-2" data-role="user">
      <div className="max-w-[88%] rounded-xl rounded-br-sm bg-primary px-4 py-2.5 text-[0.97rem] leading-relaxed text-primary-foreground sm:max-w-[80%]">
        <MessagePrimitive.Parts components={{ Text: ({ text }) => <p className="whitespace-pre-wrap">{text}</p> }} />
      </div>
    </MessagePrimitive.Root>
  );
}

export function Thread({ chat }: { chat: ChatState }) {
  return (
    <ThreadPrimitive.Root className="flex min-h-0 flex-1 flex-col">
      <ThreadPrimitive.Viewport className="min-h-0 flex-1 overflow-y-auto scroll-smooth">
        <div className="mx-auto w-full max-w-3xl px-4 pb-8 pt-4 sm:px-6">
          <ThreadPrimitive.Messages components={{ UserMessage, AssistantMessage }} />
        </div>
      </ThreadPrimitive.Viewport>
      <div className="shrink-0 border-t bg-background/90 px-4 pb-3 pt-3 backdrop-blur sm:px-6">
        <Composer chat={chat} />
      </div>
    </ThreadPrimitive.Root>
  );
}
