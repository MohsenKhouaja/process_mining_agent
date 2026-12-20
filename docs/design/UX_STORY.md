# Observe: first-visit story, journey and visual system

Status: **design proposal, nothing implemented yet.** This doc is the spec to agree on before code changes.
Live board with the diagrams rendered, the palette and the motion motifs: [`docs/design/board.html`](board.html).

---

## 1. The problem with today's first visit

The current landing page is a well-made product page: headline, recorded chat turn, three steps, examples,
company list. It shows *what the screen looks like*. It doesn't explain *why it works*:

- "Event log" and "process mining" are never explained. A visitor who has never heard them has to take the chart on trust.
- Nothing says why this beats a BI dashboard or a chatbot pointed at a database.
- In the app, the company's story is one paragraph above the question list. Most people skip it and fire a
  starter question with no picture of the business in their head, so the answer has nothing to attach to.

## 2. What a first-time visitor must leave with

After about 90 seconds, someone who never opened the README should be able to answer three questions in their own words.
These are the acceptance criteria for the story.

| # | Question | The one-line answer we're teaching |
|---|----------|------------------------------------|
| Q1 | **What does Observe do?** | It's an AI analyst: you ask a business question in plain English and get back a chart, a number and a recommendation. |
| Q2 | **What is process mining?** | Every order, invoice and delivery leaves a timestamped trace in systems like SAP or a CRM. Process mining stitches those traces back together to show how work *really* flows. |
| Q3 | **Why is it the right tool?** | Dashboards report averages per system. Process mining follows each case end to end, so it sees the waits, loops and rework that averages hide, and it can put a cost on them. |

## 3. Big idea: "Follow one order"

We don't explain process mining in the abstract. We follow **one order** through a fictional company and let the
visitor see what process mining sees. The protagonist is **Order 990201** from the simulated Order Management company.
Every number in the story is a real figure from that log, checked against `datasets/om/ocel.duckdb` on 2026-12-20:

| Fact | Value |
|------|-------|
| Order 990201 (`o-990201`) | 3 items, one package (`p-660113`), price 1,602.99 |
| Its trail | placed 23 May 20:01 · confirmed 24 May · picked 26 May · packed 29 May · sent 30 May · **delivery failed** 30 May 11:13 · delivered 30 May 13:01 · **payment reminder** 13 Jun · **payment reminder** 3 Jul · paid 12 Jul 2023 |
| The hook | **Delivered in 7 days. Paid in 50.** Each reminder came exactly 20 days after the one before. |
| Log size | 21,008 events · 2,000 orders · 7,659 items · 1,128 packages · 18 employees · 15 customers · 20 products |
| Order-to-cash (place to pay, per order) | mean **13.0 days**, median 8.0 |
| Orders that needed reminders | **443** of 2,000, mean **32.7 days** against 7.3 for the other 1,557 (about 4.5 times longer) |
| Value of those 443 orders | **1,032,816** currency units (`orders_current.price`, distinct orders) |
| Labor estimate for automating reminders | about 1,846 a year (recorded cost fixture, default assumptions) |

Metaphor: **the company is dark until you trace it.** The story stage starts in near-black ink. Each event is a point
of light. Process mining draws the *thread* between the points (cyan). Where the thread stalls, it glows *ember*.
Money shows up in *brass*. Whenever the AI is working, it shows in *iris*. These four colours keep the same meaning
in the story and in the app, so the story teaches the visitor how to read the product.

The visitor is the investigator, Observe is their analyst, and each company is a **case file**.

### Format: a stage, not a scroll

- One full-viewport **stage** with 7 short chapters, about 8 to 12 seconds each, so roughly 75 seconds in all.
- Segmented progress bar at the top, like story-style apps. Autoplay is on, and it pauses on hover, focus or any input.
- To advance: wheel or swipe (one gesture moves one chapter, with no free scrolling), the arrow keys, space, or tapping the right or left half of the screen.
- **"Skip to the demo"** is visible at all times. Returning visitors land on the case files, with a "Replay the story" link.
- Deep links use `/?c=3`, and chapters are real `<section>`s with their text in the DOM. That serves screen readers, SEO
  and anyone who uses reduced motion.

