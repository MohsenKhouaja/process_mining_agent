"use client";

import { createContext, useContext } from "react";
import type { AssistantTurn } from "@/lib/wire/reducer";

/** The assistant-ui runtime carries message text and tool results; our richer turn state rides alongside it here. */
export const TurnsContext = createContext<Record<string, AssistantTurn>>({});
export const ThreadIdContext = createContext<string | null>(null);
/** True while an answer is streaming (the what-if card waits, since the backend refuses edits mid-turn). */
export const RunningContext = createContext(false);
export const useChatRunning = () => useContext(RunningContext);
export const RetryContext = createContext<{ retry: () => void; canRetry: boolean }>({ retry: () => {}, canRetry: false });

export const useTurns = () => useContext(TurnsContext);
export const useThreadId = () => useContext(ThreadIdContext);
export const useRetry = () => useContext(RetryContext);

export const CurrentTurnContext = createContext<AssistantTurn | null>(null);
export const useCurrentTurn = () => useContext(CurrentTurnContext);
