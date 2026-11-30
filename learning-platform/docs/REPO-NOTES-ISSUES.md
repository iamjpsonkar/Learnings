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
