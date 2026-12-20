import { Wordmark } from "@/components/brand/Logo";
import { CREDITS } from "./companies";
import { WRAP } from "./ui";

export function Footer() {
  return (
    <footer className="border-t bg-muted/40 py-14">
      <div className={`${WRAP} grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]`}>
        <div>
          <Wordmark />
          <p className="mt-4 max-w-[34ch] text-sm leading-relaxed text-muted-foreground">A demo that answers business questions from a company&apos;s event log. Built as a portfolio project, not affiliated with any company named or implied by the data.</p>
        </div>
        <div>
          <h2 className="text-base font-semibold">Data credits</h2>
          <p className="mt-2 max-w-[70ch] text-sm leading-relaxed text-muted-foreground">
            All six datasets are licensed{" "}
            <a href="https://creativecommons.org/licenses/by/4.0/" className="underline underline-offset-2 hover:text-foreground" rel="noreferrer">
              CC BY 4.0
            </a>
            . They were converted to a DuckDB layout here, and the two real logs (the paints manufacturer and the bank, from the BPI Challenge) were sampled deterministically. The simulated logs describe fictional companies. The real logs are anonymised; no company is named.
          </p>
          <ul className="mt-5 grid gap-x-8 gap-y-4 text-sm sm:grid-cols-2">
            {CREDITS.map((c) => (
              <li key={c.name}>
                <p className="font-medium">
                  {c.name} <span className="eyebrow ml-1 text-muted-foreground">{c.kind === "real" ? "Real" : "Simulated"}</span>
                </p>
                <p className="mt-0.5 text-muted-foreground">{c.text}</p>
                <a href={c.href} rel="noreferrer" className="mt-0.5 block break-all text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground">
                  {c.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </footer>
  );
}
