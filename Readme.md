# TaskFlow — Cloud-Native Event-Sourced Workspace, API Gateway, Kafka, Spring AI & Full Observability

An enterprise-grade, cloud-native **Event-Sourced & CQRS** task management platform running on **Kubernetes (`kind` + Skaffold)** with **Spring Cloud Gateway**, **Spring Boot 4**, **Spring AI 2.0 (Local Ollama)**, **Apache Kafka (KRaft)**, **PostgreSQL 16 (PVC)**, **Redis 8**, **Keycloak 26 (OIDC / OAuth2 PKCE)**, **OpenTelemetry + Jaeger**, **ELK + Fluent Bit**, and a **5-Tab React + TypeScript** workspace.

---

## System Architecture & Live Topology

> **Interactive Topology Viewer:** Open the **🗺️ Live Architecture Flow** tab inside the web UI to inspect any service node or watch animated data packets propagate across **Gateway → Redis → PostgreSQL → Kafka → SSE → UI** in real time.

![TaskFlow System Architecture](docs/architecture-diagram.jpeg)

### End-to-End Request & Event Propagation
1. **Authentication (OIDC / OAuth2 PKCE):** The React client authenticates against **Keycloak 26** (`GET /realms/taskflow/protocol/openid-connect/auth`) using an auto-imported realm (`ConfigMap`) and exchanges the authorization code (`POST /token`) for a signed **JWT** (`sub`, `preferred_username`, `realm_access.roles`).
2. **Edge API Gateway (`taskflow-gateway`):** All `/api/**` traffic enters through **Spring Cloud Gateway** (`:8080`), which enforces **Redis Token-Bucket Rate Limiting** (`15 req/s` on REST APIs, `2 req/s` on AI endpoints), **Resilience4j Circuit Breakers** with graceful `503` JSON fallbacks, **Exponential Backoff Retries** on idempotent `GET` requests, global CORS, and W3C `traceparent` header injection.
3. **Two-Tier Concurrency & Event Store Persistence:**
   * `TaskCommandHandler` enriches SLF4J **MDC** (`taskId`, `actor`, `traceId`), acquires a **Layer 1 JVM-local striped `ReentrantLock`** followed by a **Layer 2 Redis Distributed Lock (`SET NX PX` + atomic Lua unlock)**, rehydrates `TaskAggregate`, enforces `OwnershipWorkflowStrategy`, and commits the immutable JSON event to **PostgreSQL 16** (`event_store` backed by a `PersistentVolumeClaim`).
4. **Apache Kafka Event Backbone & Multi-Pod Fan-Out:**
   * After PostgreSQL commits (`TransactionPhase.AFTER_COMMIT`), `KafkaEventBridge` publishes the event keyed by `taskId` to **`taskflow.domain-events`** on **Apache Kafka (KRaft)**.
   * **Competing Consumer Group (`task-projector-group`):** Exactly one backend pod projects the event into `task_projections` and evicts the `tasks_board` Redis JSON cache (`@CacheEvict`).
   * **Broadcast Consumer Group (`sse-pod-${HOSTNAME}`):** Every backend pod consumes the event and pushes real-time **Server-Sent Events (`text/event-stream`)** through the Gateway to all connected React clients.
5. **Spring AI 2.0 Co-Pilot & Multi-Pod JVM SRE Analyzer (`llama3.2`):**
   * **Persona Retrospective Stream (`GET /api/ai/analyze/stream`):** Grounded event-log RAG streaming Markdown insights (`Coach`, `Standup Roast`, `Pirate Captain`, `ESPN Commentator`).
   * **Autonomous `@Tool` Goal Agent (`POST /api/ai/goal`):** Executes `listCurrentTasks`, `createTask`, `moveTaskStatus`, and `moveMatchingTasks` with `ToolContext` JWT identity propagation.
   * **Human-in-the-Loop Sprint Planner (`POST /api/ai/plan`):** Uses `BeanOutputConverter` (`.entity(SprintPlan.class)`) to generate structured sprint plans with one-click React approval cards.
   * **Multi-Pod JVM & Kafka Inspector (`GET/POST /api/ops/...`):** Uses the Fabric8 Kubernetes Client + JVM MXBeans + Kafka `AdminClient` to render SVG radial gauges, thread stacks, consumer lag, and AI-powered bottleneck diagnostics.
