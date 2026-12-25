import { Mascot } from "@/components/brand/Mascot";

/** Temporary preview of the mascot. Delete before committing. */
export default function Page() {
  return (
    <div className="mx-auto max-w-3xl space-y-8 p-8">
      <div className="flex items-end gap-6">
        <Mascot className="size-28" state="thinking" />
        <Mascot className="size-28" />
        <Mascot className="size-11" label="Process Miner" />
        <Mascot className="size-7" state="thinking" />
        <Mascot className="size-4" />
      </div>
      <div className="flex gap-3 py-4 sm:gap-4">
        <Mascot state="thinking" className="mt-0.5 size-7 shrink-0" />
        <p className="flex h-7 items-center text-sm text-muted-foreground">Thinking…</p>
      </div>
      <div className="flex gap-3 py-4 sm:gap-4">
        <Mascot className="mt-0.5 size-7 shrink-0" />
        <div className="prose-chat"><p>Payment reminders cost the most: 1,240 orders went through at least one reminder, holding up $1.9M in receivables. Automating the first reminder would cut the wait by about 6 days.</p></div>
      </div>
    </div>
  );
}
