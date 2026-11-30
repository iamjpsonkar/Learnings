# Issues found in the original notes

While writing the lessons, each author read the repository notes and code closely and, where a claim looked wrong, tried to reproduce it. This file collects what they reported so the notes can be fixed. Each item is also flagged in the relevant lesson with a warning callout, and the original notes were **not** modified.

**How to read this list.** Items marked **(ran)** were reproduced by executing the code or checking it against official documentation. Items marked **(read)** were found by reading only and should be verified before editing. These are reports from the authoring pass, not an independent audit; confirm each one before changing the notes.

## Web and Python

**WebLearnings/README.md** (read; no browser was available): typos `2opx`, `row-gap;1px`, `rgba(…,0,1)`, `content=""`; the `a:visited` and `a:active` examples use the wrong selector; grid placement comments (`2 / 5`, `1 / 3`) do not match the code; claims about `rem`/`em` and inline boxes.

**Interview_PREP/InterviewLog.md**: the `repeat` decorator lacks `functools.wraps`, so the decorated function's name becomes `wrapper` (ran). The CTE using `AS rank` fails on MySQL 8.0 because `rank` is reserved (ran). The three "second highest marks" queries differ when there are ties (ran).

**FLASK_Learn**: the macro's `[X]` marker is inverted; `macro_todo_li.jinja2` is not autoescaped, so `<b>` renders raw (ran).

**CRUD_Learnings** (README and `BMS_Flask`) (ran): `get_or_404` inside `except Exception` returns 200 instead of 404; PUT merges instead of replacing; `books` is undefined unless the file is run directly; `pip install Flask SQLAlchemy` does not provide `flask_sqlalchemy`; `authorName` is `unique=True`.

**CRUD_Learnings auth examples** (ran): plaintext passwords and hard-coded secrets (a session cookie and an admin token could be forged), an unknown username causes a 500, and failures return 200.

**Django_learnings** (ran, Django 4.2): `manage.py startserver` does not exist (it is `runserver`); `path('/')` triggers urls.W002; `STATICFILES_DIR` should be `STATICFILES_DIRS`; `first_app/forms.py` `clean()` raises `KeyError` when the email field is invalid.

**Sanic_Learnings** (ran, Sanic 25.3): `code_async_def.py` never awaits its coroutine, so nothing runs; stacked route decorators fail at startup with "Duplicate route names"; `async delete_something` is missing `def`; `print text(...)` is Python 2 syntax; `from sanic import HttpMethodView` fails to import.

**Nodejs_Learnings/README.md** (ran, Node 18): `os.networkinterfaces()` should be `os.networkInterfaces()`; "integer"/"float" are both JavaScript's single `number` type.

## Databases

**PostgreSQL_Learnings/README.md** (ran, PostgreSQL 16): `\?` is listed as Quit but shows help (`\q` quits); `-U postgre` fails because that role does not exist; `\b` is not a valid command; `gender = "Female"` fails because double quotes denote identifiers; `CREATE TABLE … { }` with braces is a syntax error.

**Alembic_Learn/README.md** (ran, Alembic 1.16.5): log output is outdated (`[alembic.runtime.migration]`, not `[alembic.context]`).

**SYSTEM_DESIGN/README.md** (e-commerce solution): `product_ids: String` breaks first normal form while the text says "Already in Normalized form"; money is typed as Float. Also: it says load balancing is essential for vertical scaling (it is not), and the banking solution lists non-measurable non-functional requirements.

**Cloud-Learnings/18-databases/nosql.md**: says DynamoDB transactions cover 25 items; AWS documentation says 100 since 2022 (checked against the docs).

## Containers, Kubernetes, NGINX

**Cloud-Learnings/09-containers/dockerfile.md** (ran): inline `# …` comments after `COPY` lines make a test build fail with "cannot copy to non-directory".

**DOCKER/web_app_v2/docker-compose.yml**: `version: "1.0"` is obsolete; `docker compose config` warns (and `DOCKER/README.md` 16.8 says to remove it).

**NGINX/ssl-tls-app/default.conf**: the HTTP redirect hard-codes port 8443.

**Security note: `NGINX/ssl-tls-app/certs/nginx-selfsigned.key` is tracked in git.** It is a self-signed key for a local lab, so the exposure is low, but committing private keys is a habit worth avoiding; generate the pair locally (the NGINX README shows how) and ignore `*.key`. The build does not publish it (only `.md`/`.ipynb` notes and referenced images are copied).

**Cloud-Learnings/10-kubernetes** (checked against official docs or reproduced):
- `architecture.md`: Pod phase definitions are wrong. Pending also covers waiting to be scheduled, Failed means all containers terminated, and CrashLoopBackOff is a display status, not a phase.
- `services-ingress.md`: the LoadBalancer example puts `annotations:` under `spec`; `ServiceSpec` has no such field.
- `configmaps-secrets.md`: says ConfigMap volumes auto-update but also uses `subPath`, which never updates.
- `troubleshooting.md`: a comment after a line-continuation backslash breaks the command (reproduced in bash).

## Cloud, Linux, security, observability

**Cloud-Learnings/00-foundations/billing-basics.md**: the 12-month AWS Free Tier description is outdated (the current offer is credit-based; check aws.amazon.com/free).

