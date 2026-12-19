# Deploy notes

Region **us-east-1**, AWS account on the Free plan (credits until 2027-03-18). Everything below was created on 2026-12-19.

## AWS resources (all of them)

| Resource | Id / name | Why | Cost |
|---|---|---|---|
| EC2 instance `t4g.small` (arm64, AL2023, 20 GB gp3) | `i-0dafee2505403a083`, tag `Name=observe-backend` | one Docker container running the FastAPI backend | ~$12/mo |
| Elastic IP | `eipalloc-0f61aa016e512f51f`, `100.61.205.86` | stable address so Vercel's env var never changes | ~$3.6/mo (public IPv4) |
| Security group | `sg-096bd00ea5325d6d1` (`observe-backend`) | 22 from the admin IP only, 8000 from anywhere (the API also needs the shared secret) | free |
| Key pair | `observe-ec2` (ed25519) | private key at `~/.ssh/observe-ec2.pem`, never in the repo | free |
| Default subnet | `subnet-0e44f70c35d588c94` (us-east-1a) | the account's default VPC had **no subnets**, so one was created with `create-default-subnet` | free |
| SSM parameter (SecureString) | `/observe/openrouter-api-key` | system of record for the OpenRouter key | free |

No load balancers, NAT gateways, domains or other paid services were created. The only IAM role is `observe-ec2-cloudwatch` (monitoring, below); it carries just `CloudWatchAgentServerPolicy`, so the instance still cannot read SSM; the key was pushed to `/opt/observe/backend.env` (mode 600) over SSH from the SSM value. The shared secret lives in
`~/.ssh/observe-shared-secret` locally, in `/opt/observe/backend.env` on the server, and in Vercel's env vars.

## Backend on the instance

- `/opt/observe/backend` (source, rsynced), `/opt/observe/datasets` (prepared datasets, mounted read-only), `/opt/observe/state` (sqlite: threads, results, checkpoints), `/opt/observe/backend.env`.
- A 2 GB swapfile is enabled as a safety net (the instance has 2 GB RAM; MotherDuck servers start lazily).
- Container `observe` runs with `--restart unless-stopped` on port 8000.
- The API is plain HTTP. The browser never talks to it: the Vercel route handler calls it server-side and adds `x-observe-secret`.
  The secret therefore crosses the internet unencrypted between Vercel and EC2. Fine for a private demo; put a TLS terminator
  (Caddy + a domain) in front before sharing widely.

The OCEL source files (the pm4py object-centric tools load them) live on the instance in `/opt/observe/ocel-src/data/...`,
mounted read-only at `/srv/ocel` with `OBSERVE_DATA_ROOT=/srv/ocel` in `backend.env`. Ship them once with
`rsync -az -R data/order_management.sqlite data/ocel2-p2p.sqlite data/raw/om2023/order-management.sqlite data/raw/container/logistics.sqlite data/raw/bpic19/bpic19_trim.json data/raw/bpic17/bpic17_trim.json ec2-user@100.61.205.86:/opt/observe/ocel-src/`.
Loading the largest one (bpic19) peaked at about 1 GB of the 2 GB RAM; the swapfile covers spikes.

Redeploy after a code change (add `-v /opt/observe/ocel-src:/srv/ocel:ro` to `docker run`; also `rsync datasets/` when a dataset changes):

```bash
rsync -az -e "ssh -i ~/.ssh/observe-ec2.pem" --exclude .venv --exclude state --exclude tests backend/ ec2-user@100.61.205.86:/opt/observe/backend/
ssh -i ~/.ssh/observe-ec2.pem ec2-user@100.61.205.86 'cd /opt/observe/backend && docker build -t observe-backend . && docker rm -f observe; docker run -d --name observe --restart unless-stopped -p 8000:8000 --env-file /opt/observe/backend.env -v /opt/observe/datasets:/app/datasets:ro -v /opt/observe/state:/app/state observe-backend'
```

## Monitoring and alerts (added 2026-12-19)

`deploy/monitoring/setup.sh` (idempotent; `ALERT_EMAIL=... deploy/monitoring/setup.sh`) creates the SNS topic `observe-alerts` (email), the IAM role/instance profile `observe-ec2-cloudwatch`, the CloudWatch agent on the instance (memory, swap, root disk, namespace `Observe/EC2`) and six alarms, all emailing on ALARM and OK:

| Alarm | Fires when |
|---|---|
| `observe-cpu-high` | CPU average > 80% for 15 min |
| `observe-cpu-credits-low` | `t4g` CPU credit balance < 30 |
| `observe-memory-high` | memory > 85% for 5 min |
| `observe-swap-high` | swap > 50% for 5 min |
| `observe-disk-high` | root disk > 80% |
| `observe-status-check` | instance status check failing for 2 min |

Memory, swap and disk alarms treat missing data as breaching, so a dead agent also alerts. The email subscription must be confirmed once via the link AWS sends. To remove: delete the six alarms, the SNS topic, and the role/instance profile.

## Vercel

Project `observe` (frontend/), env vars `OBSERVE_BACKEND_URL=http://100.61.205.86:8000` and `OBSERVE_SHARED_SECRET` (production).

## How to stop or remove everything

Pause (keeps data, stops most cost; the Elastic IP still bills while the instance is stopped):

```bash
aws ec2 stop-instances --region us-east-1 --instance-ids i-0dafee2505403a083
```

Delete:

```bash
aws ec2 terminate-instances --region us-east-1 --instance-ids i-0dafee2505403a083
aws ec2 release-address --region us-east-1 --allocation-id eipalloc-0f61aa016e512f51f
aws ec2 delete-security-group --region us-east-1 --group-id sg-096bd00ea5325d6d1      # after the instance is gone
aws ec2 delete-key-pair --region us-east-1 --key-name observe-ec2 && rm ~/.ssh/observe-ec2.pem
aws ec2 delete-subnet --region us-east-1 --subnet-id subnet-0e44f70c35d588c94
aws ssm delete-parameter --region us-east-1 --name /observe/openrouter-api-key
vercel remove observe --yes        # or delete the project in the Vercel dashboard
```

Also revoke or cap the OpenRouter key at openrouter.ai/keys when the demo is over.
