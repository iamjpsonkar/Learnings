# Issues found in the original notes

While writing the lessons, each author read the repository notes and code closely and, where a claim looked wrong, tried to reproduce it. This file is the running record. The notes have been corrected where the fix was confirmed; everything else is still open.

**How to read it.** **(ran)** = reproduced by executing code; **(docs)** = checked against official documentation; **(read)** = found by reading only, so verify before editing; **(calc)** = arithmetic redone by hand. These are reports from the authoring passes, not an independent audit.

## 1. Fixed in the repository (2026-11-30)

Each lesson that mentioned one of these now says it was corrected, and keeps the explanation of why it was wrong.

- **DS_ALGO/README.md:** merge sort now `<=` (stable); quicksort best case O(n log n); heap sort child indices (`2*i+1`, `2*i+2`) and `len(arr)`; memoized and tabulated Fibonacci sizing; LCS memo `is None`; `LISRecursion` / `LISDP`; `maxSubarray` loop start; `maxProfitNaive` typo and index; circular max subarray on all-negative input. Each was run before and after against brute force or `sorted()`.
- **Interview_PREP:** `functools.wraps` on the decorator; `rank` reserved word (`rnk`); a tie-handling note (use `DENSE_RANK()`); duplicate table row number; link labels that did not match their hosts.
- **SYSTEM_DESIGN:** e-commerce data model now 1NF (`OrderItem`) with `Decimal` money; load balancing described as horizontal scaling only; banking requirements now measurable; "10x skew" corrected to 3x in the layer-7 load balancer solution.
- **Optimization_Learnings:** locust `1%%`; `ttl_cache.py` now purges expired entries (it still has no maximum size, and the docs say so).
- **ML_Learnings/README.md:** min-max formula; `ylabel` / `sklearn` typos; adjusted R-squared wording; parabola; RBF squared norm; bolt Bayes numbers (0.00833 and 0.0125); Random Forest blocks now use `RandomForestClassifier`; Apriori example rewritten as M2→M1 with lift 1.75; Eclat 5 sets / 80%; cross-entropy minus sign; LDA `Y = X*W`. Notebooks: `ylabel`; CNN test set now uses `test_datagen` and `> 0.5` (README and notebook source; **notebook outputs were not regenerated**).
- **GEN_AI_Learnings/README.md:** GPT described as a Transformer; BERT relabelled encoder-only; DALL·E 2 = CLIP + diffusion decoder; unsourced carbon claim softened.
- **WebLearnings, Nodejs, PostgreSQL, Alembic:** typos and wrong selectors/units; `os.networkInterfaces()` and the single `number` type; `\q`, `-U postgres`, `CREATE TABLE (…)`, `\d`, `'Female'`; Alembic log prefix and `Context impl`.
- **CRUD_Learnings:** 404s no longer swallowed by `except Exception`; PUT replaces and PATCH merges; module-level `books`; `authorName` not unique; `Flask-SQLAlchemy`; the auth examples now return 401, read secrets from environment variables (marked dev fallback) and hash passwords. **Django:** `runserver`, `path('')`, `STATICFILES_DIRS`, `forms.clean()` `.get()`. **Sanic:** `async def`, `HTTPMethodView` import, `return text`, `asyncio.run`, and the duplicate handler name (Sanic raised "Duplicate route names"; confirmed and fixed). **FLASK_Learn:** macro marker and `|e` escaping.
- **DOCKER / NGINX:** obsolete compose `version` removed; the self-signed private key is no longer tracked and `*.key` is git-ignored (it remains in git history, a local-lab key).
- **Cloud-Learnings:** shell (`seq`, backoff, empty-variable comment, `pgrep -o`), umask (clears bits), systemd inline comment, scp wording, TTL cache instead of `lru_cache` for secrets, DEK-zeroing comments, Access Analyzer type, SLSA levels, error-budget arithmetic (2% in 1 h, 5% in 6 h, about 50 h), the PromQL budget query, the logging JSON handler and `starlette` import, Pod phases, Service annotations location, `subPath` caveat, comments after a line-continuation backslash, Dockerfile inline comments, DynamoDB 100-item transactions, AWS Free Tier wording, `dig` recursive-resolver comment, S3 flat buckets.

## 2. Still open (known, deliberately not changed)

