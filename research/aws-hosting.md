# Research: Cheapest reasonable AWS hosting for the process-mining agent demo

Ticket: MohsenKhouaja/process_mining_agent#3
Date: 2026-12-17
Region assumed for all pricing: **US East (N. Virginia), `us-east-1`**. Prices are USD, on-demand, and 730 hours = 1 month.

## The awkward component (the constraint that drives everything)

The **pm4py MCP server** (`azizketata/pm4py-mcp`) is:

- **stdio-first** — speaks the MCP stdio transport, i.e. it is meant to be launched as a child process by its client and talk over stdin/stdout, not over HTTP.
- **stateful** — it holds an **in-memory LRU cache of 8 data handles with a 1-hour TTL**. The cache only has value if the *same process stays alive* between requests.
- **needs Graphviz `dot` on PATH** — a native binary dependency (installed via `apt-get install graphviz` in the image / on the box).

Consequences:

1. **It cannot be a plain stateless Lambda.** No stdio channel to the client, no persistent process memory between invocations, and cold starts would drop the LRU cache every time — the cache (and its 1-hour TTL) becomes meaningless.
2. **Scale-to-zero is actively counterproductive here.** Every scale-up is a cold start that (a) re-pulls/starts the container and (b) starts with an empty cache. The 1-hour TTL assumes the process lives at least an hour. So the design wants an **always-on (or at least idle-but-warm) process**, not aggressive scale-to-zero.
3. **The stdio transport is cheapest to satisfy by co-location.** If the LangGraph agent and the pm4py MCP live in the *same* container/box, the agent just spawns the MCP as a stdio subprocess (exactly how MCP stdio is designed to work). No HTTP wrapper, no second network service, no second bill. Any option that forces the MCP behind HTTP (App Runner, Lightsail *container* service, a standalone Fargate service fronted by a load balancer) needs an extra HTTP/streamable-HTTP shim around a stdio server, which is avoidable work.

The other pieces are flexible and light: the **DuckDB/MotherDuck MCP** (`motherduckdb/mcp-server-motherduck`, also stdio, reads a local SQLite/DuckDB file), the **LangGraph agent**, and the **Next.js / assistant-ui frontend**.

---

## 1. Comparison of hosting options for the pm4py MCP

All compute figures are for the smallest sane config for "pm4py + graphviz + agent". Fargate minimum task is 0.25 vCPU / 0.5 GB; App Runner minimum is 0.25 vCPU / 0.5 GB; Lightsail/EC2 figures as noted.

| Option | Always-on vs scale-to-zero | Cold-start / cache behavior | Est. monthly cost (light traffic) | Pros | Cons |
|---|---|---|---|---|---|
| **EC2 `t4g.small`** (ARM, 2 GB, always-on) | Always-on (stop = manual) | No cold start while up; cache lives for the process's lifetime; lost only on reboot/redeploy | **~$17.5/mo** = $12.26 compute + ~$3.65 public IPv4 + ~$1.6 EBS gp3 20 GB | Native stdio (agent spawns MCP subprocess); `apt install graphviz`; full control; co-locate agent + both MCPs + DuckDB file; IAM instance role → clean SSM access | You patch the OS; no managed scaling; single node; separate IPv4/EBS/egress line items |
| **EC2 `t4g.micro`** (ARM, 1 GB, always-on) | Always-on | Same as above | **~$11.4/mo** = $6.13 compute + $3.65 IPv4 + $1.6 EBS | Cheapest EC2; same benefits | 1 GB RAM is tight for pm4py + graphviz + agent + Next.js together |
| **Lightsail instance (VPS), $12 bundle** (2 GB / 2 vCPU / 60 GB SSD / 3 TB transfer) | Always-on | Same as EC2 (it *is* a managed VM) | **$12/mo flat** (IPv4, disk, 3 TB egress all included) | Flat, predictable price; transfer + IPv4 + disk bundled; `apt install graphviz`; native stdio co-location; simplest "one box, one bill" | No IAM instance role → SSM/Secrets access needs an IAM access key; fewer AWS-native knobs |
| **Lightsail *container* service, Nano** ($7/mo, 0.25 vCPU / 512 MB, always-on) | Always-on | Cache persists while container runs | **$7/mo flat** (incl. 500 GB transfer + HTTPS endpoint) | Cheapest always-on managed container; flat price; free TLS endpoint | HTTP-only (needs an HTTP shim for the stdio MCP unless agent is co-located in the same container); 512 MB is very tight; less flexible |
| **ECS Fargate** (ARM 0.25 vCPU / 0.5 GB, 1 task always-on) | Always-on (`desiredCount=1`) | Cache persists while task runs; **lost on every task recycle/deploy** | **~$7.2/mo** compute (0.25×$0.03238 + 0.5×$0.00356)×730; **+ ~$16/mo if an ALB is added** | Managed, no OS patching; image-based; co-locate agent + MCP in one task → stdio works inside the task | Fronting it for inbound HTTP usually means an ALB (~$16/mo) which dwarfs the compute; more moving parts than a VM |
| **ECS Fargate, scale-to-zero** (EventBridge / `desiredCount=0` when idle) | Scale-to-zero | **Cache dropped on every idle→active cycle**; cold start ~20-40 s (image pull + container + graphviz ready); 1-hour TTL becomes pointless | **~$0-3/mo** compute when mostly idle | Lowest compute cost when truly idle | Defeats the whole point of the LRU cache; cold-start latency on first request; orchestration complexity |
| **AWS App Runner** (0.25 vCPU / 0.5 GB) | "Scale to 1 provisioned instance" (not true zero) or **manual pause** | While idle, **CPU is paused but provisioned memory is retained**, so the in-memory cache *survives* idle periods — a surprisingly good fit. Manual pause = $0 but a cold resume loses the cache. | **~$3-5/mo** = idle memory 0.5 GB × $0.007 × 730 (~$2.56) + tiny active vCPU/mem during the few dozen requests | Fully managed, auto TLS, cheap, keeps memory warm while idle | **HTTP-only** — needs a streamable-HTTP transport/shim around the stdio MCP; container-image or repo source only; no stdio |

