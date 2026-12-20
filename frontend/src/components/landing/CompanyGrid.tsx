"use client";

import Link from "next/link";
import { useState } from "react";
import { COMPANIES } from "@/lib/companies";

const nf = new Intl.NumberFormat("en-US");
type Filter = "all" | "real" | "simulated";

/** The six companies as cards, real data first, with an All / Real / Simulated filter. Each card opens its case file in the analyst. */
export function CompanyGrid() {
  const [f, setF] = useState<Filter>("all");
  const count = (k: Filter) => (k === "all" ? COMPANIES.length : COMPANIES.filter((c) => c.kind === k).length);
  return (
    <>
      <div className="filter" role="group" aria-label="Filter companies">
        {(
          [
            ["all", "All"],
            ["real", "Real data"],
            ["simulated", "Simulated"],
          ] as const
        ).map(([k, label]) => (
          <button key={k} type="button" aria-pressed={f === k} onClick={() => setF(k)}>
            {label}
            <span>{count(k)}</span>
          </button>
        ))}
      </div>
      <ul className="cogrid" role="list">
        {COMPANIES.filter((c) => f === "all" || c.kind === f).map((c) => (
          <li key={c.id} style={{ display: "contents" }}>
            <Link className={`co ${c.kind}`} href={`/app?dataset=${c.id}`}>
              <div className="co-top">
                <div className="co-tags">
                  <span>{c.process}</span>
                  <span className={c.kind === "real" ? "real" : ""}>{c.kind === "real" ? "real data" : "simulated"}</span>
                </div>
                <div className="co-path">
                  <b>{c.pathShare}%</b>
                  <small>of {c.caseLabel}s take the usual path</small>
                </div>
              </div>
              <div className="co-body">
                <h3>{c.title}</h3>
                <p>{c.blurb}</p>
                <div className="co-facts">
                  {nf.format(c.events)} events · {nf.format(c.cases)} {c.caseLabel}s · {nf.format(c.paths)} paths
                </div>
                <div className="co-sus">
                  {c.suspects.slice(0, 2).map((s) => (
                    <span key={s}>{s}</span>
                  ))}
                </div>
                <div className="co-go">
                  Open the case file <i aria-hidden>→</i>
                </div>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