- **WebLearnings** inline-box claims are only roughly right for non-replaced elements (the list includes `<img>`, a replaced element) (read).
- **NGINX/ssl-tls-app/default.conf** redirects to a hard-coded `:8443`; a comment says it must match the published port.
- **CRUD_Learnings:** `FlaskCRUD_BMS/app.py` `put` still merges; the authorization `/update` handlers still return 200 for a non-admin.
- **ML:** the CNN `.py` and `Datasets/convolutional_neural_network.ipynb` still compare `result[0][0] == 1`; `AgglomerativeClustering(affinity=…)` only has a version comment (`affinity` was renamed `metric`; the repo pins an old scikit-learn); the Alembic "Running upgrade None -> id" lines keep the old style.
- **ML NLP section** (README and `Natural_language_processing.ipynb`): says `CountVectorizer()` keeps only frequent words giving width 20,000, but the notebook's own output is `1000 1566` and only the Datasets notebook / `.py` use `max_features=1500`; "converting the tenses to present tense" is wrong (Porter stemming cuts suffixes and gives non-words such as `tasti`); the confusion-matrix comment's bottom-right cell should read `Correct-1` (ran/read).

## 3. New findings from the expansion pass (not yet fixed)

**System design examples**
- `54-log-aggregation-platform/SOLUTION.md` §2: 5 PB/day at 500 B per record is 10¹³ records/day (about 116 million/s), not "ten billion (~116,000/s)" (calc).
- `08-configuration-service/SOLUTION.md` §2: 500K clients × 100 KB = 50 GB, not 50 TB, and 10M × 100 KB = 1 TB, not 1 PB (calc).
- `37-digital-wallet/SOLUTION.md` §8 `transfer()` locks source then destination wallet; opposite transfers can deadlock although the prose says to lock by ID. Reproduced with threads; sorted-order locking fixes it (ran).
- `33-inventory-service/SOLUTION.md`: 50,000 reserves/s and 100M changes/day only agree if 50,000/s is a short peak; sustained it would be 2.16 TB/day (calc; a clarification, not necessarily an error).