### Reading of the table

- Raw compute is cheapest on Fargate scale-to-zero and App Runner, but **scale-to-zero breaks the cache** and **both are HTTP-first** so they fight the stdio design.
- Once you add the real-world front door (an ALB for Fargate, or an HTTP shim for the stdio MCP), the "cheap" managed options stop being cheap or simple.
- The **always-on small box** (Lightsail $12 VPS, or EC2 `t4g.small`) is the natural home for a stdio + stateful + native-binary process, and at light traffic it is both the cheapest *all-in* and the least work.

---

## 2. Recommended overall architecture

**One always-on small box running everything via Docker Compose.** Recommended: **Lightsail $12/mo instance (2 GB / 2 vCPU / 60 GB SSD / 3 TB transfer)** for flat, all-inclusive pricing; or **EC2 `t4g.small`** if you want native IAM instance roles and AWS-native tooling.

```
                       Internet (HTTPS)
                            │
              ┌─────────────▼──────────────┐
              │   Lightsail $12 VPS / EC2   │
              │          t4g.small          │   one box, one bill
              │                             │
              │  ┌───────────────────────┐  │
              │  │  Next.js / assistant-ui│  │  (or S3+CloudFront, see below)
              │  └───────────┬───────────┘  │
              │  ┌───────────▼───────────┐  │
              │  │   LangGraph agent      │  │
              │  │  spawns stdio children:│  │
              │  │   • pm4py MCP  (cache  │  │  ← graphviz `dot` in the image,
              │  │     lives in-process)  │  │     cache persists for process life
              │  │   • DuckDB/MotherDuck  │  │
              │  │     MCP → local .duckdb│  │
              │  └───────────────────────┘  │
              │   local DuckDB/SQLite file  │
              └─────────────────────────────┘
```

**Why this layout:**

- **pm4py MCP + LangGraph agent in the same container.** The agent launches the MCP over stdio (native transport) and the LRU cache lives in a process that stays up 24/7 — the 1-hour TTL behaves as designed, no cold starts, no HTTP shim. Graphviz is baked into the image (`apt-get install -y graphviz`).
- **DuckDB MCP on the same box.** It reads a local file; co-locating removes network latency and keeps the data on one disk. The DuckDB file lives on the instance SSD (Lightsail) or an EBS volume (EC2) so it survives restarts.
- **Frontend:** two reasonable choices, both cheap at light traffic:
  - **Simplest / one bill:** serve the Next.js app from the same box behind a lightweight reverse proxy (Caddy/Nginx for TLS). Zero extra AWS cost.
  - **Most "correct" & near-free:** static-export or SSR the Next.js app and host on **S3 + CloudFront** (or AWS Amplify Hosting), ~$0-1/mo at this traffic, keeping the box purely for the agent + MCPs. Pick this if you want the UI decoupled from the agent box.

