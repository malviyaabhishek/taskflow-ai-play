# TaskFlow — Kubernetes Event-Sourced Task Management, Redis Distributed Locking, AI Co-Pilot & JVM Diagnostics

An enterprise-grade, cloud-native **Event-Sourced & CQRS** task management workspace running on **Kubernetes (`kind` + Skaffold)** with **Spring Boot 4**, **Spring AI 2.0 (Local Ollama)**, **PostgreSQL 16 (PVC)**, **Redis 8**, **Keycloak (OAuth2 / OIDC & JWT)**, **ELK Logging (Elasticsearch + Kibana + Fluent Bit)**, and a **4-Tab React + TypeScript** frontend.

---

## System Architecture

![TaskFlow System Architecture](docs/architecture-diagram.jpeg)

### End-to-End Communication & Data Payloads

![TaskFlow Communication & Payload Flow](docs/communication-flow.jpeg)

### End-to-End Flow
1. **Authentication (OIDC / OAuth2 PKCE):** The React client authenticates against **Keycloak** (`GET /realms/taskflow/protocol/openid-connect/auth`) using an auto-imported realm (`keycloak/taskflow-realm.json` / `ConfigMap`) and exchanges the code (`POST /token`) for a signed **JWT** with `sub`, `preferred_username`, and `realm_access.roles`.
2. **Two-Tier Concurrency & Command Dispatch:** Write requests (`POST /api/tasks`, `PATCH /api/tasks/{id}/status`) pass `Authorization: Bearer <JWT>`. `TaskCommandHandler` extracts caller identity/roles, sets SLF4J **MDC** fields (`taskId`, `actor`), acquires a **Layer 1 JVM-local striped `ReentrantLock`** followed by a **Layer 2 Redis Distributed Lock (`SET NX PX` + atomic Lua unlock)**, rehydrates `TaskAggregate`, enforces assignee/admin ownership rules via `OwnershipWorkflowStrategy`, and emits a versioned domain event.
3. **Transactional Write, Async Read Projection & Redis 8 Cache:**
   * `EventStoreService` appends the immutable JSON event to **PostgreSQL 16** (`event_store` backed by a `PersistentVolumeClaim`) inside an ACID `@Transactional` boundary.
   * Once committed (`TransactionPhase.AFTER_COMMIT`), `TaskProjector` asynchronously updates `task_projections` on a `ThreadPoolTaskExecutor` and evicts the `tasks_board` Redis cache (`@CacheEvict`).
   * Board queries (`tasks_board`, 5m TTL) and immutable historical replays (`task_replays`, 24h TTL) are cached as JSON in **Redis 8** (`@Cacheable`).
4. **Spring AI 2.0 Co-Pilot, Tool Agent & JVM Bottleneck Diagnostics:**
   * **Event-Log RAG Stream (`GET /api/ai/analyze/stream`):** Streams persona-based retrospectives (`Coach`, `Standup Roast`, `Pirate Captain`, `ESPN Commentator`) from **Local Ollama (`llama3.2`)** rendered as live Markdown.
   * **Autonomous Goal Agent (`POST /api/ai/goal`):** Uses Spring AI `@Tool` methods (`listCurrentTasks`, `createTask`, `moveTaskStatus`, `moveMatchingTasks`) with `ToolContext` JWT propagation so `llama3.2` plans and executes board mutations safely.
   * **Human-in-the-Loop Sprint Planner (`POST /api/ai/plan`):** Uses `BeanOutputConverter` (`.entity(SprintPlan.class)`) to generate structured sprint plans with interactive React approval cards.
   * **Multi-Pod Kubernetes JVM Inspector (`GET/POST /api/ops/pods/jvm(/analyze)`):** Discovers all `app=backend` pods via the Fabric8 Kubernetes Client, aggregates live Heap, Metaspace, GC, Thread State, and Stack Trace snapshots in parallel, and uses `llama3.2` to diagnose JVM bottlenecks.
5. **Centralized ELK Observability:** Spring Boot outputs structured JSON logs (`logstash-logback-encoder`) to `stdout`, tailed by a **Fluent Bit** `DaemonSet` and indexed into **Elasticsearch 8** for real-time querying in **Kibana** (`http://localhost:5601`).