**Azure (`Cloud-Learnings/06-azure`)**
- A comment after a trailing `\` breaks the command in `04-compute/virtual-machines.md`, `vmss.md`, `03-networking/application-gateway.md`, `07-containers/acr.md`, `08-serverless/event-grid.md`, `12-projects/static-website.md` (ran).
- Flags the CLI does not list (Azure CLI 2.87): `az account management-group create --parent-id`, `az vmss create --no-public-ip`, `az aks create --uptime-sla`, `az aks upgrade --node-image-upgrade-only`, `az keyvault create --enable-soft-delete` / `--soft-delete-retention-days`, and the blob soft-delete flags (docs).
- `11-iac/bicep.md` uses `utcNow()` in a variable, which fails with BCP065 (ran).
- `02-entra-id`: Global Administrator is a directory role, but it is assigned with `az role assignment create`; the PIM examples pass an Azure Contributor role GUID to the directory-role Graph endpoint (docs).
- `05-storage/README.md` writes `Standard_SSD_LRS`; the CLI value is `StandardSSD_LRS`; two storage notes disagree on redundancy figures (read).

**GCP (`Cloud-Learnings/07-gcp`)**
- Comment after a trailing `\`: `02-iam/service-accounts.md`, `03-networking/firewall-rules.md`, `04-compute/compute-engine.md`, `02-iam/workload-identity-federation.md` (ran).
- `compute-engine.md`: says a deleted VM leaves its disk by default but `--boot-disk-auto-delete` is on by default; says "Entra" for OS Login (docs).
- `01-account-setup/billing.md`: free tier is out of date (`f1-micro`, 10 GB of BigQuery queries; Google lists `e2-micro`, 1 TiB of queries) (docs).
- `06-databases/memorystore.md`: the invalidation pattern never matches (ran). `06-databases/README.md`: `google-cloud-sqlconnector` does not exist; the package is `cloud-sql-python-connector` (docs).
- `07-containers/artifact-registry.md`: `--immutable-tags` conflicts with pushing `latest`. `12-projects/cloud-run-api.md`: unescaped `$VAR` in `cloudbuild.yaml`. `09-security/vpc-service-controls.md`: the "dry-run" commands create an enforced perimeter and `--enable-restriction` does not exist. `10-observability/cloud-monitoring.md`: uptime-check flags are not in gcloud. `11-iac/terraform-gcp.md`: `plan | tee` hides failures. `09-security/secret-manager.md`: `lru_cache` never sees rotation (ran/docs).
- `09-security/cloud-kms.md` says 48 h to destroy a key version; Google's docs say 30 days by default and the local `gcloud` help says 24 h: **verify**.

**Cloud operations**
- Comment after a trailing `\`: `17-finops/storage-optimization.md`, `17-finops/reserved-savings.md`, `19-disaster-recovery/failover-patterns.md` (ran).
- `19-disaster-recovery/rpo-rto.md`: `calculate_availability` counts nines wrongly (0.99 gives 0, 0.999 gives 1, 0.99999 gives 4) (ran).
- `20-migration/assessment.md`: `plan_waves` schedules Retain apps (legacy-erp lands in Wave 4) (ran). `20-migration/data-migration.md`: Snowball device count over-counts (160 TB gives 3, not 2); the Snowmobile branch triggers above 500 TB despite its "100+ PB" label; the cutover comment says lag = 0 but the loop exits at 5 or less (ran).
- `21-multi-cloud/strategy.md`: the HYBRID branch of `recommend_cloud` is unreachable (ran). `identity.md`: `os` used without import; the GCP federation audience uses the project ID where Google requires the project number (ran/docs).
- `23-troubleshooting/performance.md`: "SnapStart (Java 21 only)" is wrong (AWS lists Java 11+, Python 3.12+, .NET 8+); its connection-pool example (15 + 5 per pod × 10 pods) uses all 200 connections (docs/calc).
- Softer: "only major cloud in mainland China" for Alibaba Cloud is overstated and unconfirmed (read).

**Tkinter_Learn_udemy**
- `22_frame_switching_Distance_conerter_app_using_OOP.py` and `23_tkinter_style.py`: Enter is bound only to `meter2feet`, so in feet-to-meters mode (the starting mode) Enter does nothing (ran). `23_tkinter_style.py`: `theme_use("xpnative")` raises `TclError` on macOS (ran). `20_object_oriented_tkinter.py`: the label's parent is the root, so the frame is empty (read; an oddity, not a crash).

## 4. New findings from the second expansion (not yet fixed)

Found while writing 12 more lessons (Docker labs, AWS deep dives, three system designs, performance). Same grades as above. Paths are repo-relative. Items marked **verify** were not confirmed by running or reading documentation, so check them before editing.

**Docker lab environment (`Cloud-Learnings/docker`)**
- Most lab folders are placeholders: `labs/sre-incident-response`, `finops-simulation`, `gcp-emulators`, `azure-azurite`, `serverless-events`, `linux-debugging`, `broken-labs`, `docker-networking`, `messaging`, `minio-object-storage`, `terraform-opentofu`, `cicd`, `ansible`, `kubernetes-local` and `real-world-projects` hold the same generic checklist, yet `LABS.md` lists specific tasks for them (read). Only `labs/observability`, `aws-localstack` and `databases` have real content.
- `40-local-cloud-lab-platform/LAB_INDEX.md` and `ROADMAP.md` claim 164 labs; only 30 directories contain a `lab.yaml` (ran `find`). `40-local-cloud-lab-platform/projects/README.md` lists six projects that do not exist (ran `ls`).
- **Security claim:** `PORTS.md` says all ports bind to 127.0.0.1 by default. No `ports:` entry in `docker-compose.yml` sets a host IP, and Docker's default is all interfaces (read, docs).
- `practice/broken-scenarios/broken-db/problem.md`: wrong endpoint (`/api/v1/items`), wrong credentials (`labuser`/`labdb`) and container names (`cloud-learnings-postgres`); the app returns a mock item rather than a 500; `/health` computes `db_ok or True`, so it never reports unhealthy; `DATABASE_URL` is correct, so the described bug is not present (read).
- `broken-queue/problem.md`: RabbitMQ login is `admin` / `adminpassword123`, the consumer reads `RABBITMQ_URL` (not host and port), and `./run.sh start messaging apps` uses only the first argument (read).
- `broken-pipeline/problem.md`: Gitea is on port 3002 with `gitadmin/gitpassword123`; 3000 is the dashboard (read).
- `broken-dns/problem.md`: `-e` placed after the image name is passed to the container as arguments, so the variable is never set (docs). `broken-container/problem.md`: with no restart policy `docker ps` shows `Exited (1)`, not `Restarting` (docs). `broken-kubernetes` and `broken-terraform` reference files that do not exist (ran `ls`).
- `configs/prometheus/rules/alerts.yml`: HighErrorRate says "> 10%" but is an absolute 5xx rate per second; ContainerRestarting uses `container_restart_count` while the cAdvisor scrape job is commented out (read).
- `labs/aws-localstack/expected-output.md` omits `lab-logs` and `lab-terraform-state`; `LABS.md` says the Lambda is Node.js but the lab uses Python 3.12; `apps/README.md` lists `serverless-simulator`, which `docker-compose.yml` does not run (read).
- `infrastructure/kubernetes/README.md` lists directories that do not exist and `kubectl apply -f` on a directory of subdirectories needs `-R`; `run.sh` passes a missing `kind-config.yaml`; the OpenTofu README names network `cloud-learnings-lab_cloud_net` but compose names it `cloud-learnings-cloud`; `labs/security/tasks.md` redirects `checkov` output on the host (read).
- Likely wiring gaps, **verify**: Terraform `localhost:4566` cannot reach LocalStack from inside the `iac` container; the `ansible` service has no Docker socket for `ansible_connection=docker`; `vault secrets enable -path=secret kv-v2` errors because dev mode already mounts `secret/`; a missing `secretKeyRef` Secret normally shows `CreateContainerConfigError`; `docker network connect --alias` on an already-connected container; `peer auth` wording and an Index Scan on three rows in the databases lab; `dig` in the `nginx:alpine` toolbox; published ports for services only on the `internal: true` `data_net`; Prometheus `start=now-1h`, the Tempo `/api/search` parameter, and `LAMBDA_EXECUTOR=local` on LocalStack 3.0.

**AWS (`Cloud-Learnings/05-aws`, `22-projects`)**
- `08-serverless/step-functions.md`: delivery-guarantee table is inverted (AWS: Standard is exactly-once; Express async at-least-once, sync at-most-once) (docs). `06-databases/aurora.md`: RDS supports up to 15 read replicas, five only for Oracle and SQL Server (ran CLI help). `08-serverless/api-gateway.md`: HTTP APIs also support IAM authorizers (ran CLI help). `06-databases/dynamodb.md`: on-demand prices look doubled ($0.625 and $0.125 per million; taken from AWS worked examples, the price table did not load) (docs).
- `02-iam/iam-overview.md`: 2,048 characters is the inline limit for users only (groups 5,120, roles 10,240); managed policies per role default to 20, not 10 (docs).
- `09-security/secrets-manager.md`: rotation sample uses `json` without importing it (read); Parameter Store keeps history (CLI help shows `get-parameter-history`; how many versions it keeps was not checked). `09-security/kms.md`: rebinding `plaintext_key` does not zero the bytes (ran).
- `12-cicd/codepipeline.md`: V2 is priced per action execution minute, not per action per month (docs). `10-observability/cloudwatch.md`: `put-metric-data` takes up to 1,000 metrics per call, not 20 (docs). `RunningTaskCount` is not an `AWS/ECS` metric; **verify** it is a Container Insights metric.
- `12-cicd/codedeploy.md` contradicts itself on ECS canary/linear and Lambda all-at-once; `codebuild.md` pushes `:latest` into the `IMMUTABLE` repo defined in `07-containers/ecr.md`, and `--cache-from` uses a tag that is never pushed (read).
- `13-iac/cloudformation.md`: description says RDS but there is none, an unused `DBPassword` parameter with a literal in the example, a VPC ID exported and used as a `SubnetId` (read).
- `22-projects/cicd-pipeline.md`: "blue/green" is a rolling deploy and the OIDC `sub` is `repo:org/repo:*` (any branch or PR). `containerized-api.md`: "1->10 tasks" but `min_capacity = 2`, and "$50-80/month" ignores two NAT gateways (about $126 by the repo's own prices). `dr-setup.md`: the "DNS failover complete" step only contains comments; the diagram shows one DR task but the script scales three services to five. `data-pipeline.md`: the handler always returns an empty `batchItemFailures` (read, calc).
- `14-projects/3-tier-architecture.md`: Fargate recomputes to $86.4, not about $80 (calc).
- **verify:** `04-compute/lambda.md` calls an SQS trigger "asynchronous" (it is an event source mapping); HCL one-line blocks with `;` in `13-iac/terraform-on-aws.md` and `22-projects/containerized-api.md`; RDS Proxy `IAMAuth: REQUIRED` with `--no-require-tls`; an Aurora `FreeStorageSpace` alarm; `describe-stack-set-operation` query field paths; `create-log-group --query 'arn'` returns nothing; `08-serverless/eventbridge.md` pattern block is not valid JSON as one document.

**System design examples**
- `48-warehouse-fulfillment/SOLUTION.md` §2: 5 × 1,157/s is 5,787/s, below "exceed 5,800"; 5 × 11.57/s is 57.9/s, below "above 60/s" (calc; minor).
- `07-service-discovery/SOLUTION.md`: a 30 s heartbeat implies about a 90 s TTL, which misses the 60 s staleness target by lease alone; a 60 s TTL needs a 20 s interval and 50,000 heartbeats/s, not 33,333 (calc; probes and hysteresis could close the gap).
- `17-collaborative-text-editor/SOLUTION.md`: submit logic uses `doc.compactionFloor`, which the data model does not list (read). The snapshot rule "every 1,000 ops or 5 minutes" never reaches the 5-minute clause at 2,000 ops/s (a clarification).
- Minor: `42-food-delivery-service/README.md` "Key trade-off" lists metrics, not a trade-off; `30-recommendation-service` candidate caps sum to 1,150 against "1,000 raw candidates".
