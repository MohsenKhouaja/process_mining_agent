import type { Metadata } from "next";
import { ChatApp } from "@/components/chat/ChatApp";

export const metadata: Metadata = {
  title: "Chat",
  description: "Ask a company's event log where to automate and where the money leaks.",
};

export default function AppPage() {
  return (
    <main className="h-dvh">
      <ChatApp />
    </main>
  );
}