---

## Key Features & Concepts Demonstrated

* **Kubernetes (`kind` + Skaffold) & Persistent Storage:** Full multi-container orchestration (`k8s/00-storage.yaml` through `06-rbac.yaml`) with isolated `PersistentVolumeClaim`s (`postgres-pvc`, `es-pvc`), JVM startup tuning (`-XX:TieredStopAtLevel=1`), `startupProbe`s, and automated local image loading via `skaffold dev`.
* **Event Sourcing & CQRS:** Separates the append-only `event_store` write log from the query-optimized `task_projections` read model, including point-in-time Time-Travel Replay (`?upToVersion=N`) and Admin Read-Model Rebuilds (`POST /api/tasks/projections/rebuild`).
* **Redis 8 Caching & Two-Tier Distributed Locking:** Combines local striped `ReentrantLock`s with cluster-wide Redis `SET NX PX` + Lua compare-and-delete unlock scripts, plus Jackson 3 JSON caching (`RedisSerializer.json()`).
* **Spring AI 2.0 & Local Ollama (`llama3.2`):** Streaming RAG retrospectives, autonomous `@Tool` calling agents, structured `SprintPlan` outputs, and AI-assisted Kubernetes JVM bottleneck analysis.
* **Centralized Logging (ELK + Fluent Bit):** Structured JSON logs enriched with `actor` and `taskId` MDC attributes streamed from Kubernetes pods to Elasticsearch and Kibana.
* **4-Tab React + TypeScript Workspace:** Organized into **Kanban Board**, **AI Co-Pilot & Planner**, **K8s Pods & JVM Inspector**, and **Live Event Stream**, complete with Dark/Light themes.

---

## Tech Stack

### Backend, Cache, AI & Observability
* **Java 21 & Spring Boot 4.x**
* **Spring AI 2.0 (`spring-ai-starter-model-ollama`):** Streaming `ChatClient`, `@Tool` calling, and structured outputs (`llama3.2`).
* **Spring Data Redis & Redis 8 (`redis:8-alpine`):** JSON caching and Lua-backed distributed locks.
* **Spring Data JPA & PostgreSQL 16 (`postgres:16-alpine`):** Acid `event_store` and `task_projections` persisted via Kubernetes PVCs.
* **Spring Security & Keycloak 26:** Stateless OAuth2 Resource Server + auto-imported PKCE realm.
* **Kubernetes (`kind`), Skaffold & Fabric8 K8s Client:** Multi-pod discovery, RBAC, and live JVM MXBean telemetry.
* **Elasticsearch 8.17, Kibana 8.17 & Fluent Bit 3.2:** Centralized JSON log aggregation.

### Frontend
* **React 18 + TypeScript (Vite) served via Nginx**
* **OIDC Auth:** `oidc-client-ts` & `react-oidc-context`
* **State & Rendering:** Event-sourced `useReducer` with SSE (`EventSource`), line-buffered `ReadableStream` AI streaming, `react-markdown`, and CSS Variable Dark/Light themes.

---

## Project Structure (`k8s/` & Core Modules)

```text
├── Dockerfile                       # Multi-stage Java 21 JRE backend image
├── skaffold.yaml                    # Automated build, kind image-load, deploy & port-forward
├── k8s/
│   ├── 00-storage.yaml              # PersistentVolumeClaims (postgres-pvc, es-pvc)
│   ├── 01-config.yaml               # Namespace, Secrets & Keycloak Realm ConfigMap
│   ├── 02-data-stores.yaml          # PostgreSQL 16 & Redis 8 Deployments/Services
│   ├── 03-keycloak.yaml             # Keycloak 26 OIDC Server
│   ├── 04-apps.yaml                 # Spring Boot Backend & Nginx React Frontend
│   ├── 05-logging.yaml              # Elasticsearch, Kibana & Fluent Bit DaemonSet
│   └── 06-rbac.yaml                 # ServiceAccount Role & RoleBinding for Pod Discovery
└── taskflow-ui/
    ├── Dockerfile                   # Multi-stage Node 20 -> Nginx 1.27 image
    └── src/components/
        ├── BoardView.tsx            # Kanban Board & Time-Travel Debugger Modal
        ├── AiWorkspaceView.tsx      # Persona Stream, @Tool Goal Agent & Sprint Planner
        └── JvmDiagnosticsView.tsx   # Multi-Pod Heap/Thread Inspector & AI SRE Analyzer
```

