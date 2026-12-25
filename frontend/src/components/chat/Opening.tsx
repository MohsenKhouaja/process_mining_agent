"use client";

import type { ChatState } from "@/lib/useObserveChat";
import { MiniCaseFile } from "./Briefing";
import { Composer } from "./Composer";

export const BUBBLE = "cut-6 max-w-[88%] min-w-0 bg-primary px-[22px] py-3 text-[17px] leading-[1.45] tracking-[-0.012em] text-primary-foreground sm:max-w-[min(34em,86%)]";

/** Stands in for the conversation while its code arrives: the question is already in its place. */
export function Opening({ chat }: { chat: ChatState }) {
  const asked = chat.messages.findLast((m) => m.role === "user");
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[896px] px-4 pb-8 pt-2 sm:px-7">
          {chat.dataset && <MiniCaseFile key={chat.dataset.id} d={chat.dataset} onAsk={(q) => void chat.send(q)} />}
          {asked?.role === "user" && (
            <div className="flex justify-end pb-1 pt-2">
              <div className={BUBBLE}>
                <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{asked.text}</p>
              </div>
            </div>
          )}
          <p role="status" className="py-4 text-quiet sm:pl-[50px]">
            {chat.running ? "Reading the company’s records…" : "Opening the conversation…"}
          </p>
        </div>
      </div>
      <div className="dock shrink-0 px-3 pb-3 sm:px-7 sm:pb-4">
        <Composer chat={chat} />
      </div>
    </div>
  );
}