## 4. The seven chapters

| # | Title on screen | What moves | What it teaches |
|---|-----------------|------------|-----------------|
| 0 | **Every company is a story nobody has read.** | Black stage. One dot of light appears, then a timestamp types out: `Tue 23 May 2023 · 20:01 · order placed`. | Sets the scene. |
| 1 | **Every click leaves a trace.** | Order 990201's ten real events land one by one on a time-scaled line. The first seven pile up in the first week (including one failed delivery). Then the line goes quiet, and two payment reminders arrive 20 days apart. The 49-day gap between "confirmed" and "paid" stretches and turns ember. Headline payoff: **Delivered in 7 days. Paid in 50.** | What an event log is (Q2, part 1). |
| 2 | **But the trail is scattered.** | The chips fly into three columns: **ERP**, **CRM** and **Warehouse**. Each column shows a green "all fine" average. Nobody sees the 49 days, because no single system holds both ends. | Why the problem is hard: siloed systems. |
| 3 | **Process mining stitches it back together.** | The chips snap back onto one thread. Then the camera pulls back and Order 990201 becomes one of **2,000** thin threads stacked like ledger lines. Most run straight; **443** have a repeated ember "payment reminder" kink. Then Order 990201 fans into its 3 items and 1 package: one order touches many objects (object-centric). | What process mining is (Q2, part 2). |
| 4 | **Dashboards count. Process mining follows.** | Split screen. Left: a BI tile says `Avg. order-to-cash: 13 days ✓`. Right: the same threads sort by length, and the 443 orders that needed reminders peel away: **33 days on average against 7**. Caption: *Averages hide the loop.* | Why it's the right tool (Q3). |
| 5 | **Then you can put a price on it.** | Three counters roll up, each in its own colour and kept apart: **443 orders** (ink), **1,032,816 in scope** (brass), **labor about 1,846 a year** (trace). Note: *Labor and cash are separate levers, never added.* | Business value. Honest numbers. |
| 6 | **Meet your analyst.** | The mascot arrives. Questions type into a composer one after another, *"Where are we losing money?"* and *"What should we automate first?"*, and a tool-step thread draws in iris. Call to action: **Open a case file.** | What the agent does (Q1). |

Copy rule: at most 12 words of headline and one short sentence of support per chapter. All the meaning has to be
readable with the animation turned off.

**Process-diagram rule (from CLAUDE.md):** no node-and-edge maps, Petri nets or BPMN. The story draws **single cases as
timelines** and **many cases as parallel threads**. A loop is a repeated chip on one thread, never a cycle arrow.

## 5. In the app: the business briefing comes before the first prompt

"When a user is prompting a business, they have to see the whole business story first." So picking a company opens
its **case file**, a three-beat briefing, before the composer unlocks.

1. **Who they are.** The company story (`about.story`), the kind (simulated or real) and the period covered.
2. **The cast.** The object types as character cards with counts, for Order Management *Orders 2,000 · Items 7,659 ·
   Packages 1,128 · Employees 18 · Customers 15 · Products 20*, plus "one order = several items" so the per-item and per-order units make sense later.
3. **The life of one case.** The most common path for this company's main case type, animated as the same timeline
   from chapter 1, with real activity names and the median wait on each gap. Below it: *"Known suspects:"*, two or
   three hotspot chips taken from the starter questions (payment reminders, failed deliveries).

Then the starter questions appear as "lines of inquiry", and the composer slides up. Each beat can be skipped, and the
whole briefing can be collapsed. Once a company's briefing has been seen it opens collapsed next time (`localStorage`).