**Why not the managed-container options as the primary home:** App Runner and Lightsail *container* services and standalone Fargate are HTTP-first, so they'd need an HTTP wrapper around the stdio MCP, and their headline advantage — scale-to-zero / managed autoscaling — is wasted (or harmful) because scale-to-zero destroys the cache. App Runner is the *best* choice **if** you specifically want zero OS management: it keeps provisioned memory warm while idle (so the cache survives) for ~$3-5/mo, but you must run the MCP behind streamable-HTTP. For "cheapest reasonable + least friction with a stdio, stateful, graphviz process," the single always-on box wins.

---

## 3. Secrets handling recommendation

**Use SSM Parameter Store `SecureString` (Standard tier) — it is free — for the Anthropic API key and any DB/connection secrets. Avoid Secrets Manager unless you need automatic rotation.**

| Option | Cost | Fit here |
|---|---|---|
| **SSM Parameter Store, Standard `SecureString`** | **$0** storage; standard-throughput API calls are "no additional charge" (KMS decrypt is effectively free at this volume) | **Recommended.** Store `ANTHROPIC_API_KEY` etc. as encrypted parameters; fetch at container/boot start into env vars. Zero recurring cost. |
| **SSM Parameter Store, Advanced** | $0.05 / parameter / month + $0.05 / 10k API calls | Only if you need >4 KB values or >10k params; not needed for a demo |
| **AWS Secrets Manager** | **$0.40 / secret / month** + $0.05 / 10k API calls | Overkill for a demo. Worth it only for built-in automatic rotation (e.g. rotating DB creds) |
| **Plain env vars / `.env` in the image** | $0 | Avoid — easy to leak into git or image layers |

**Mechanics by host:**

- **EC2:** attach an **IAM instance role** with least-privilege `ssm:GetParameter(s)` + `kms:Decrypt` on just those parameters; the box reads secrets at startup with no long-lived keys on disk. This is a concrete reason to prefer EC2 if you care about clean secret access.
- **Lightsail (VPS or container):** Lightsail instances **cannot assume an IAM role** for other AWS services, so you either (a) create a dedicated least-privilege **IAM user access key** stored on the box to call SSM, or (b) set the secrets as encrypted environment variables in the Lightsail container-service deployment config. Option (a) keeps a single source of truth in SSM; (b) is simplest but spreads secrets.

Either way: never bake keys into the Docker image or commit them; inject at runtime.

---

## 4. Monthly cost estimate (light demo traffic: ~a few dozen conversations/month, often idle)

Infrastructure and LLM are separate line items, as requested.

### Infrastructure (pick one hosting row)

**Recommended — Lightsail $12 VPS (flat, all-inclusive):**

| Line item | Monthly |
|---|---|
| Lightsail instance, $12 bundle (2 GB / 2 vCPU / 60 GB SSD, incl. public IPv4 + 3 TB transfer) | $12.00 |
| SSM Parameter Store (Standard SecureString) | $0.00 |
| Frontend (served on same box) | $0.00 |
| **Infra subtotal** | **~$12/mo** |

**Alternative — EC2 `t4g.small` (AWS-native, IAM instance role):**

| Line item | Monthly |
|---|---|
| EC2 `t4g.small` on-demand, 24/7 ($0.0168/hr × 730) | $12.26 |
| Public IPv4 address ($0.005/hr × 730) | ~$3.65 |
| EBS gp3 root volume, 20 GB (~$0.08/GB-mo) | ~$1.60 |
| Data transfer out (light) | ~$0-1 |
| SSM Parameter Store (Standard) | $0.00 |
| Frontend on S3 + CloudFront (light) | ~$0-1 |
| **Infra subtotal** | **~$17-18/mo** |

(Using `t4g.micro` instead of `t4g.small` drops the EC2 subtotal to **~$11-12/mo**, but 1 GB RAM is tight.)

> Note: the AWS free trial that gives 750 hrs/month of `t4g.small` and 750 hrs/month of public IPv4 expires **Dec 31 2026** — effectively now — so budget at the on-demand rates above.

### LLM cost (separate line item)

