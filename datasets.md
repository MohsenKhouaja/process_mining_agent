# Dataset profiles & business stories

Six OCEL datasets for the project, with a landing-page-ready story for each. All are **CC BY 4.0** — free to use, but **you must credit the authors** anywhere you show them (see each entry). Facts marked *(verify)* come from general knowledge, not the dataset page, and should be confirmed by opening the file.

**Honesty rules for the landing page:**
- The simulated logs are **fictional companies** — present them as demo scenarios, not real clients.
- The BPI logs are **real but anonymized** companies — never attach a real brand name, and don't imply they're your customers.
- Don't invent company names or numbers that aren't in the data.

---

## 1. Order Management  *(main pick — use the v4 record)*

- **Record:** Zenodo [18376622](https://zenodo.org/records/18376622) (v4, Nov 2026) — newer edition of the original [8428112](https://zenodo.org/records/8428112). Same size, richer description. Authors: Benedikt Knopp & Wil van der Aalst, RWTH Aachen.
- **Type:** Simulated (CPN-Tools). **Domain:** Order-to-cash / sales & fulfillment.
- **Size:** 21,008 events · 10,840 objects · 11 activities · 6 object types. **SQLite** 10.5 MB (+ JSON, XML, CSV).
- **Object types:** customers, orders, products, items, packages, **employees**.
- **Has:** employees as resources (via qualifiers `primarySalesRep`, `secondarySalesRep`, `packed by`, `forwarded by`, `shipped by`); products carry a **price** and weight. *(Exact attribute names not stated on the page — confirm in the file.)*

**The story (landing page):**
> A products company takes customer orders, registers and bills them, then picks, packs and ships. Sales runs on a "single-face-to-customer" rule — each order goes to the customer's primary sales rep, or a backup if they're unavailable. Warehousing checks stock, reorders when something's out, and bundles items into packages (one package can hold items from several orders). Shipment staff load and send them — though a package can fail delivery more than once before it lands. In the background, inflation keeps nudging prices up, which quietly cools order volumes.

**What the agent should find:** out-of-stock → reorder loops, repeat failed deliveries, which reps carry the load, and how long orders sit between placed and paid.

---

## 2. Procure-to-Pay (P2P)  *(backup — best "what to automate" story)*

- **Record:** Zenodo [8412920](https://zenodo.org/records/8412920) (v1.0, 2023). Authors: Gyunam Park & Leah Tacke genannt Unterberg, RWTH Aachen.
- **Type:** Simulated, but modeled on **real SAP transactions**. **Domain:** Procurement / purchasing → payment.
- **Size:** 14,671 events · 9,543 objects · 10 activities · 7 object types. **SQLite** 13.7 MB (+ JSON, XML).
- **Object types:** not listed on the page — SAP-style (purchase requisition, purchase order, RFQ, quotation, goods receipt, invoice, supplier). *(Confirm in the file.)*
- **Attributes:** not listed on the page — confirm resource & amount before relying on them.

**The story (landing page):**
> A company buys what it needs the proper way: someone raises a purchase requisition, it gets approved, a purchase order goes to a vendor, goods arrive, the invoice is matched three ways, and finance pays. That's the plan. In practice the log is seeded with the problems every procurement team knows — **maverick buying** (orders placed outside the process), **duplicate payments**, and **approvals that drag on for weeks**.

**What the agent should find:** exactly those three — and it's the strongest demo because the problems were *planted on purpose*, so you can prove the agent rediscovers them. Activities are SAP codes (ME51N, F110…) that you'll want to relabel to plain English.

---

## 3. Container Logistics

- **Record:** Zenodo [8428084](https://zenodo.org/records/8428084) (v2, 2023; a newer version exists). Authors: Benedikt Knopp & Nina Graves, RWTH Aachen.
- **Type:** Simulated (CPN-Tools). **Domain:** Export logistics / container shipping.
- **Size:** 35,761 events · 14,013 objects · 14 activities · 7 object types. **SQLite** 16.1 MB (+ JSON, XML).
- **Object types:** Container, Transport Document, Customer Order, Truck, Forklift, Vehicle, Handling Unit.
- **Attributes:** no resource or cost attribute stated on the page.

**The story (landing page):**
> A company sells goods overseas. Each order kicks off a shipment: a transport document is opened, a logistics provider is booked, an empty container is ordered from the depot, a truck collects it, goods are packed and driven to the terminal. There a forklift weighs the container and either loads it straight onto the outbound vehicle or parks it in storage. Vehicles leave twice a week with limited, shared capacity — so **containers sometimes miss their departure** and have to be rescheduled to the next slot, waiting by the ramp in the meantime.

**What the agent should find:** missed-departure reschedules, storage dwell time, and how limited vehicle capacity creates waiting — a good *second* domain to show the agent isn't hard-wired to order-to-cash.

---

## 4. BPI 2019 — real purchase-order data

- **Record:** inside Zenodo [22663565](https://zenodo.org/records/22663565) (`BPIC19_ocel2.zip`, 87.6 MB). OCEL 2.0 conversion by Khayatbashi & Jalali; **cite both this record and the original BPI Challenge 2019**.
- **Type:** **Real** (anonymized). **Domain:** Procure-to-pay.
- **Size *(verify)*:** ~250k cases · ~1.6M events · 40+ activities. Event attributes include user (resource), vendor, spend area, and net order value.

**The story (landing page):**
> A large multinational in the coatings-and-paints industry runs its purchasing through SAP. Every purchase-order line item travels through a three-way match — purchase order, goods receipt, supplier invoice — before it's paid. Across a quarter of a million cases, the reality is messy: invoices that arrive before the goods, prices and quantities changed mid-flight, blocked payments, and "free-text" orders that skip the standard flow entirely.

**What the agent should find:** out-of-order invoicing, repeated price/quantity changes, payment blocks, non-standard purchasing paths — on **real** data, which is the credibility line: *"proven on a real company's purchasing logs, not just a simulation."*

---

## 5. BPI 2017 — real loan applications

- **Record:** inside Zenodo [22663565](https://zenodo.org/records/22663565) (`BPIC17_ocel2.zip`, 65.1 MB). **Cite** this record and the original BPI Challenge 2017.
- **Type:** **Real** (anonymized). **Domain:** Finance / lending.
- **Size *(verify)*:** ~31k applications · ~1.2M events · ~26 activities. Labels prefixed `A_` (application), `O_` (offer), `W_` (workflow).

**The story (landing page):**
> A Dutch bank handles loan applications through an online origination system. A customer applies, the bank makes one or more offers, the customer accepts, refuses or cancels, and the back office works each case through. Because a single application can spawn several offers and loop through repeated status changes, the process fans out into thousands of variants — and some events are generated by the system itself, which can hide where the real waiting happens.

**What the agent should find:** multiple-offer loops, time-to-decision bottlenecks, and system-generated noise that has to be separated from human work — again on **real** data.

---

## 6. Order Management (original 2023 version)

- **Record:** Zenodo [8428112](https://zenodo.org/records/8428112) (v2, 2023).
- Essentially the **same log and story as #1**, earlier edition. Listed for completeness — **prefer the v4 record (#1)**.

---

## The honest tradeoff to know before you build

- **Richest object-centric logs:** the **simulated** ones (Order Management, P2P, Container Logistics). They have real object-to-object relations and attributes — the thing OCEL is *for* — so handover networks, cross-object analysis and cost all work.
- **The BPI real logs have a catch:** this particular OCEL 2.0 conversion, per its own page, has **no object-to-object relations and no object attribute changes**. So they're great for the "real data" headline, but technically thinner for object-centric analysis, and the inner file format is still zipped/unconfirmed. Treat BPI as the *credibility* dataset, not the showcase of object-centric depth.

**Suggested plan:** build and demo on **Order Management (#1)**, prove the "find the planted problems" claim on **P2P (#2)**, and if BPI checks out after unzipping, add **BPI 2019 (#4)** as the "it works on real data too" proof point.

## Real-world data: what actually exists (scoured 2026-12-16)

Short version: **there is no public, real-company, *object-centric* O2C/P2P log.** This is a genuine gap in the field. The real logs are flat; the object-centric logs are simulated. Here's the landscape:

- **Original BPI 2019 — real, rich, but flat.** On 4TU ([DOI 10.4121/uuid:d06aff4b…](https://data.4tu.nl/datasets/46a7e15b-10c7-4ab2-988d-ee67d8ea515a)), IEEE-XES. **251,734 cases · ~1.6M events · 42 activities · 627 users** (607 human, 20 batch). Carries **resource (user)** and **monetary values** (anonymized by a linear transform that keeps 0), plus vendor, spend-area, company, document type. ~695 MB (a 17 MB zipped challenge version also exists). CC BY 4.0. → Real and attribute-rich, but **case-centric (flat)**, not object-centric.
- **BPI 2019 OCEL conversion** — same authors, `.jsonocel`, 68 MB, on both 4TU and Zenodo. Object-*shaped* but, per the records, **no object-to-object relations** → thin (as discussed).
- **OCEL 1.0 reference collection** ([Zenodo 8260949](https://zenodo.org/records/8260949)) — *does* contain `p2p` and `o2c` logs, but they're described only as **"realistic examples"** (the ocel-standard.org reference logs by A. Berti). Provenance is **not real-company** — treat as simulated. Small (2–3 MB each), OCEL 1.0.
- **Real + object-centric from SAP** exists only in **research papers** (extracted from an *educational* SAP instance, or from an industry partner's system) — **not publicly downloadable.**

**Why this gap exists — and why it helps your pitch:** real object-centric data is scarce precisely because *extracting* it from scattered systems is the hard part. That extraction is **exactly the hard part that process-intelligence tools are built around.** So the absence of public real OCEL data isn't a weakness in your project — it's evidence the problem is real.

### The strongest real-data option: build object-centric from flat BPI yourself
Take the **real** BPI 2019 XES and convert it to an object-centric log by declaring object types from its columns (purchase document, item, vendor, invoice). pm4py supports this. You'd get **real data + object structure**, and the conversion itself demonstrates the normalize/Observe step. More work, but it's the most credible and most on-theme option. The ready-made simulated logs stay the easiest path for showing object-centric *depth*.

> **How to do this (reference only — not built yet).** Written down so it's ready when we decide to do it. Don't run it now.
>
> **Source & idea.** BPI 2019 XES is a flat log: one case = one purchase-order *line item*, with rich columns (Purchasing Document, Item, Item Type, Vendor, Spend area, Company, Document Type, GR/IR flags, user/resource, anonymized value). The conversion lifts some of those columns into **objects** and turns each case into events that touch several objects.
>
> **Steps:**
> 1. **Load the XES** into a dataframe: `log = pm4py.read_xes("BPI_Challenge_2019.xes")`.
> 2. **Pick object types** from columns whose values identify a real thing:
>    - `Purchasing Document` → **purchase order**
>    - `Item` (or PO+Item combined) → **PO line item**
>    - `Vendor` → **vendor**
>    - optionally derive **invoice** / **goods receipt** objects from the invoice/GR activities.
> 3. **Convert to OCEL**, declaring those columns as object types:
>    `ocel = pm4py.convert_log_to_ocel(log, activity_key="concept:name", timestamp_key="time:timestamp", object_types=["Purchasing Document", "Item", "Vendor"])`.
>    Each listed column's values become objects, and every event links to the objects it mentions.
> 4. **Add the object-to-object relations the flat log implies** (this is the step that fixes the "thinness"): each *PO line item* **belongs to** its *purchase order*; each *purchase order* is **placed with** its *vendor*. Add these as O2O relations on the OCEL object.
> 5. **Attach object attributes:** vendor/spend-area/company on the purchase order; the (anonymized) value and item type on the line item.
> 6. **Export** to the format our stack reads: `pm4py.write_ocel2_sqlite(ocel, "bpi19.sqlite")` (or `write_ocel2_json`). It then loads via `load_ocel` into the pm4py MCP, and DuckDB can read the same SQLite.
>
> **Watch out for:** BPI 2019 is large (~1.6M events) — **sample or filter to one spend area / a date window** for a responsive demo. Values are anonymized (a linear transform keeping 0), so report them as relative, not absolute currency. Decide early whether invoice and goods-receipt become their own object types or stay as activities — it changes which object-centric questions you can ask.

## Verification results — Order Management & P2P (2026-12-16, loaded locally)

Both SQLite files downloaded, inspected, **loaded cleanly in pm4py** (`read_ocel2_sqlite`), and passed a messiness check. Both are confirmed good to build on.

**Order Management** (`data/order_management.sqlite`) — 21,008 events · 10,840 objects · 147,463 event→object relations.
- **Resource:** ✅ `object_Employees` has a `role` attribute (Sales + 2 more); event→object relations carry role qualifiers (`sales person`, `packer`, `forwarder`, `shipper`).
- **Money:** ✅ `price` populated on products (120/160), items (7,659) and orders (2,000) — real values like 99.99, 1353.98.
- **O2O relations:** ✅ 28,391, with qualifiers `contains`, `comprises`, `places`, `primarySalesRep`, `packed by`, `shipped by`.
- **Messiness (flattened on *items*):** 276 variants, top path only **15%**, **85% deviate**, 11% rework, ~8 events/case. (On *orders* it's tamer: 5 variants, 22% deviate — late payers needing 1–4 reminders.) → plenty of signal.

**Procure-to-Pay** (`data/ocel2-p2p.sqlite`) — 14,671 events · 9,543 objects · 35,927 relations. (It's the SAP "Global Bike" training company.)
- **Resource:** ✅ event-level `resource` attribute, populated with departments ("Procurement Order Manager", "Warehouse Department", "Finance/Account Department").
- **Money:** ✅ real amounts — `material.NetPrice` (400.0), `invoicereceipt.CreditAmount/DebitAmount` (69,300), `payment.Amount` (2,850); plus a `PaymentBlock` field for the blocked-payment story.
- **O2O relations:** ✅ 20,402 (`Materials of Purchase Order`, `Invoice Receipt of Goods Receipt`, …).
- **Messiness (flattened on *purchase_order*):** 40 variants, top path only **19%**, **81% deviate**, **83% rework** (repeated goods receipts / split deliveries), ~6 events/case. → very rich automation signal.

**Conclusion:** both load, both carry the resource + amount attributes we need, both have real object-to-object structure, and neither is too clean. No fallback needed. *(Note: pm4py prints an AGPL banner on load — expected; it's the license flag already in the plan.)*

## Still needs file-level verification (later)
- **Unzip the BPI files** (#4, #5) to confirm inner format and what survived the conversion — only if we pursue the real-data arm.
- Container Logistics (#3) — not yet downloaded; verify if/when we add it to the demo rotation.


## Final prepared numbers (from `prepare_dataset`, 2026-12-19)

Produced by `python -m observe.datasets.prepare` (DuckDB only). Counts are of the *prepared* logs; the BPI logs are deterministic samples (BPIC19: 1-in-40 purchase orders, 1,954 POs; BPIC17: 1-in-30 applications plus one case to cover the rare 26th activity, 1,065 applications, all 26 activities). Bogus BPIC19 timestamps (year 2008, 45 events) are flagged `ts_suspect` and left out of duration analyses.

| id | events | objects | activities | object types | time span | default case type | events with a resource |
|---|---|---|---|---|---|---|---|
| `om` | 21,008 | 10,840 | 11 | 6 | 2023-04-03 to 2024-06-04 | items | 78.3% |
| `om2023` | 21,008 | 10,840 | 11 | 6 | 2023-04-03 to 2024-06-04 | items | 78.3% |
| `p2p` | 14,671 | 9,543 | 10 | 7 | 2022-04-01 to 2024-10-31 | purchase_order | 100.0% |
| `container` | 35,372 | 13,882 | 14 | 7 | 2023-05-22 to 2024-08-21 | container | 57.3% |
| `bpic19` | 44,798 | 9,812 | 34 | 4 | 2017-11-23 to 2019-01-17 | po_item | 73.2% |
| `bpic17` | 40,815 | 3,737 | 26 | 4 | 2016-01-02 to 2017-01-31 | application | 100.0% |

OM golden facts: 21,008 events, 2,000 orders, `sum(orders_current.price)` = 4,761,910 (per distinct order), 7,659 item cases with 255 variants (top variant 1,190 = 15.5%, so 84.5% of items deviate). P2P: 315 of 1,598 purchase orders have more than one payment (80.5% of POs deviate from the top variant).