**Cloud-Learnings/02-linux** (ran unless noted): `shell-scripting.md`: `seq 1 10 2` prints only `1`, not `1 3 5 7 9`; the "exponential" backoff is linear; the claim that an empty `$TMPDIR` makes `rm -rf $TMPDIR` dangerous is wrong. `users-groups-permissions.md`: umask is described as subtraction (`umask 033` gives file mode 644, not 633). `processes-services.md`: an inline comment in a systemd unit value becomes part of the value. `ssh-scp-rsync.md`: "scp is deprecated" is inaccurate (OpenSSH 9.0 only switched scp to SFTP by default). `filesystem.md`: `cat /proc/$(pgrep nginx)/cmdline` breaks when `pgrep` returns several PIDs.

**Cloud-Learnings/14-security** (ran): `secrets-management.md`: `@lru_cache(maxsize=None)` on `get_secret` means a rotated secret is never re-read. `encryption.md`: `plaintext_dek = b"\x00" * len(...)` only rebinds the name and does not zero memory.

**Reported but not confirmed by running (read):** `Cloud-Learnings/03-networking/troubleshooting.md` comments "query authoritative directly" before `dig @8.8.8.8` (a recursive resolver); `05-aws/05-storage/s3.md` says "Folders = Buckets" (a bucket is a flat container; folders are key prefixes); IAM Access Analyzer `--type ACCOUNT` is described as finding unused permissions; SLSA is described as having four levels where v1.0 may define three.

**Cloud-Learnings/16-sre** (ran): `error-budgets.md`: burn-rate comments are wrong (14.4x spends 2% of the budget in 1 hour, not 5%, and exhausts it in about 50 hours; 6x over 6 hours spends 5%, not 10%). `slos-slis.md`: the "budget remaining" PromQL returns 1000 at zero errors, not 1.0.

**Cloud-Learnings/15-observability/logging.md** (ran): the JSON handler leaks `LogRecord` internals; `fastapi.middleware.base` fails to import (it is `starlette.middleware.base`).

**SYSTEM_DESIGN/system-design-examples/06-layer-7-load-balancer/SOLUTION.md**: says "10x skew" but plans 300K req/s against a 100K average, which is 3x.

## Performance

**Optimization_Learnings/locust_tests/locust_022/locustfile.py** and `docs/03-locust/07-…md` (ran): `logging.error("Failure ratio exceeded 1%%")` has no format arguments, so it prints a literal `1%%` (the exit code is unaffected).

**Optimization_Learnings/optimization_examples/ttl_cache.py** (ran): expired entries are never evicted (1,000 keys stayed in `entries` after the TTL), which conflicts with the docs' "memory bounded" guidance.

## Data structures and interviews

**DS_ALGO/README.md** (ran): tabulated Fibonacci raises `IndexError` for every n (table too small); memoized Fibonacci raises `IndexError` for n >= 1000; the LCS memo uses `if not memo`, so cached zeros are recomputed (5.4M calls for two 12-letter strings with no common letters); `LISDP([1,2,3])` returns 2 and `LISRecursion([3,9,0,1,9])` returns 4 (should be 3); `maxSubarray` double-counts `ar[0]` (for `[2,-3,3]` it returns `[2]` instead of `[3]`); `maxProfitNaive` calls `maxProftNaive` (typo) and raises `NameError`; the circular max subarray returns 0 for `[-3,-1,-2]`. The README's stated example outputs (4, 5, 5) are correct. The heap sort has two bugs (children computed as `2**i` / `2**i + 1`; `len(ar)` instead of `len(arr)`), the merge sort is not stable as written (`<` instead of `<=`), and the quick sort's best case is listed as O(n) (it is O(n log n) for the standard algorithm).

**Interview_PREP/interview_room.md** (read; links not opened): several link labels do not match their hosts, and the Binary Search table numbers two rows "6".

## Machine learning and GenAI

**ML_Learnings/README.md**: normalisation formula uses `(x-mean)/(max-min)`, which is mean normalisation, not [0,1] scaling; `plt.ylable` typo (lines 218 and 229); adjusted R-squared text says SS_res increases when a variable is added (it decreases or stays the same); the Gaussian RBF kernel formula is missing the square on the norm and the mapped points are called a hyperbola (`y=(x-5)^2` is a parabola); the bolt example gives 0.0125 and 0.075 where the correct values are 0.00833 and 0.0125; the "Random Forest" block in the model-selection section trains a `DecisionTreeClassifier`; the Apriori example computes confidence as 7/40 for M1→M2 where its own formula gives 7/10, and writes lift as "1.75%"; the Eclat example says "6 sets" but lists 5 and claims A and B co-occur 100% of the time; LDA step 5 says `Y = X*Y` (should be `Y = X W`); `from sklean…` typo in the ANN encoding step; the simplified cross-entropy formula is missing the minus sign.

**CNN README and `Convolution_neural_network.ipynb`:** the test set is built with `train_datagen`, so validation images are augmented (the `.py` file is correct); `if result[0][0] == 1` on a sigmoid output compares a float to 1.

**Clustering README and `.py`:** `AgglomerativeClustering(affinity=...)` was removed from scikit-learn (the repo pins 1.1.2; the author checked 1.4.0).

**GEN_AI_Learnings/README.md:** says RNNs power GPT; lists BERT as a generative model; describes DALL-E 2 as using VAEs and GANs (the paper describes a diffusion decoder); the "carbon footprint of multiple cars" claim is unsourced (flagged as unconfirmed rather than wrong).