Assume a **Claude** model and the agent does a handful of tool-calling turns per conversation. Rough per-conversation token use for a tool-calling agent over process-mining data: **~50k cumulative input tokens + ~5k output tokens** (input accumulates because each turn re-sends the growing transcript + tool results).

| Model | Input $/M | Output $/M | Est. per conversation | 30 conversations/mo |
|---|---|---|---|---|
| **Claude Sonnet 4.5** | $3.00 | $15.00 | 50k×$3/M + 5k×$15/M ≈ **$0.225** | **~$6.75/mo** |
| **Claude Haiku 4.5** | $1.00 | $5.00 | 50k×$1/M + 5k×$5/M ≈ **$0.075** | **~$2.25/mo** |

Prompt caching (cache-read $0.30/M on Sonnet, $0.10/M on Haiku) on the repeated system prompt + transcript can cut the input portion substantially (roughly halve the LLM bill for multi-turn conversations). Batch API (50% off) does not apply to interactive chat.

### Rough all-in totals

| Scenario | Infra | LLM | **Total** |
|---|---|---|---|
| **Lightsail $12 VPS + Sonnet 4.5** | ~$12 | ~$7 | **~$19/mo** |
| **Lightsail $12 VPS + Haiku 4.5** | ~$12 | ~$2 | **~$14/mo** |
| EC2 `t4g.small` + S3/CloudFront + Sonnet 4.5 | ~$17-18 | ~$7 | **~$24-25/mo** |
| EC2 `t4g.micro` + Haiku 4.5 (tightest) | ~$11-12 | ~$2 | **~$13-14/mo** |

**Bottom line:** the cheapest *reasonable* home for the pm4py MCP is a **single always-on small box** (Lightsail $12 VPS recommended for flat all-in pricing, or EC2 `t4g.small`/`t4g.micro`) with the LangGraph agent and both MCPs co-located so the stdio MCP runs natively and its 1-hour cache stays warm. Secrets via free SSM Parameter Store. Expect **~$12-18/mo infra + ~$2-7/mo LLM = roughly $15-25/mo all-in** for a few dozen demo conversations.

---

## Sources (pricing)

- AWS Lightsail pricing (container services ladder + Linux VPS bundle ladder): https://aws.amazon.com/lightsail/pricing/
- AWS App Runner pricing ($0.064/vCPU-hr active, $0.007/GB-hr provisioned+active; manual pause; default 1 provisioned instance): https://aws.amazon.com/apprunner/pricing/
- AWS Fargate pricing (ARM ~$0.03238/vCPU-hr, $0.00356/GB-hr; x86 ~$0.04048/vCPU-hr, $0.004445/GB-hr): https://aws.amazon.com/fargate/pricing/
- Amazon ECS pricing: https://aws.amazon.com/ecs/pricing/
- EC2 on-demand pricing (`t4g.micro` ~$0.0084/hr ≈ $6.13/mo; `t4g.small` ~$0.0168/hr ≈ $12.26/mo): https://aws.amazon.com/ec2/pricing/on-demand/ and https://aws.amazon.com/ec2/instance-types/t4/
- AWS public IPv4 address charge ($0.005/IP/hr ≈ $3.65/mo, in-use included, since Feb 1 2024): https://aws.amazon.com/blogs/aws/new-aws-public-ipv4-address-charge-public-ip-insights/ and https://aws.amazon.com/vpc/pricing/
- AWS Systems Manager (Parameter Store) pricing (Standard = no additional charge; Advanced $0.05/param/mo; $0.05/10k higher-throughput API calls): https://aws.amazon.com/systems-manager/pricing/
- AWS Secrets Manager pricing ($0.40/secret/mo + $0.05/10k API calls): https://aws.amazon.com/secrets-manager/pricing/
- Anthropic Claude model pricing (Sonnet 4.5 $3/$15 per M; Haiku 4.5 $1/$5 per M; cache-read $0.30 / $0.10 per M; batch 50% off): https://docs.claude.com/en/docs/about-claude/pricing

> Note on verification: the AWS figures above were read from AWS's own pricing/blog pages. For `t4g.small`/`t4g.micro` the exact on-demand rate was confirmed via aggregators (economize.cloud, holori) consistent with the standard `t4g.small` = 2× `t4g.micro` relationship; confirm on the official EC2 price list before committing a budget. All prices are `us-east-1` and will differ in other regions.
