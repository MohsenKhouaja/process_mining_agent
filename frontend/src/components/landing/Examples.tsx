import { BlockCard } from "@/components/viz/BlockCard";
import type { ChartBlock } from "@/lib/wire/schema";
import { COST_ASSUMPTIONS, COST_TILES, DURATION_SPREAD, EXCEPTION_STEPS, MONTHLY_VOLUME } from "./examples";
import { SectionHead, WRAP } from "./ui";

type Example = { question: string; comes: string; visuals: { block: ChartBlock; unit?: string }[] };

const EXAMPLES: Example[] = [
  {
    question: "If we automated payment reminders, what would it save?",
    comes: "Two separate numbers, labor saved per year and cash in scope, with the assumptions behind them (hourly rate, minutes per reminder) listed so you can swap in your own.",
    visuals: [{ block: COST_TILES }, { block: COST_ASSUMPTIONS }],
  },
  {
    question: "How long does a case take, and how much does it vary?",
    comes: "A distribution, not just an average. In this example about 60% of cases finish within two weeks, while a long tail runs past ten weeks, and the tail is where the follow-up questions are.",
    visuals: [{ block: DURATION_SPREAD, unit: "per item" }],
  },
  {
    question: "Which steps signal that something went wrong, and how often?",
    comes: "A ranked count of exception steps such as reminders, failed deliveries and stock-outs, so you can see which workaround people are living with.",
    visuals: [{ block: EXCEPTION_STEPS, unit: "per item" }],
  },
  {
    question: "Is volume steady, or is it changing?",
    comes: "Volume by month, so you can see whether the log is steady before you trust an average taken over all of it.",
    visuals: [{ block: MONTHLY_VOLUME, unit: "per item" }],
  },
];

export function Examples() {
  return (
    <section id="examples" aria-labelledby="ex-h" className="scroll-mt-16 border-t py-20 sm:py-28">
      <div className={WRAP}>
        <SectionHead id="ex-h" eyebrow="Examples" title="Four questions, and the kind of answer each one gets.">
          Each chart below is recorded output from the simulated Order Management company, drawn by the same components the chat uses.
        </SectionHead>
        <ol className="mt-14 divide-y border-y">
          {EXAMPLES.map((e, i) => (
            <li key={e.question} className="grid grid-cols-1 gap-8 py-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14 lg:py-14">
              <div className={`lg:sticky lg:top-24 lg:self-start ${i % 2 ? "lg:order-2" : ""}`}>
                <p className="eyebrow text-muted-foreground">You ask</p>
                <h3 className="mt-2 text-[1.5rem] font-semibold leading-tight sm:text-[1.75rem]">{e.question}</h3>
                <p className="eyebrow mt-6 text-muted-foreground">What comes back</p>
                <p className="mt-2 max-w-[46ch] leading-relaxed text-muted-foreground">{e.comes}</p>
              </div>
              <div className={`min-w-0 space-y-3 ${i % 2 ? "lg:order-1" : ""}`}>
                {e.visuals.map((v) => (
                  <BlockCard key={v.block.spec.title} raw={v.block} unit={v.unit} />
                ))}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