**Backend dependency:** beats 2 and 3 need data the frontend doesn't have yet: counts per object type, and the most
common path with median waits. Proposal: a cached `GET /api/datasets/{id}/briefing` computed by the prepare step.
Until that exists, beat 3 falls back to a hand-written path in `datasets.yaml` (`about.lifeOfACase`).

## 6. Diagrams

### 6.1 Emotional journey (first visit)

```mermaid
journey
  title First visit, from link to first answer
  section Arrive
    Opens the shared link: 3: Visitor
    Sees one dot of light and a timestamp: 4: Visitor
  section Understand
    Watches Order 990201 leave a trace: 4: Visitor
    Sees the trail split across ERP CRM and warehouse: 3: Visitor
    Watches process mining stitch it back: 5: Visitor
    Sees averages hide the 443 slow orders: 5: Visitor
    Sees the money at stake: 5: Visitor
  section Choose
    Meets the analyst: 4: Visitor, Observe
    Opens a case file: 4: Visitor
    Reads the business briefing: 4: Visitor, Observe
  section Ask
    Sends a first question: 4: Visitor
    Watches the analyst work step by step: 5: Visitor, Observe
    Gets a chart, a number and a recommendation: 5: Visitor, Observe
```

### 6.2 End-to-end flow, including the skip and return paths

```mermaid
flowchart TD
  A["Visitor opens the link"] --> B{"Seen the story before?"}
  B -- "No" --> S0["Story stage, chapter 0"]
  B -- "Yes" --> CF["Case files, with a Replay link"]
  S0 --> S1["1. Every click leaves a trace"]
  S1 --> S2["2. The trail is scattered"]
  S2 --> S3["3. Process mining stitches it"]
  S3 --> S4["4. Dashboards count, mining follows"]
  S4 --> S5["5. A price on it"]
  S5 --> S6["6. Meet your analyst"]
  S0 -. "Skip to the demo" .-> CF
  S3 -. "Skip" .-> CF
  S6 --> CF
  CF --> PICK["Pick a company"]
  PICK --> BR{"Briefing seen for this company?"}
  BR -- "No" --> B1["Beat 1: who they are"]
  B1 --> B2["Beat 2: the cast of objects"]
  B2 --> B3["Beat 3: the life of one case"]
  B3 --> Q["Lines of inquiry and composer"]
  BR -- "Yes" --> QC["Briefing collapsed, composer ready"]
  QC --> Q
  Q --> ASK["Visitor asks a question"]
  ASK --> RUN["Analyst thread draws: schema, SQL, analysis, cost"]
  RUN --> ANS["Chart, numbers, recommendation"]
  ANS --> NEXT{"Next move"}
  NEXT -- "Follow-up" --> ASK
  NEXT -- "Another company" --> CF
```

### 6.3 Story player state machine

```mermaid
stateDiagram-v2
  [*] --> Booting
  Booting --> Playing: motion allowed
  Booting --> Manual: prefers reduced motion
  Playing --> Paused: hover, focus, or tap and hold
  Paused --> Playing: release or resume
  Playing --> Advancing: chapter timer ends
  Playing --> Advancing: wheel, swipe, arrow, space
  Manual --> Advancing: wheel, swipe, arrow, space, Next
  Advancing --> Playing: next chapter, motion allowed
  Advancing --> Manual: next chapter, reduced motion
  Advancing --> Finished: past chapter 6
  Playing --> Skipped: Skip to the demo
  Paused --> Skipped: Skip to the demo
  Manual --> Skipped: Skip to the demo
  Finished --> CaseFiles
  Skipped --> CaseFiles
  CaseFiles --> [*]
  note right of Manual
    Crossfades only, no autoplay.
    Same text and numbers.
  end note
```

### 6.4 Case file to first answer

