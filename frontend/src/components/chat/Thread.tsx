"use client";

import { MessagePrimitive, ThreadPrimitive, useAuiState } from "@assistant-ui/react";
import { AlertCircle, ArrowDown, RotateCw } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { LogoMark } from "@/components/brand/Logo";
import { PixelHelmet } from "@/components/pixel/PixelArt";
import { PixelIcon } from "@/components/pixel/PixelIcon";
import { ToolStep } from "@/components/tools/ToolStep";
import { arrangeTurn, shownSteps } from "@/lib/arrange";
import type { ChatState } from "@/lib/useObserveChat";
import type { AssistantTurn, Part } from "@/lib/wire/reducer";
import { MiniCaseFile } from "./Briefing";
import { Composer } from "./Composer";
import { CurrentTurnContext, useRetry, useTurns } from "./context";
import { Questions } from "./Questions";

function Markdown({ text }: { text: string }) {
  return (
    <div className="prose-chat">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
    </div>
  );
}

function Todos({ turn }: { turn: AssistantTurn }) {
  if (!turn.todos?.length) return null;
  const finished = turn.done && !turn.error && !turn.stopped;
  if (finished)
    // the answer is in: the plan folds to one quiet line instead of showing steps still "in progress"
    return (
      <details className="group text-[15px] text-quiet">
        <summary className="inline-flex cursor-pointer list-none items-center gap-2.5 py-1 pr-2 hover:text-foreground [&::-webkit-details-marker]:hidden">
          <PixelIcon name="check" className="size-4 text-good" />
          Plan: {turn.todos.length} {turn.todos.length === 1 ? "step" : "steps"}, done
          <PixelIcon name="open" className="size-3 text-[var(--rose)] transition-transform group-open:rotate-90" />
        </summary>
        <ul className="mt-1.5 space-y-1 pb-1 pl-[26px]">
          {turn.todos.map((t) => (
            <li key={t.id}>{t.content}</li>
          ))}
        </ul>
      </details>
    );
  return (
    <ul className="cut-6 space-y-2 bg-card px-5 py-4 text-[15px] leading-snug" aria-label="Plan">
      {turn.todos.map((t) => {
        const active = t.status === "in_progress" && !turn.done;
        return (
          <li key={t.id} className="flex items-start gap-[11px]">
            {t.status === "completed" ? <PixelIcon name="check" label="Done" className="mt-0.5 size-4 text-good" /> : active ? <PixelIcon name="now" label="In progress" className="mt-0.5 size-4 text-signal" /> : <PixelIcon name="todo" label="Not done" className="mt-0.5 size-4 text-[var(--rose)]" />}
            <span className={t.status === "completed" ? "text-muted-foreground" : ""}>{t.content}</span>
          </li>
        );
      })}
    </ul>
  );
}

const ERROR_TEXT: Record<string, string> = {
  budget_exhausted: "The demo is out of credit right now. Please try again later.",
  provider_unavailable: "The model provider is unavailable. Please retry in a moment.",
  context_too_long: "This conversation has grown too long for the model. Start a new conversation to keep going.",
};

function RetryButton() {
  const { retry, canRetry } = useRetry();
  if (!canRetry) return null;
  return (
    <button type="button" onClick={retry} className="cut-6 mt-3 inline-flex h-10 items-center gap-2 bg-secondary px-[18px] text-sm font-[540] transition-colors hover:bg-accent">
      <RotateCw className="size-3.5" aria-hidden /> Retry
    </button>
  );
}

function Footer({ turn }: { turn: AssistantTurn }) {
  if (turn.error)
    return (
      <div role="alert" className="cut-4 flex items-start gap-3 bg-card px-5 py-4">
        <AlertCircle className="mt-1 size-4 shrink-0 text-destructive" aria-hidden />
        <div className="flex-1">
          <p>{ERROR_TEXT[turn.error.code ?? ""] ?? turn.error.errorText}</p>
          {turn.error.code !== "budget_exhausted" && <RetryButton />}
        </div>
      </div>
    );
  if (turn.stopped)
    return (
      <div className="cut-4 flex items-start gap-3 bg-card px-5 py-4">
        <span className="mt-[7px] size-2.5 shrink-0 bg-[var(--rose)]" aria-hidden />
        <div className="flex-1">
          <p>{turn.parts.length ? "You stopped this answer. What arrived before that is above." : "You stopped this answer before it started."}</p>
          <RetryButton />
        </div>
      </div>
    );
  return null;
}

/** The analyst: the logo mark on slate; a ring of blocks turns while it works. */
function AnalystAvatar({ working }: { working: boolean }) {
  return (
    <span className="relative grid size-9 shrink-0 place-items-center" aria-hidden>
      <span className="cut-4 grid size-full place-items-center bg-primary text-primary-foreground">
        <LogoMark className="size-6" />
      </span>
      {working && <span className="px-ring absolute -inset-[9px] motion-reduce:hidden" />}
    </span>
  );
}

function PartView({ part }: { part: Part }) {
  return part.type === "text" ? <Markdown text={part.text} /> : <ToolStep toolCallId={part.toolCallId} />;
}

