import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { COMPANIES, type Company } from "./companies";
import { SectionHead, WRAP } from "./ui";

const nf = new Intl.NumberFormat("en-US");

function Card({ c }: { c: Company }) {
  const real = c.kind === "real";
  return (
    <li className={`flex flex-col rounded-lg border p-5 sm:p-6 ${real ? "border-l-4 border-l-chart-1 bg-card" : "border-dashed bg-muted/40"}`}>
      <p className="eyebrow flex items-center gap-2 text-muted-foreground">
        <i className={`size-1.5 rounded-full ${real ? "bg-chart-1" : "bg-muted-foreground/60"}`} aria-hidden />
        {real ? "Real data, anonymised" : "Simulated, fictional company"}
      </p>
      <h3 className="mt-3 text-xl font-semibold leading-snug">{c.name}</h3>
      <p className="mt-2 leading-relaxed text-muted-foreground">{c.blurb}</p>
      <dl className="font-num mt-5 grid grid-cols-3 gap-3 border-t pt-4 text-sm">
        <div>
          <dt className="eyebrow text-muted-foreground">Events</dt>
          <dd className="mt-0.5 font-medium">{nf.format(c.facts.events)}</dd>
        </div>
        <div>
          <dt className="eyebrow text-muted-foreground">Steps</dt>
          <dd className="mt-0.5 font-medium">{c.facts.activities}</dd>
        </div>
        <div>
          <dt className="eyebrow text-muted-foreground">Period</dt>
          <dd className="mt-0.5 font-medium">
            {c.facts.from.slice(0, 4)}
            {c.facts.from.slice(0, 4) !== c.facts.to.slice(0, 4) ? `–${c.facts.to.slice(0, 4)}` : ""}
          </dd>
        </div>
      </dl>
      <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
        Data: {c.credit}.{" "}
        <a href={c.href} className="underline underline-offset-2 hover:text-foreground" rel="noreferrer">
          Source
        </a>{" "}
        · CC BY 4.0
      </p>
      <Link href={`/app?dataset=${c.id}`} className="mt-5 inline-flex w-fit items-center gap-1.5 rounded-md border bg-card px-3.5 py-2 text-sm font-medium transition-colors hover:border-foreground/40 hover:bg-muted">
        Ask about this company
        <ArrowUpRight className="size-4" aria-hidden />
      </Link>
    </li>
  );
}

export function Companies() {
  const sim = COMPANIES.filter((c) => c.kind === "simulated");
  const real = COMPANIES.filter((c) => c.kind === "real");
  return (
    <section id="companies" aria-labelledby="co-h" className="scroll-mt-16 border-t bg-muted/40 py-20 sm:py-28">
      <div className={WRAP}>
        <SectionHead id="co-h" eyebrow="Companies" title="Six logs to ask about.">
          Four are simulated companies built as research demo scenarios. Two are real event logs that were anonymised before publication. No company is named, and none is a customer of this project.
        </SectionHead>

        <h3 className="mt-14 text-lg font-semibold">Simulated companies</h3>
        <p className="mt-1 text-sm text-muted-foreground">Fictional. Any amounts are in unspecified currency units.</p>
        <ul className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          {sim.map((c) => (
            <Card key={c.id} c={c} />
          ))}
        </ul>

        <h3 className="mt-14 text-lg font-semibold">Real, anonymised logs</h3>
        <p className="mt-1 text-sm text-muted-foreground">Published for research. Samples of the originals, so counts are smaller than the full logs.</p>
        <ul className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          {real.map((c) => (
            <Card key={c.id} c={c} />
          ))}
        </ul>
      </div>
    </section>
  );
}
