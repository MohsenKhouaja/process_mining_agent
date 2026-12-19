import { Search } from "lucide-react";
import { StepRow } from "@/components/tools/StepRow";
import { StatTiles } from "@/components/viz/StatTiles";
import { COST_TILES } from "./examples";
import { SectionHead, WRAP } from "./ui";

const STEPS = [
  {
    n: "01",
    title: "Ask a question",
    text: "Type what you want to know, in business words: where orders wait, which steps repeat, how much cash is stuck. Pick one of the starter questions if you are not sure where to begin.",
  },
  {
    n: "02",
    title: "Watch it query the log",
    text: "Every step shows up as it happens. The SQL behind each answer is one click away, so you can check what it asked and what came back.",
  },
  {
    n: "03",
    title: "Get a chart and a recommendation",
    text: "You get a plain chart and a written recommendation. Labor and cash are kept as separate numbers, never added together, and the assumptions are listed so you can change them.",
  },
] as const;

function Visual({ n }: { n: (typeof STEPS)[number]["n"] }) {
  if (n === "01")
    return (
      <div className="flex items-center gap-3 rounded-xl border bg-card p-1.5 shadow-sm">
        <Search className="ml-3 size-4 shrink-0 text-muted-foreground" aria-hidden />
        <p className="min-w-0 flex-1 truncate py-2.5 text-[0.95rem]">Where do orders wait the longest?</p>
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground" aria-hidden>
          <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M8 13V3M3.5 7.5 8 3l4.5 4.5" />
          </svg>
        </span>
      </div>
    );
  if (n === "02")
    return (
      <div className="space-y-2.5 rounded-xl border bg-card p-4 shadow-sm">
        <StepRow tool="get_schema" label="Read the dataset schema" state="done" />
        <StepRow tool="run_sql" label="Queried the data" state="done" />
        <StepRow tool="run_analysis" label="Analysis: Where cases wait" state="done" />
        <StepRow tool="cost_model" label="Estimated the cost" state="running" />
      </div>
    );
  return (
    <div className="rounded-xl border bg-card p-4 shadow-sm">
      <StatTiles className="grid-cols-1" block={{ ...COST_TILES, spec: { ...COST_TILES.spec, tiles: COST_TILES.spec.tiles?.slice(1).map((t) => ({ ...t, label: t.valueKey === "cash_at_stake" ? "Value in scope" : t.label })) } }} />
    </div>
  );
}

export function HowItWorks() {
  return (
    <section id="how" aria-labelledby="how-h" className="scroll-mt-16 border-t bg-muted/40 py-20 sm:py-28">
      <div className={WRAP}>
        <SectionHead id="how-h" eyebrow="How it works" title="A question in, a checked answer out." />
        <ol className="mt-14 grid grid-cols-1 gap-12 lg:grid-cols-3 lg:gap-10">
          {STEPS.map((s) => (
            <li key={s.n} className="flex flex-col gap-6">
              <div className="flex items-center lg:min-h-[11.5rem] [&>*]:w-full">
                <Visual n={s.n} />
              </div>
              <div className="flex items-baseline gap-3 border-t-2 border-foreground pt-4">
                <span className="font-num font-mono text-sm font-medium text-signal-ink">{s.n}</span>
                <h3 className="text-xl font-semibold leading-snug">{s.title}</h3>
              </div>
              <p className="-mt-3 max-w-[40ch] leading-relaxed text-muted-foreground">{s.text}</p>
            </li>
          ))}
        </ol>
        <p className="mt-8 text-xs text-muted-foreground">Illustrations use recorded output from the simulated smart-home wholesaler.</p>
      </div>
    </section>
  );
}