6. **Three Pillars of Observability:**
   * **Distributed Tracing:** **OpenTelemetry** exports end-to-end spans from Gateway, Backend, Redis, Postgres, Kafka, and Spring AI to **Jaeger** (`http://localhost:16686`).
   * **Centralized Logging:** **Fluent Bit** tails JSON `stdout` logs (correlated with `traceId`, `actor`, and `taskId`) into **Elasticsearch 8** for querying in **Kibana** (`http://localhost:5601`).

---

## Key Features & Patterns Demonstrated

| Capability / Pattern | Implementation | Purpose |
| :--- | :--- | :--- |
| **API Gateway & Resilience** | `taskflow-gateway` (Spring Cloud Gateway, Redis RateLimiter, Resilience4j) | Edge routing, token-bucket throttling, circuit breaking, and retries. |
| **Event Sourcing & CQRS** | `EventStoreService`, `TaskProjector`, `StoredEventEntity`, `TaskProjectionEntity` | Separates immutable write log from queryable read model + Time-Travel Replay. |
| **Kafka Event Backbone** | `KafkaEventBridge` (`apache/kafka:3.9.0` KRaft) | Competing-consumer projections + cross-pod SSE fan-out across replicas. |
| **Two-Tier Distributed Locking** | `TaskCommandHandler` (`ReentrantLock` + `RedisDistributedLock`) | Local thread queuing + cluster-wide `SET NX PX` with atomic Lua release. |
| **Cache-Aside & Write-Eviction** | `RedisCacheConfig`, `@Cacheable`, `@CacheEvict` | Jackson 3 JSON caching for board queries (`5m`) and immutable replays (`24h`). |
| **Spring AI 2.0 Co-Pilot** | `AiAnalyticsService`, `TaskAgentTools`, `AiJvmDiagnosticsService` | Streaming RAG, `@Tool` calling, structured outputs, and AI JVM diagnostics. |
| **OTel Tracing & ELK Logging** | `spring-boot-starter-opentelemetry`, Jaeger, Fluent Bit, Elasticsearch, Kibana | Full waterfall traces + `traceId`-correlated JSON logs. |
| **5-Tab Multi-Theme React UI** | `BoardView`, `AiWorkspaceView`, `JvmDiagnosticsView`, `ArchitectureFlowView` | Interactive SVG packet topology, radial JVM gauges, and 6 themes (including **GitHub Copilot Dark**). |

---

## Repository & Kubernetes Structure

```text
├── Dockerfile                       # Multi-stage Java 21 JRE backend image
├── skaffold.yaml                    # Automated build, kind load, deploy & port-forwarding
├── taskflow-gateway/                # Spring Cloud Gateway (Rate Limiter, Circuit Breaker, Retry)
│   ├── Dockerfile
│   └── pom.xml
├── k8s/
│   ├── 00-storage.yaml              # Persistent Namespace & PVCs (postgres-pvc, es-pvc)
│   ├── 01-config.yaml               # Secrets & Keycloak Realm ConfigMap
│   ├── 02-data-stores.yaml          # PostgreSQL 16 (PVC) & Redis 8 Deployments/Services
│   ├── 03-keycloak.yaml             # Keycloak 26 OIDC Server
│   ├── 04-apps.yaml                 # Spring Boot Backend & Nginx React Frontend
│   ├── 05-logging.yaml              # Elasticsearch 8, Kibana 8 & Fluent Bit DaemonSet
│   ├── 06-rbac.yaml                 # ServiceAccount Role & RoleBinding for Pod Discovery
│   ├── 07-kafka.yaml                # Single-Node KRaft Apache Kafka Broker
│   ├── 08-tracing.yaml              # Jaeger All-in-One OTLP Collector & UI
│   └── 09-gateway.yaml              # Spring Cloud Gateway Deployment & Service
└── taskflow-ui/                     # React 18 + TypeScript + Vite Frontend
    ├── Dockerfile
    └── src/components/
        ├── BoardView.tsx            # Kanban Board & Time-Travel Debugger Modal
        ├── AiWorkspaceView.tsx      # Persona Stream, @Tool Goal Agent & Sprint Planner
        ├── JvmDiagnosticsView.tsx   # Radial JVM Gauges, Kafka Lag & AI SRE Analyzer
        └── ArchitectureFlowView.tsx # Interactive Planar SVG Topology & Packet Animator
```

