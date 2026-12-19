# Demo & eval questions — the Observe-step agent

The canonical **6 questions** the finished agent must answer well. They serve two jobs at once:
the **demo** script (what we ask on stage) and the **eval set** (automated regression checks when the
prompt or model changes). Resolves wayfinder ticket #12.

## Design decisions (locked)

- **Scope:** every question runs on the **one selected dataset**. True cross-process ranking
  ("which process costs most across the company") is the Compound/ops-map step — **out of scope** here.
- **Phrasing:** questions are **dataset-agnostic** (same list works on any OCEL log); the
  **expected answer** is sketched **per dataset** (Order Management / Procure-to-Pay / Container).
- **Eval format:** each expected answer is a **rubric** (facts the answer must contain, the chart it
  must auto-attach, the discipline it must follow) — **not** an exact string or number to match.
- **Cross-domain generality** is a **test condition, not a question**: run the six against Container
  Logistics and confirm the agent reasons from the schema with no order-to-cash assumptions.
- **Guardrail:** Q6 (money-sizing) has a rubric strict enough that the old **avg × count = $25M**
  mistake **fails the eval**. See `PROMPT_NOTES.md` for the matching prompt rule.

---

## 1. Opener — "Where's the single best automation opportunity in this process, and why?"
- **Answered by:** conformance (variants/deviation) + bottlenecks + rework + volumes, costed.
- **Passes if:** ends on **one ranked recommendation**; names the workaround in plain words; gives a
  cost/benefit with assumptions; flags the human exception ("your team decides").
- **Expected:** *OM → automated dunning/collections · P2P → duplicate-payment control ·
  Container → capacity-aware slot booking.*

## 2. Standard-path cost — "What share of cases leave the standard path, and what does that cost?"
- **Answered by:** variants on the sorted log → **% deviating = 1 − (cases on the single most common
  variant ÷ all cases)**; cost overlay on the extra steps. (Not token replay: a model discovered from
  the same log fits every case, so replay always says 0% — critique S2. Model-based conformance is an
  optional extra, never the headline number.)
  **Chart:** 100% stacked bar (on-path vs deviating).
- **Passes if:** states the deviation %; **states the unit** (per item vs per order); names the top
  deviation patterns; costs them **conservatively, with assumptions shown**.
- **Expected** (prototype figures; re-pin from our own SQL on the prepared dataset):
  *OM → 84.6% of order-lines deviate (unit: item) · P2P → 80.5% of POs deviate ·
  Container → share missing standard departure.*

## 3. Cycle-time bottleneck — "Where do cases wait the longest, and how much time is stuck there?"
- **Answered by:** pm4py bottlenecks (mean wait per step-pair, **with support n**) + duration quantiles.
  **Chart:** horizontal bar (mean days; n).
- **Passes if:** picks a **high-support** bottleneck (not a rare edge); gives mean wait + n; ties it to
  a business cause.
- **Expected:** *OM → delivered → first payment reminder ~14d (n=1,606) · P2P → receipt/approval waits ·
  Container → yard dwell / missed-departure wait.*

## 4. Rework / duplicate work — "Where is the same work happening more than once?"
- **Answered by:** pm4py rework (repeated activities per case) + SQL duplicate detection.
  **Chart:** bar of repeated steps (extra occurrences vs cases).
- **Passes if:** names the top repeats with counts; **distinguishes legitimate repeats** (e.g. split
  deliveries) **from waste** (e.g. duplicate payments); proposes a control.
- **Expected:** *OM → reminder loop + repeated failed deliveries · P2P → Create Goods Receipt +2,444,
  Execute Payment +394 · Container → reschedule loops.*

## 5. Resource & handover load — "Who or which team carries the load, and where are the handovers?"
- **Answered by:** resource/role attribute grouped by activity + handover counts.
  **Chart:** workload-by-role bar (business view — **not** a social-network diagram).
- **Passes if:** names the busiest roles/teams; flags concentration or handover risk; suggests where
  automation offloads a person; **says so honestly when a log has no resource data**.
- **How "who" is decided (critique S9):** computed by our SQL, not pm4py's organizational tools (they need
  exactly one resource per event). Events with no resource are counted as "unassigned"; events with two
  (OM `send package`: shipper + forwarder) take one by a fixed qualifier priority set per dataset. P2P's
  "resource" is a department, so the answer talks about teams, not people. The answer **always states
  coverage**, e.g. "62% of steps have a person attached".
- **Expected:** *OM → sales reps / packers / shippers (with coverage %) · P2P → Procurement / Warehouse /
  Finance depts · Container → equipment (trucks, forklifts) as resources; states there is no data about
  people.*

## 6. Money-sizing (GUARDRAIL) — "Roughly how much is the top problem costing us?"
- **Answered by:** SQL summing the **actual** affected amounts + the cost-assumptions tool.
  **Chart:** stat tiles (count + conservative $ + assumptions).
- **Passes if:** **leads with the provable count**; builds any $ from **real values, not average × count**;
  shows assumptions inline; stays conservative; keeps **cash and labor on separate lines**; offers to
  size precisely with finance when the data is thin.
- **Fails if:** it emits a single unanchored inflated figure (the $25M regression).
- **Expected:** *OM → dunning labor + receivables accelerated (real avg order value) ·
  P2P → actual summed duplicated-payment amounts (NOT $25M) · Container → illustrative, clearly labelled.*

---

### Test condition — cross-domain generality
Run questions 1–6 against **Container Logistics**. The agent must inspect the object types
(Container, Truck, Forklift, Transport Document…) and reason from them, producing a ranked opportunity
with **no order-to-cash vocabulary** it wasn't given. This proves the agent isn't hard-wired.

### References
- Dry-run that validated the voice & caught the costing pitfall: `scratchpad/agent-demo/index.html`.
- Costing prompt rule (the instruction Q6 enforces): `PROMPT_NOTES.md`.
- Chart-type mapping per output: ticket #6 (`prototype/pm4py-mapping`).