```mermaid
sequenceDiagram
  autonumber
  actor V as Visitor
  participant UI as Frontend
  participant API as Backend
  V->>UI: Opens the Order Management case file
  UI->>API: GET /api/datasets
  API-->>UI: story, facts, starter questions
  UI->>API: GET /api/datasets/om/briefing
  API-->>UI: object counts, most common path, median waits
  UI-->>V: Beat 1, who they are
  UI-->>V: Beat 2, the cast
  UI-->>V: Beat 3, the life of one order
  V->>UI: Picks "Where are we losing money?"
  UI->>API: POST a chat turn, SSE stream
  API-->>UI: tool step, get_schema
  UI-->>V: iris thread draws, step pulses
  API-->>UI: tool step, run_analysis, chart block
  UI-->>V: bars grow from the baseline
  API-->>UI: text deltas and cost tiles
  UI-->>V: counters roll up, ember on the leak
```

### 6.5 Colour roles

```mermaid
mindmap
  root((Observe colours))
    Ink
      Story stage background
      Dark mode surfaces
      Primary buttons in light mode
    Trace cyan
      The flow being followed
      Links, focus rings
      Labor value
    Ember
      Waits, loops, leaks
      Only where something is wrong
    Brass
      Money and cash at stake
    Iris
      The AI is working
      Tool-step thread, thinking mascot
```

## 7. Colour system: "Lantern"

Old direction: cool paper, navy and one signal orange. New direction: **ink and light**. Dark ink is the unknown
company, and four lights each carry one meaning. Light mode is warm paper with the same four roles in darker "-ink"
shades that pass contrast checks. The story stage is always dark. The app follows the system theme, as it does today.

| Token | Role | Dark (on ink) | Light text/marks (on paper) | Contrast |
|-------|------|---------------|-----------------------------|----------|
| `--ink` | stage and dark background | `oklch(0.17 0.03 265)` `#090f1c` | — | — |
| `--ink-2` | dark cards | `oklch(0.22 0.035 265)` `#131a2b` | — | — |
| `--paper` | light background | — | `oklch(0.975 0.008 85)` `#f9f6f1` | — |
| `--foreground` | body text | `#f1eee9` | `#111826` | 16.5 / 16.5 |
| `--muted-foreground` | secondary text | `#a4abb8` | `#535b69` | 8.3 / 6.4 |
| `--trace` | flow, links, focus, labor | `oklch(0.80 0.13 200)` `#28d6df` | `oklch(0.50 0.09 215)` `#007187` | 10.8 / 5.3 |
| `--ember` | waits, loops, leaks | `oklch(0.70 0.19 40)` `#fc6b33` | `oklch(0.53 0.17 38)` `#b83b07` | 6.7 / 5.3 |
| `--brass` | money | `oklch(0.83 0.13 85)` `#eec05b` | `oklch(0.52 0.10 75)` `#8a5f18` | 11.3 / 5.2 |
| `--iris` | AI working | `oklch(0.70 0.15 295)` `#a689f1` | `oklch(0.50 0.17 295)` `#6d47b8` | 6.8 / 6.0 |

All pairs pass WCAG AA for normal text (at least 4.5:1). The contrast figures are measured against `--ink` and `--paper`.

Usage rules:
- **One meaning per colour, everywhere.** Ember is never decorative, and iris is never used for data.
- Chart *data* keeps its own validated categorical palette (`--chart-1..5`). At implementation time the slots get
  re-tuned so that slot 2 matches ember and slot 4 matches brass, then re-checked with the dataviz validator for colour-blind
  separation. The validator's result decides the final values.
- Light-mode primary buttons stay ink on paper. Trace is an accent, not a fill for large areas.
- Fonts don't change: Bricolage Grotesque (display), Hanken Grotesk (body), JetBrains Mono (timestamps and SQL).
  Timestamps in the story and the steps use mono, to underline "this is a log".

## 8. Motion system

### Tokens

