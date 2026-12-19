import { BlockCard } from "@/components/viz/BlockCard";
import { StepRow } from "@/components/tools/StepRow";
import { BOTTLENECKS, BOTTLENECK_ANSWER } from "./examples";
import { TryButton, WRAP } from "./ui";

/** A static re-creation of one chat turn, drawn with the real chart component and the recorded fixture output. */
function ProductPreview() {
  const [lead, rest] = BOTTLENECK_ANSWER.split("about 20 days");
  return (
    <figure className="relative">
      <div className="rounded-xl border bg-card shadow-[0_24px_60px_-24px_rgb(0_0_0/0.28)]">
        <div className="flex items-center justify-between gap-3 border-b px-4 py-2.5">
          <span className="eyebrow text-muted-foreground">Smart-home wholesaler · simulated</span>
          <span className="eyebrow rounded-full bg-signal-soft px-2.5 py-1 text-signal-ink">Example output</span>
        </div>
        <div className="space-y-4 p-4 sm:p-5">
          <div className="flex justify-end">
            <p className="max-w-[85%] rounded-xl rounded-br-sm bg-primary px-4 py-2.5 text-[0.95rem] leading-relaxed text-primary-foreground">Where do orders wait the longest?</p>
          </div>
          <div className="space-y-2">
            <StepRow tool="get_schema" label="Read the dataset schema" summary="11 activities · 21,008 events" state="done" />
            <StepRow tool="run_analysis" label="Analysis: Where cases wait" state="done" />
          </div>
          <BlockCard raw={BOTTLENECKS} unit="per order" />
          <p className="text-[0.95rem] leading-relaxed">
            {lead}
            <mark className="rounded-sm bg-signal-soft px-1 font-semibold text-foreground">about 20 days</mark>
            {rest}
          </p>
        </div>
      </div>
      <figcaption className="mt-3 text-xs leading-relaxed text-muted-foreground">Recorded output from the simulated smart-home wholesaler. The company and its numbers are fictional.</figcaption>
    </figure>
  );
}

export function Hero() {
  return (
    <section aria-labelledby="hero-h" className="relative overflow-hidden">
      <div className="ledger-bg pointer-events-none absolute inset-x-0 top-0 h-[34rem]" aria-hidden />
      <div className={`${WRAP} relative grid grid-cols-1 gap-12 pb-20 pt-12 sm:pt-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,34rem)] lg:items-start lg:gap-14 lg:pb-28 lg:pt-20`}>
        <div className="lg:pt-6">
          <p className="eyebrow text-signal-ink">Event log in, business answer out</p>
          <h1 id="hero-h" className="mt-4 text-[2.6rem] font-semibold leading-[1.02] tracking-[-0.035em] sm:text-[3.75rem] lg:text-[4.25rem]">
            Ask your event log where the{" "}
            <span className="underline decoration-signal decoration-[0.06em] underline-offset-[0.12em] [text-decoration-skip-ink:none]">money leaks.</span>
          </h1>
          <p className="mt-6 max-w-[34rem] text-[1.1875rem] leading-relaxed text-muted-foreground">
            Observe reads the record of what happened in a company, such as orders, invoices and shipments. You ask a plain question. It queries the log, draws the chart and recommends what to automate.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
            <TryButton />
            <a href="#examples" className="rounded-md py-2 text-[0.95rem] font-medium underline decoration-border decoration-2 underline-offset-[6px] transition-colors hover:decoration-signal">
              See what comes back
            </a>
          </div>
          <p className="mt-6 max-w-[34rem] text-sm leading-relaxed text-muted-foreground">Six example logs to ask about: four simulated companies and two real, anonymised ones. No sign-up.</p>
        </div>
        <ProductPreview />
      </div>
    </section>
  );
}
