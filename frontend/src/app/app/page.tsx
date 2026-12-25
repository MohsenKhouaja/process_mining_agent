import type { Metadata } from "next";
import { ChatApp } from "@/components/chat/ChatApp";

export const metadata: Metadata = {
  title: "Chat",
  description: "Ask about a company's own records: where work waits, where the money leaks, and what to automate first.",
};

export default function AppPage() {
  return (
    <main className="h-dvh">
      <ChatApp />
    </main>
  );
}