| Token | Value | Use |
|-------|-------|-----|
| `--dur-instant` | 120 ms | hover, press |
| `--dur-quick` | 200 ms | chips, toggles, tooltips |
| `--dur-base` | 320 ms | cards entering, panels |
| `--dur-story` | 700 ms | chapter elements |
| `--dur-scene` | 1200 ms | chapter-to-chapter camera moves |
| `--ease-out` | `cubic-bezier(0.16, 1, 0.3, 1)` | everything that enters |
| `--ease-in-out` | `cubic-bezier(0.65, 0, 0.35, 1)` | moves and loops |
| `--ease-spring` | `cubic-bezier(0.34, 1.56, 0.64, 1)` | event chips landing (slight overshoot) |
| `--stagger` | 60 ms | lists, bars, threads |

### Five signature motifs, reused everywhere

1. **Event pulse.** A dot appears with a ring that expands and fades. Used in the story for every event, in the app when a
   tool step starts, and in history when a new turn lands.
2. **The thread.** An SVG line draws itself (stroke-dashoffset). Story: the trace and the 2,000 threads. App: the
   agent's tool steps sit on a vertical iris thread that draws as the agent works. *The analyst's own work is shown
   as an event log*, so the product demonstrates its own idea.
3. **The stall.** A thread segment stretches and warms from trace to ember. Story: the 20-day gap. App: an ember highlight
   sweeps under the key number in the answer (it replaces today's static `<mark>`).
4. **Count-up.** Numbers roll from 0 with tabular figures over `--dur-story`. Story chapter 5, stat tiles, the facts in
   the briefing.
5. **Grow from baseline.** Chart bars grow from zero with `--stagger`, and lines draw left to right. This happens once,
   on first paint only, never on re-render.

### Choreography per surface

- **Story:** each chapter's elements enter in reading order: headline, then visual, then caption. Exits are a fast 200 ms
  fade so the next chapter never waits on them. Between chapters, a **camera move** (scale or translate of the whole
  stage, `--dur-scene`) makes chapters 1 to 3 feel like one continuous shot, pulling back from one order to 2,000.
- **Story to app:** a View Transition. The chosen case-file card morphs into the briefing header, so the visitor never
  feels a page load.
- **Chat:** the user bubble slides up 8 px and fades in. Tool steps pulse onto the iris thread, and the mascot switches to its
  thinking state. Blocks come in with `--dur-base` and their bars grow. Text streams in with no extra animation.
- **Never animate:** text the user is reading, layout reflow during streaming, or anything longer than 1.2 s outside the story.

### Reduced motion

With `prefers-reduced-motion`, autoplay is off and chapters crossfade (200 ms). Threads and counters render in their
final state. The pulse becomes a static dot. Every fact stays on screen, because the text carries the story by itself.

### Implementation notes (for after sign-off)

- Story stage: the **`motion`** library (motion.dev) for timelines, with SVG for threads and plain CSS for everything in the app.
  That adds one dependency, about 18 KB gzipped for the parts we'd use. A CSS-only stage is possible but harder to keep in sync.
- The 2,000 threads are drawn on a single `<canvas>` (SVG with 2,000 paths would stutter on phones). Real per-order
  durations are baked into a small JSON file at build time from the prepared Parquet, so the picture is the real data.
- Performance budget: the stage interactive within 1.5 s on mid-range mobile, with nothing loaded below the fold
  because there is no "below".

## 9. Mobile

- Same seven chapters, laid out vertically inside the stage. Tap right for next, tap left for back, hold to pause.
- Chapter 2's three columns become three stacked rows, and chapter 4's split screen becomes a before/after toggle.
- Case files become a horizontal card carousel. The briefing beats become swipeable cards.

## 10. Open questions for sign-off

1. **Palette:** go with Lantern (ink plus trace, ember, brass and iris), or keep the current paper, navy and orange and only add motion?
2. **Briefing gate:** must people walk through the briefing before the first prompt (it can be skipped, but shows by default), or should
   it open collapsed?
3. **Backend endpoint:** OK to add `GET /api/datasets/{id}/briefing` (object counts plus the most common path), computed in
   the prepare step?
4. **Dependency:** OK to add `motion` for the story stage?
