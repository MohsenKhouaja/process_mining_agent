import { TryButton, WRAP } from "./ui";

const LIMITS = [
  ["It is a portfolio demo.", "Not a product, and not connected to anyone's real systems. You can only ask about the six logs on this page."],
  ["An AI model writes the queries.", "It can be wrong. Every query can be inspected, and the charts come from the query results, not from the model's memory."],
  ["Simulated numbers are not benchmarks.", "A saving or a delay in a fictional company says how the tool works, not what any real business would see."],
] as const;

export function Closing() {
  return (
    <section aria-labelledby="close-h" className="border-t py-20 sm:py-28">
      <div className={`${WRAP} grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-20`}>
        <div>
          <h2 id="close-h" className="text-[1.875rem] font-semibold leading-[1.1] sm:text-[2.5rem]">
            Pick a company and ask.
          </h2>
          <p className="mt-4 max-w-[40ch] text-[1.0625rem] leading-relaxed text-muted-foreground">Starter questions are one click away, and you can type your own.</p>
          <TryButton className="mt-8" />
        </div>
        <div>
          <h3 className="eyebrow text-muted-foreground">Before you trust it</h3>
          <ul className="mt-4 divide-y border-y">
            {LIMITS.map(([h, t]) => (
              <li key={h} className="py-4">
                <p className="font-semibold">{h}</p>
                <p className="mt-1 max-w-[56ch] text-sm leading-relaxed text-muted-foreground">{t}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
