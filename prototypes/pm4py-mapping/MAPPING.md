# pm4py output → UI mapping (ContextPath "Observe")

**Dataset:** `order_management.sqlite` (OCEL 2.0, Order-to-Cash).
**Flattened object type:** `items` — chosen over `orders` because the item/fulfilment view is the only flatten that exposes the full end-to-end process (all 11 activities, picking + packaging + delivery + payment + reorder/out-of-stock + failed-delivery rework). Flattening on `orders` collapses to just 4 order-lifecycle activities / 5 variants, too thin to exercise the chart whitelist.
**Scale:** 7,659 cases · 60,935 events (of 21,008 total events) · mean 7.96 events/case.
**Whitelist of marks used:** stat tile · bar (vertical/horizontal) · grouped bar · stacked bar · line · area · plain table. **No pie, no Petri-net/BPMN/DFG graph.**
**Theme:** shadcn-style — colors only via `hsl(var(--chart-1..5))`, cards, muted gridlines, legend, tooltips.

| # | pm4py output / tool | UI mark | Data shape (keys/columns) | Rationale |
|---|---------------------|---------|---------------------------|-----------|
| 1 | Distinct variant count (`pm4py.get_variants`) | **Stat tile** | `276` (int) | Single headline scalar; no axis needed. |
| 2 | Deviation % = cases off the most-common variant (conformance) | **Stat tile** | `84.6` (%) | One number; the "how messy" KPI. |
| 3 | Rework % = cases with ≥1 repeated activity | **Stat tile** | `11.1` (%) | One number; flags self-loops at a glance. |
| 4 | Mean events per case (log size stat) | **Stat tile** | `7.96` (float) | Single scalar; process-complexity proxy. |
| 5 | Activity frequency (`get_event_attribute_values` / activity count) | **Horizontal bar** | `[{activity, count}]` (11 rows) | Ranks nominal categories by volume; long activity names stay readable on the Y axis. |
| 6 | Variants + frequency (`variants_get` / `get_variants`), top 8 | **Horizontal bar** (count, % label) | `[{variant, count, pct}]` (cap 8) | Ranked categories; long sequence strings go in the tooltip, not the axis. Cap at top-8 of 276. |
| 7 | Start & end activities (`get_start_activities` / `get_end_activities`) | **Plain table** | `[{activity, role, count}]` (3 rows) | Very low cardinality (1 start, 2 ends) — a chart would be overkill. |
| 8 | Case throughput over time (arrival rate; first-event ts per month) | **Area (time series)** | `[{period, cases}]` (12 pts) | Continuous time trend; filled band emphasises volume. |
| 9 | Case duration distribution (max(ts)−min(ts) per case → histogram) | **Vertical bar (histogram)** | `[{bucket, cases}]` (8 buckets) | Shows shape/skew of a numeric distribution. |
| 10 | Case duration quantiles p50/p75/p90/p99 | **Line** | `[{q, days}]` (4 pts) | The quantile curve; the steep p90→p99 jump (32→64d) reads instantly. |
| 11 | Rework — top repeated activities | **Grouped bar (2 series)** | `[{activity, extra, cases}]` | Compares repeat volume vs case reach side by side. |
| 12 | Conformance — happy path vs deviating | **Single 100% stacked bar** | `[{name, happy, deviating}]` | Part-to-whole split without a pie. |
| 13 | Bottlenecks — mean waiting time per directly-follows edge (perf. DFG), top 8 | **Horizontal bar** | `[{transition, days, n}]` (cap 8) | Ranks edges by wait time; the DFG *graph* is intentionally NOT drawn (whitelist). |
| 14 | Resource "who" cut — distinct events per employee (OCEL event-object relations), top 12 | **Horizontal bar** | `[{employee, events}]` (cap 12) | Ranks resources by load; exposes the 7 core pickers vs long tail. |
| 15 | Handover / role cut — event-object relation qualifiers | **Bar (colored per category)** | `[{role, events}]` (5 rows) | Compares a handful of role categories by event volume. |

## Notes / caveats for the human
- Tiles #1–4 are the same numbers surfaced again inside charts #6/#12/#11 — intentional (KPI at top, detail below).
- "Deviation %" uses the single most-common variant as the happy path. If the agent defines the happy path as a *set* of accepted variants (e.g. top-k, or a conformance model), this number shrinks — flag as a config knob.
- Bottleneck #1/#2 (`confirm order → payment reminder`, `payment reminder → payment reminder`, ~20d) have low support (n=30 / n=468); the high-support bottleneck is `package delivered → payment reminder` (13.95d, n=1,606). Consider surfacing `n` (shown in tooltip) to avoid over-reacting to thin edges.
- `items` flatten means one order with N items produces N cases; durations/variants are per-item, not per-order. The agent should state the unit of analysis in the UI.