function Parts({ turn }: { turn: AssistantTurn }) {
  const arranged = arrangeTurn(turn);
  if (!arranged)
    return (
      <>
        {turn.parts.map((p, i) => (
          <PartView key={p.type === "tool" ? p.toolCallId : `t${i}`} part={p} />
        ))}
      </>
    );
  const n = shownSteps(arranged.folded);
  return (
    <>
      <Markdown text={arranged.lead.text} />
      {arranged.open.map((p, i) => (
        <PartView key={p.type === "tool" ? p.toolCallId : `o${i}`} part={p} />
      ))}
      {arranged.folded.length > 0 && (
        <details className="group/work">
          <summary className="cut-4 flex cursor-pointer list-none items-center gap-2.5 bg-secondary px-[18px] py-[13px] text-[15px] font-[560] transition-colors hover:bg-accent [&::-webkit-details-marker]:hidden">
            <PixelIcon name="open" className="size-3.5 text-[var(--rose)] transition-transform group-open/work:rotate-90" />
            <span className="whitespace-nowrap">How I got there</span>
            <span className="min-w-0 truncate font-normal text-quiet">
              {n} {n === 1 ? "step" : "steps"} and the charts behind them
            </span>
          </summary>
          <div className="space-y-2.5 pt-3">
            {arranged.folded.map((p, i) => (
              <PartView key={p.type === "tool" ? p.toolCallId : `f${i}`} part={p} />
            ))}
          </div>
        </details>
      )}
    </>
  );
}

function AssistantMessage() {
  const id = useAuiState((s) => s.message.id);
  const turn = useTurns()[id];
  if (!turn) return null;
  const working = !turn.error && !turn.done;
  const empty = turn.parts.length === 0 && working;
  const digging = working && turn.parts[turn.parts.length - 1]?.type !== "text"; // steps away once the answer is being written
  return (
    <MessagePrimitive.Root className="py-4 sm:flex sm:gap-3.5" data-role="assistant">
      <AnalystAvatar working={working} />
      <div className="min-w-0 flex-1 space-y-3 max-sm:mt-3 sm:pt-1">
        <CurrentTurnContext.Provider value={turn}>
          {/* one announcement per answer instead of one per step; visible as text when spinners are switched off */}
          <p role="status" className={empty ? "flex h-7 items-center text-quiet" : working ? "sr-only motion-reduce:not-sr-only motion-reduce:text-quiet" : "sr-only"}>
            {working ? (empty ? "Reading the company’s records…" : "Working on the answer…") : turn.error || turn.stopped ? "" : "Answer ready."}
          </p>
          <Todos turn={turn} />
          <Parts turn={turn} />
          {digging && <PixelHelmet className="-ml-5 h-[224px] w-[304px]" />}
          <Footer turn={turn} />
        </CurrentTurnContext.Provider>
      </div>
    </MessagePrimitive.Root>
  );
}

function UserMessage() {
  return (
    <MessagePrimitive.Root className="flex justify-end pb-1 pt-6 first:pt-2" data-role="user">
      <div className="cut-6 max-w-[88%] min-w-0 bg-primary px-[22px] py-3 text-[17px] leading-[1.45] tracking-[-0.012em] text-primary-foreground sm:max-w-[min(34em,86%)]">
        <MessagePrimitive.Parts components={{ Text: ({ text }) => <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{text}</p> }} />
      </div>
    </MessagePrimitive.Root>
  );
}

/** After a finished answer: the company's other starter questions, so the next step is one tap away. */
function FollowUps({ chat }: { chat: ChatState }) {
  const last = chat.messages[chat.messages.length - 1];
  if (chat.running || !last || last.role !== "assistant" || !last.turn.done || last.turn.error || last.turn.stopped) return null;
  const asked = new Set(chat.messages.flatMap((m) => (m.role === "user" ? [m.text.trim().toLowerCase()] : [])));
  const next = (chat.dataset?.starterQuestions ?? []).filter((q) => !asked.has(q.trim().toLowerCase())).slice(0, 3);
  if (!next.length) return null;
  return (
    <nav aria-label="Ask next" className="pb-2 pt-3 sm:pl-[50px]">
      <p className="mb-2.5 font-[560]">Ask next</p>
      <Questions list={next} onAsk={(q) => void chat.send(q)} />
    </nav>
  );
}

export function Thread({ chat }: { chat: ChatState }) {
  return (
    <ThreadPrimitive.Root className="flex min-h-0 flex-1 flex-col">
      <ThreadPrimitive.Viewport className="relative min-h-0 flex-1 overflow-y-auto scroll-smooth">
        <div className="mx-auto w-full max-w-[896px] px-4 pb-8 pt-2 sm:px-7">
          {chat.dataset && <MiniCaseFile key={chat.dataset.id} d={chat.dataset} onAsk={(q) => void chat.send(q)} />}
          <ThreadPrimitive.Messages components={{ UserMessage, AssistantMessage }} />
          <FollowUps chat={chat} />
        </div>
        <div className="pointer-events-none sticky bottom-8 flex justify-center">
          <ThreadPrimitive.ScrollToBottom className="cut-6 pointer-events-auto inline-flex h-10 items-center gap-2 bg-primary px-[18px] text-sm font-[540] text-primary-foreground transition-colors hover:bg-foreground disabled:hidden">
            <ArrowDown className="size-4" aria-hidden /> Latest
          </ThreadPrimitive.ScrollToBottom>
        </div>
      </ThreadPrimitive.Viewport>
      <div className="dock shrink-0 px-3 pb-3 sm:px-7 sm:pb-4">
        <Composer chat={chat} />
      </div>
    </ThreadPrimitive.Root>
  );
}
