# Observe

### Ask your event log where the money leaks.

Observe is an AI analyst for business operations. Connect it to the trail of events a company's systems
already record (orders, invoices, deliveries, approvals), ask a question in plain English, and within seconds
you get **hard numbers, a clear chart and a concrete recommendation**: what to automate, where work gets
stuck, and how much money is tied up along the way.

**[▶ Try the live demo](https://processminer-ai.vercel.app)** &nbsp;·&nbsp; no sign-up · six companies to explore · answers in seconds

![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-streaming-009688?logo=fastapi&logoColor=white)
![LangGraph](https://img.shields.io/badge/LangGraph-AI_agent-1C3C3C)
![DuckDB](https://img.shields.io/badge/DuckDB-analytics-FFF000?logo=duckdb&logoColor=black)
![pm4py](https://img.shields.io/badge/pm4py-process_mining-6A1B9A)
![Next.js](https://img.shields.io/badge/Next.js-assistant--ui-000000?logo=nextdotjs&logoColor=white)
![Vercel](https://img.shields.io/badge/frontend-Vercel-000000?logo=vercel&logoColor=white)
![AWS](https://img.shields.io/badge/backend-AWS-FF9900?logo=amazonaws&logoColor=white)

<p align="center">
  <img src="docs/img/landing.png" alt="Observe: a business question, the analysis steps, a chart and a plain-English recommendation" width="900">
</p>

---

## Process mining, in plain English

Every time someone in a company does something in a software system (creates an order, approves a
purchase, records a delivery, pays an invoice), the system quietly writes down **what happened, to which
document, and when**. Nobody looks at these records. They pile up by the millions.

**Process mining** reads that pile of records and rebuilds the real story of how work flows through the
company, step by step, for every single order or invoice. Think of it as the **flight recorder of a
business**: instead of asking people how the process works, you watch what actually happened.

And what actually happened is almost never what the manual says:

```mermaid
flowchart TB
    subgraph Manual["📘 How the process is supposed to work"]
        direction LR
        A1["Order placed"] --> A2["Goods arrive"] --> A3["Invoice checked"] --> A4["Supplier paid"]
    end
    subgraph Reality["🔍 What the event log actually shows"]
        direction LR
        B1["Order placed"] --> B2["Price changed"] --> B3["Invoice arrives<br/>before the goods"] --> B4["Payment<br/>blocked"] --> B5["Unblocked by hand<br/>weeks later"] --> B6["Supplier<br/>paid late"]
    end
    Manual ~~~ Reality
    style B2 fill:#FDE7DA,stroke:#F26B21
    style B3 fill:#FDE7DA,stroke:#F26B21
    style B4 fill:#FDE7DA,stroke:#F26B21
    style B5 fill:#FDE7DA,stroke:#F26B21
```

Every detour in the second picture costs **time, labour and cash**. Process mining finds those detours,
counts them and prices them. That is how companies decide **what to automate first**, because they can
see exactly where people spend their days fixing the same problems by hand.

The catch: traditional process-mining tools are built for analysts. They take weeks to set up and answer
with complex diagrams that only specialists can read.

**Observe removes that barrier.** You ask a question the way you'd ask a colleague, and an AI agent does the
analysis for you: it queries the data, runs the process-mining algorithms, draws the chart and tells you
what to do about it.

---

## A real company, a real problem

To show what Observe can do, here is real, anonymised data from a **large multinational in the paints and
coatings industry**, released for the international *BPI Challenge 2019*. It covers a full year of the
company's **purchasing**: every pigment, raw material and service it bought, tracked in its SAP system
from order to payment. The full log holds about **250,000 purchase-order lines, 1.6 million events and more
than 600 employees**.

Purchasing at a company like this follows a rule called the **three-way match**. Before a supplier gets
paid, three documents must agree with each other:

```mermaid
flowchart LR
    PO["📄 Purchase order<br/><i>what we asked for</i>"] --> M{"Do all three<br/>match?"}
    GR["📦 Goods receipt<br/><i>what actually arrived</i>"] --> M
    INV["🧾 Supplier invoice<br/><i>what we're asked to pay</i>"] --> M
    M -->|yes| PAY["✅ Pay the supplier"]
    M -->|no| BLK["⛔ Payment blocked<br/>until someone fixes it"]
```

Simple on paper. Here is what Observe found when it looked at what really happens.

### Most purchases leave the textbook path

```mermaid
%%{init: {'theme':'base','themeVariables':{'pie1':'#1E3A5F','pie2':'#F26B21','pieTitleTextSize':'18px','pieSectionTextColor':'#ffffff','pieStrokeColor':'#ffffff','pieOpacity':'1'}}}%%
pie showData
    title Purchase-order lines that follow the textbook flow
    "Textbook flow (order, goods, invoice, paid)" : 30.7
    "Detours, rework or incomplete" : 69.3
```

Only **3 in 10** purchase-order lines go cleanly from order to payment. Observe found **over 660 different
paths** through what is supposed to be one process.

### The friction is everywhere

```mermaid
%%{init: {'theme':'base','themeVariables':{'xyChart':{'plotColorPalette':'#F26B21'}}}}%%
xychart-beta
    title "Share of purchase-order lines hit by each problem (%)"
    x-axis ["Payment blocked", "Price or quantity changed", "Invoice before goods"]
    y-axis "Purchase-order lines (%)" 0 --> 30
    bar [25.9, 10.0, 7.9]
```

**One in four** purchase lines has its payment blocked, and every one of those blocks has to be cleared
by a person before the supplier gets paid.

### And invoices sit waiting for weeks

```mermaid
%%{init: {'theme':'base','themeVariables':{'xyChart':{'plotColorPalette':'#F26B21'}}}}%%
xychart-beta
    title "Median wait between steps (days)"
    x-axis ["Invoice → paid", "Unblocked → paid", "Goods → invoice", "Invoice → unblocked", "Sent → recorded"]
    y-axis "Days" 0 --> 40
    bar [37.8, 19.9, 12.0, 8.7, 5.4]
```

From creating the order to paying the invoice takes a median of **78 days**. The single biggest wait is
the **38 days** between recording an invoice and actually paying it.

### People are still doing the machine's job

```mermaid
%%{init: {'theme':'base','themeVariables':{'xyChart':{'plotColorPalette':'#F26B21'}}}}%%
xychart-beta
    title "Share of each step done by hand, not by automation (%)"
    x-axis ["Invoice entry", "Order line", "Order confirm", "Goods receipt", "Clear block"]
    y-axis "Done by a person (%)" 0 --> 100
    bar [96.1, 92.9, 86.2, 70.7, 69.3]
```

**86% of all recorded steps are performed by people.** A single employee handles **1 in 7** of them, which
is a serious key-person risk for a company of this size.

### What that means for the business

| What Observe found | The number | Why the CFO cares |
|---|---|---|
| Purchase lines that follow the textbook flow | **31%** | The "exception" is actually the normal way of working |
| Lines whose payment was blocked | **26%** | Late payments, strained suppliers, lost early-payment discounts |
| Median time from order to paid invoice | **78 days** | Cash planning and supplier terms are built on guesswork |
| Invoices entered by hand | **96%** | The clearest case for invoice automation |
| Steps carried by one single employee | **1 in 7** | One sick day slows down the whole purchasing team |

**Observe's recommendation:** automate invoice capture and the clearing of payment blocks. Together they
touch almost every purchase line, and both are rule-based work that software does in seconds.

All of this comes from asking Observe a handful of plain questions, such as *"How many purchase-order lines
follow the standard path?"* or *"Where do purchase orders wait the longest?"*

---

## Who it's for

```mermaid
flowchart LR
    Q["💬 A business question<br/><i>'Where are we losing money?'</i>"] --> O["🤖 Observe<br/>queries · mines · charts"]
    O --> A["📊 An answer with evidence<br/>numbers, chart, every query visible"]
    A --> D["✅ A decision<br/>what to automate, fix or renegotiate"]
```

- **Finance leaders** find where cash gets stuck and which delays are costing money.
- **Operations and process owners** see where work really waits, repeats or goes off-track.
- **Automation and transformation teams** get a ranked, evidence-backed list of what to automate first,
  with the business case already sized.
- **Consultants** turn a raw data export into a client-ready diagnosis in minutes instead of weeks.

No dashboards to build, no query language to learn, no process diagrams to decode.

---

## Why it's different

Most "chat with your data" tools are a language model writing SQL against whatever tables exist. On real
operational data that approach confidently returns the wrong money. Observe is engineered so that every
number it shows can be trusted.

### 1. It gets the money right

Business data is connected: one order has many items, one delivery carries items from many orders. Join it
the naive way and every order's value gets counted once per item. On a standard order-to-cash benchmark
log, that mistake inflates revenue by **4.8×**:

```mermaid
%%{init: {'theme':'base','themeVariables':{'xyChart':{'plotColorPalette':'#F26B21'}}}}%%
xychart-beta
    title "Total order value, two ways (USD millions)"
    x-axis ["Naive join", "Observe"]
    y-axis "USD millions" 0 --> 25
    bar [22.7, 4.76]
```

Observe fixes this in its data layer, before the AI ever sees the data. Every log is converted into one
clean, consistent structure in which money always belongs to the right business object and is counted
exactly once.

### 2. The AI can't make up the numbers in a chart

The AI decides how a chart *looks*; it never decides what's *in* it. Every chart is drawn from a stored,
verified query result.

### 3. Every query is checked before it runs

Each query passes a structural safety check and is then dry-run by the database engine itself on a
read-only connection. Mistakes come back as clear, typed errors that the agent fixes on its own, and a hard
limit stops it from ever looping.

### 4. Real process-mining power, without the diagrams

Eight built-in analyses (variants, bottlenecks, rework, throughput, workload and more) answer the common
questions instantly and consistently. For anything deeper, the agent has the full **pm4py**
process-mining toolkit at hand, and it always reports back in plain business language.

### 5. Business cases you can defend

The built-in cost model sizes any automation from editable assumptions (minutes per step, hourly rate,
exception rate) and reports **labour saved** and **cash in scope** separately, never blended into one
inflated "savings" figure.

### 6. Fast and cheap to run

A typical answer arrives in seconds and costs **about a third of a cent** in AI usage. The AI model can be
swapped with a single setting.

| | Typical text-to-SQL chatbot | Observe |
|---|---|---|
| Data the AI queries | Raw source tables | A clean structure, identical across companies |
| Money on connected records | Silently multiplied | Counted once per business object |
| Chart contents | Whatever the model writes | Verified query results only |
| Query safety | Run and hope | Checked, then dry-run on a read-only engine |
| Process questions | New SQL every time | Built-in analyses + full process-mining toolkit |
| Transparency | A final answer | Every step streamed live, every query one click away |

---

## How it works

```mermaid
flowchart TB
    subgraph Build["Data preparation (once per company)"]
        RAW[("Raw event log<br/>OCEL 2.0")] --> PREP["prepare_dataset<br/>(DuckDB)"]
        PREP --> DUCK[("Clean analytics database<br/>same structure for every company")]
        PREP --> PQ[("Ordered process logs<br/>one per business object")]
    end

    subgraph Vercel["Frontend · Vercel"]
        UI["Chat interface<br/>Next.js + assistant-ui + live charts"]
        PROXY["Secure API route"]
        UI --> PROXY
    end

    subgraph EC2["Backend · AWS"]
        API["FastAPI<br/>live streaming"]
        AGENT["LangGraph AI agent"]
        TOOLS["Agent tools<br/>schema · analyses · process mining<br/>SQL · charts · cost model · planning"]
        MD["DuckDB engine<br/>(MCP server)"]
        PM["pm4py process mining<br/>(MCP server)"]
        STORE[("Verified results")]
        API --> AGENT --> TOOLS
        TOOLS --> MD
        TOOLS --> PM
        TOOLS --> STORE
    end

    LLM["Large language model<br/>via OpenRouter"]

    USER(["Business user"]) --> UI
    PROXY --> API
    AGENT <--> LLM
    MD --> DUCK
    PM --> PQ
```

### One question, end to end

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant F as Chat interface
    participant B as Backend
    participant G as AI agent
    participant M as Language model
    participant T as Analytics + process mining

    U->>F: "Where do purchase orders wait the longest?"
    F->>B: question (streamed connection)
    B->>G: start, bound to the chosen company
    G->>M: question + data structure + tools
    M-->>G: run the bottleneck analysis
    G->>T: analyse waits between steps
    T-->>G: verified results
    G-->>F: live step: "Analysis: where cases wait" ✓
    M-->>G: draw a bar chart of the results
    G-->>F: chart
    M-->>G: recommendation
    G-->>F: answer, streamed word by word
    F-->>U: steps, chart and recommendation
```

Every step appears live in the interface while the agent works, so users can watch the analysis happen and
open any query to see exactly where a number came from.

---

## Six companies to explore

Pick a company in the demo and start asking. Each conversation stays with one company.

| Company | Business | Events | Data |
|---|---|---:|---|
| Paints and coatings multinational | Purchasing (BPI 2019) | 44,798 | **real** |
| Dutch bank | Loan applications (BPI 2017) | 40,815 | **real** |
| Products company | Order-to-cash | 21,008 | benchmark |
| Products company, 2023 edition | Order-to-cash | 21,008 | benchmark |
| Bike manufacturer | Procure-to-pay on SAP | 14,671 | benchmark |
| Overseas exporter | Container logistics | 35,372 | benchmark |

<p align="center">
  <img src="docs/img/chat.png" alt="The chat screen: company selector, company story, key facts and starter questions" width="900">
</p>

---

## Run it locally

```bash
cd backend && uv sync
```

```bash
make prepare
```

```bash
cd backend && uv run uvicorn observe.api.main:app --port 8000
```

```bash
cd frontend && cp env.example .env.local && npm install && npm run dev
```

Add an OpenRouter API key to `.env` (see `.env.example`) and open http://localhost:3000.

---

## Data credits

Datasets are published under CC BY 4.0. Full attribution is in [`NOTICE`](NOTICE).