---

## Getting Started (Kubernetes + Skaffold)

### Prerequisites
* **Docker Desktop** (with at least **6–8 GB RAM** allocated) & **`kind`** cluster running
* **`kubectl`** & **`skaffold`** (`brew install skaffold`)
* **Ollama** running locally on host with `OLLAMA_HOST=0.0.0.0` and `llama3.2` pulled (`ollama pull llama3.2`)

### 1. Provision Persistent Storage (One-Time Setup)
Apply the PVCs separately so stopping `skaffold dev` never wipes your PostgreSQL or Elasticsearch data:

```bash
kubectl apply -f k8s/01-config.yaml
kubectl apply -f k8s/00-storage.yaml
```

### 2. Build, Load & Run Everything with Skaffold
From the project root:

```bash
skaffold dev
```

Skaffold automatically builds `taskflow-backend` and `taskflow-frontend`, loads them into `kind`, deploys all Kubernetes manifests, and forwards all local ports:
* **TaskFlow Web UI:** `http://localhost:5173` (Login: `devuser` / `password`)
* **Spring Boot API:** `http://localhost:8080`
* **Keycloak Admin Console:** `http://localhost:8180` (`admin` / `admin`)
* **Kibana Log Explorer:** `http://localhost:5601` (Create Data View: `taskflow-logs*`)

### 3. Test Horizontal Pod Scaling
Scale the backend to 2 replicas and inspect both pods side-by-side in the **🩺 K8s Pods & JVM Inspector** tab:

```bash
kubectl scale deployment backend -n taskflow --replicas=2
```

---

## Running the Concurrency Stress Test

Execute the 50-thread `ExecutorService` + `CountDownLatch` benchmark test:

```bash
./mvnw test -Dtest=TaskConcurrencyStressTest
```

---

## API Reference

| Method | Endpoint | Auth Required | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/tasks` | Authenticated | Dispatches `CreateTaskCommand` with JWT `actor`. |
| `PATCH` | `/api/tasks/{taskId}/status` | Authenticated | Acquires local + Redis locks and dispatches `MoveTaskCommand` (`DONE` restricted to assignee/admin). |
| `GET` | `/api/tasks` | Authenticated | Queries `task_projections` (cached in Redis `tasks_board`). |
| `GET` | `/api/tasks/{taskId}/events` | Authenticated | Returns the ordered event audit log for a task. |
| `GET` | `/api/tasks/{taskId}/replay?upToVersion=N` | Authenticated | Rehydrates and caches task state at version `N` in Redis `task_replays`. |
| `GET` | `/api/tasks/metrics` | Authenticated | Returns thread-safe live event and task counters. |
| `POST` | `/api/tasks/metrics/reset` | `ROLE_ADMIN` | Acquires write lock and resets live telemetry metrics. |
| `POST` | `/api/tasks/projections/rebuild` | `ROLE_ADMIN` | Wipes `task_projections` and replays `event_store` to rebuild state. |
| `GET` | `/api/ai/analyze/stream?persona=...` | Authenticated | Streams live Markdown AI insights from Ollama (`llama3.2`) grounded in recent events. |
| `POST` | `/api/ai/goal` | Authenticated | Executes autonomous Spring AI @Tool agent against the board. |
| `POST` | `/api/ai/plan` | Authenticated | Generates a structured SprintPlan (BeanOutputConverter) for human approval. |
| `GET` | `/api/ops/pods/jvm` | Authenticated | Aggregates live JVM Heap, Thread & Stack telemetry across all Kubernetes backend pods. |
| `POST` | `/api/ops/pods/jvm/analyze` | Authenticated | Uses Spring AI (llama3.2) to diagnose JVM bottlenecks across all running pods. |
| `GET` | `/api/stream/events` | Public (SSE) | Streams live TaskEvent payloads to connected browsers. |
