"use client";

import { useEffect, useRef } from "react";
import { mountScene } from "./scene";

const CAPTIONS: { k: string; h: string; p: React.ReactNode }[] = [
  { k: "The raw material", h: "Every process leaves a trail.", p: "Each order, invoice, approval and delivery is stamped with a time in systems like SAP or a CRM. Millions of rows that nobody reads." },
  { k: "The problem", h: "But the trail is scattered.", p: "Each system holds its own slice, and each one looks fine on its own. Nobody sees a case from start to finish." },
  { k: "Process mining", h: "Process mining stitches it back together.", p: "It links every event to the case it belongs to, whether that's an order, an invoice or a claim, and rebuilds each journey end to end." },
  { k: "The real process", h: "Thousands of journeys show how work really flows.", p: "Most cases take the straight path. Some wait, loop back or get done twice." },
  {
    k: "Why it works",
    h: "Averages hide the loops.",
    p: (
      <>
        A dashboard reports one average. Following every case separates the smooth ones from the <em>stuck</em> ones, and shows where they stall.
      </>
    ),
  },
  { k: "The leak", h: "Then put a price on every delay.", p: "Cases times hours times cost. Labor and cash stay separate, so you can see what to automate and what it frees up." },
  { k: "Your analyst", h: "Now just ask.", p: "Observe does all of this for you. Ask in plain English and get a chart, a number and what to automate first." },
];
const RAIL = ["Trail", "Scattered", "Stitched", "Journeys", "Averages", "The leak", "Ask"];

/** The pinned scroll scene: 720vh of scroll drive one canvas and the captions (see ./scene.ts). */
export function ScrollStory() {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => (ref.current ? mountScene(ref.current) : undefined), []);
  return (
    <section id="scene" data-scene aria-label="How Observe works" ref={ref}>
      <div className="pin">
        <canvas aria-hidden="true" />
        <div className="caps">
          {CAPTIONS.map((c) => (
            <div className="cap" key={c.k}>
              <div className="k">{c.k}</div>
              <h2 className="disp">{c.h}</h2>
              <p>{c.p}</p>
            </div>
          ))}
        </div>
        <div className="hot" data-hot aria-hidden="true">
          <h3>Where time and money go</h3>
          <p className="sub">Ranked by cost: cases × hours × rate</p>
          <div className="hrow first">
            <div>
              <b>Payment reminders</b>
              <small>cases wait weeks for cash</small>
            </div>
            <div className="tr">
              <i style={{ width: "100%" }} />
            </div>
            <span className="pill">automate first</span>
          </div>
          <div className="hrow">
            <div>
              <b>Approval loops</b>
              <small>work sent back and redone</small>
            </div>
            <div className="tr">
              <i style={{ width: "62%" }} />
            </div>
          </div>
          <div className="hrow">
            <div>
              <b>Manual re-entry</b>
              <small>the same data typed twice</small>
            </div>
            <div className="tr">
              <i style={{ width: "38%" }} />
            </div>
          </div>
        </div>
        <div className="analyst" data-analyst aria-hidden="true">
          <div className="ex">Example</div>
          <div className="bubble">
            <span data-typed />
            <span className="caret" />
          </div>
          <div className="steps">
            <div className="step">
              <span className="ic">≡</span>Read the company&apos;s event log<span className="ok">✓</span>
            </div>
            <div className="step">
              <span className="ic">⌁</span>Found where cases wait and loop<span className="ok">✓</span>
            </div>
            <div className="step">
              <span className="ic">$</span>Estimated what each one costs<span className="ok">✓</span>
            </div>
          </div>
          <div className="bars">
            <h3>Longest waits between steps</h3>
            {[
              ["invoiced → paid", 100, true],
              ["sent back → approved", 70, true],
              ["ordered → approved", 32, false],
              ["shipped → delivered", 18, false],
            ].map(([l, w, hot]) => (
              <div className={`bar${hot ? " hot2" : ""}`} key={String(l)}>
                <span>{l}</span>
                <span>
                  <span className="fill" style={{ width: `${w}%` }} />
                </span>
              </div>
            ))}
          </div>
          <div className="ans" data-ans>
            Start with payment reminders: that&apos;s <mark>where cases wait longest</mark> and where the most cash sits. Approval loops come next.
          </div>
        </div>
        <nav className="rail" aria-hidden="true">
          {RAIL.map((r) => (
            <span key={r}>{r}</span>
          ))}
        </nav>
      </div>
    </section>
  );
}