---

## Getting Started (Kubernetes + Skaffold)

### Prerequisites
* **Docker Desktop** (**6–8 GB RAM** allocated) with a **`kind`** cluster running
* **`kubectl`** & **`skaffold`** (`brew install skaffold`)
* **Ollama** running on host with `OLLAMA_HOST=0.0.0.0` and `llama3.2` pulled (`ollama pull llama3.2`)

### 1. Provision Persistent Namespace & Volumes (One-Time Setup)
Apply `00-storage.yaml` separately so stopping `skaffold dev` never deletes your PostgreSQL or Elasticsearch disks:

```bash
kubectl apply -f k8s/00-storage.yaml
```

### 2. Build, Load & Run the Entire Stack
From the project root:

```bash
skaffold dev --cleanup=false
```

Skaffold builds `taskflow-backend`, `taskflow-gateway`, and `taskflow-frontend`, loads them into `kind`, deploys all Kubernetes manifests, and forwards all local ports:
* **TaskFlow Web UI:** `http://localhost:5173` (Login: `devuser` / `password`)
* **API Gateway:** `http://localhost:8080`
* **Keycloak Admin Console:** `http://localhost:8180` (`admin` / `admin`)
* **Jaeger Distributed Tracing UI:** `http://localhost:16686`
* **Kibana Log Explorer:** `http://localhost:5601` (Index pattern: `taskflow-logs*`)

### 3. Test Horizontal Scaling & Resilience
* **Multi-Pod Scaling:** Run `kubectl scale deployment backend -n taskflow --replicas=2`, then inspect both pods' radial gauges and Kafka consumer groups in **🩺 K8s Pods & JVM Inspector**.
* **Rate Limiting:** Rapidly click **▶ Analyze Events** 5+ times in 1 second to see Redis token-bucket throttling (`429 Too Many Requests`).
* **Circuit Breaker:** Scale backend to `0` replicas (`kubectl scale deployment backend -n taskflow --replicas=0`) and create a task to trigger the Gateway's `503 CIRCUIT_OPEN` fallback.

---

## API Reference (Routed via Spring Cloud Gateway `:8080`)

| Method | Endpoint | Rate Limit | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/tasks` | 15 req/s | Dispatches `CreateTaskCommand` through Gateway -> Lock -> Postgres -> Kafka. |
| `PATCH` | `/api/tasks/{taskId}/status` | 15 req/s | Dispatches `MoveTaskCommand` (`DONE` restricted to assignee/admin). |
| `GET` | `/api/tasks` | 15 req/s (+Retry) | Queries `task_projections` (cached in Redis `tasks_board`). |
| `GET` | `/api/tasks/{taskId}/events` | 15 req/s (+Retry) | Returns ordered event audit log for a task. |
| `GET` | `/api/tasks/{taskId}/replay?upToVersion=N` | 15 req/s (+Retry) | Rehydrates and caches task state at version `N` in Redis `task_replays`. |
| `GET` | `/api/tasks/metrics` | Authenticated | Returns thread-safe live event and task counters. |
| `POST` | `/api/tasks/metrics/reset` | `ROLE_ADMIN` | Acquires write lock and resets live telemetry metrics. |
| `POST` | `/api/tasks/projections/rebuild` | `ROLE_ADMIN` | Wipes `task_projections` and replays `event_store` to rebuild state. |
| `GET` | `/api/ai/analyze/stream?persona=...` | Authenticated | Streams live Markdown AI insights from Ollama (`llama3.2`) grounded in recent events. |
| `POST` | `/api/ai/goal` | Authenticated | Executes autonomous Spring AI @Tool agent against the board. |
| `POST` | `/api/ai/plan` | Authenticated | Generates a structured SprintPlan (BeanOutputConverter) for human approval. |
| `GET` | `/api/ops/pods/jvm` | Authenticated | Aggregates live JVM Heap, Thread & Stack telemetry across all Kubernetes backend pods. |
| `POST` | `/api/ops/pods/jvm/analyze` | Authenticated | Uses Spring AI (llama3.2) to diagnose JVM bottlenecks across all running pods. |
| `GET` | `/api/stream/events` | Public (SSE) | Streams live TaskEvent payloads to connected browsers. |
