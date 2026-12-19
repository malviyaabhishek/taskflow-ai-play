# TaskFlow — Event-Sourced Task Management, Redis Distributed Locking & Local AI Analytics

An enterprise-grade, full-stack **Event-Sourced & CQRS** task management workspace built with **Spring Boot 4**, **Spring AI 2.0 (Local Ollama)**, **PostgreSQL 16**, **Redis 8**, **Keycloak (OAuth2 / OIDC & JWT)**, and a **React + TypeScript** frontend featuring real-time Server-Sent Events (SSE), Time-Travel Debugging, streaming AI Retrospectives, and Dark/Light theming.

---

## System Architecture

![TaskFlow System Architecture](docs/architecture-diagram.jpeg)

### End-to-End Communication & Data Payloads

![TaskFlow Communication & Payload Flow](docs/communication-flow.jpeg)

### Flow Breakdown
1. **Authentication (OIDC / OAuth2 PKCE):** The React client redirects to **Keycloak** (`GET /realms/taskflow/protocol/openid-connect/auth`) and exchanges the authorization code (`POST /token`) for a signed **JWT** containing `sub`, `preferred_username`, and `realm_access.roles`.
2. **Two-Tier Concurrency & Command Dispatch:** Write requests (`POST /api/tasks`, `PATCH /api/tasks/{id}/status`) pass `Authorization: Bearer <JWT>`. `TaskCommandHandler` extracts the caller's username and roles, acquires a **Layer 1 JVM-local striped `ReentrantLock`** followed by a **Layer 2 Redis Distributed Lock (`SET NX PX` + atomic Lua unlock)**, rehydrates `TaskAggregate` from historical events, enforces assignee/admin ownership rules via `OwnershipWorkflowStrategy`, and emits a versioned domain event tagged with the `actor`.
3. **Transactional Write, Async Read Projection & Redis Cache:**
   * `EventStoreService` atomically appends the immutable JSON event to the external **PostgreSQL 16** container (`event_store`) inside an ACID `@Transactional` boundary and returns `200 OK { taskId }`.
   * Once committed (`TransactionPhase.AFTER_COMMIT`), `TaskProjector` asynchronously updates `task_projections` on a dedicated `ThreadPoolTaskExecutor` and evicts the `tasks_board` Redis cache (`@CacheEvict`).
   * `GET /api/tasks` (`tasks_board`) and immutable historical replays (`GET /api/tasks/{taskId}/replay?upToVersion=N`, `task_replays`) are cached as JSON in **Redis 8** (`@Cacheable`).
4. **Real-Time Projection & Local AI RAG Streaming:**
   * `EventStreamController` streams `text/event-stream` SSE events (`TaskCreatedEvent`, `TaskStatusChangedEvent`) to all connected React clients where `useReducer` projects the board state in real time.
   * `AiAnalyticsService` (**Spring AI 2.0 `ChatClient`**) queries the latest 25 events from `event_store` plus `LiveMetricsRegistry`, sends a grounded prompt to **Local Ollama (`llama3.2`)** (`POST /api/chat`), and streams Markdown tokens back to React via `Flux<String>`.

---

## Key Features & Concepts Demonstrated

* **Event Sourcing & CQRS:** Separates the append-only `event_store` write log from the query-optimized `task_projections` read model.
* **Redis 8 Caching & Distributed Locking:**
  * Jackson 3 JSON serialization (`RedisSerializer.json()`) caching board queries (`tasks_board`, 5m TTL) and immutable historical replays (`task_replays`, 24h TTL) with automatic `@CacheEvict` on projection updates.
  * Two-tier locking combining local striped `ReentrantLock`s with Redis `SET NX PX` + unique owner tokens and atomic Lua compare-and-delete unlock scripts (`RedisDistributedLock`).
* **Local AI Analytics & Event-Log RAG:** Grounded streaming analysis (`GET /api/ai/analyze/stream?persona=...`) powered by **Spring AI 2.0** and local **Ollama (`llama3.2`)** with switchable personas (`Coach`, `Standup Roast`, `Pirate Captain`, `ESPN Commentator`) rendered as live Markdown.
* **Time-Travel Debugging:** Point-in-time aggregate rehydration (`GET /api/tasks/{taskId}/replay?upToVersion=N`) backed by Redis cache and an interactive timeline slider in React.
* **Eventual Consistency & Disaster Recovery:** Asynchronous read-model updates (`@TransactionalEventListener` + `@Async`) and an Admin-only rebuild endpoint (`POST /api/tasks/projections/rebuild`) that wipes `task_projections`, evicts Redis cache, and reconstructs state from historical events.
* **JWT Audit Trail & Fine-Grained Authorization:** Every event records the JWT `actor`, and `OwnershipWorkflowStrategy` restricts completing tasks (`DONE`) to the task's `assignee` or a `ROLE_ADMIN`.
* **50-Thread Concurrency Stress Test:** JUnit 5 test using `ExecutorService` and `CountDownLatch` verifying zero version collisions under simultaneous contention across local and distributed locks.

---

## Design Patterns Implemented

| Pattern | Implementation | Purpose |
| :--- | :--- | :--- |
| **Event Sourcing & CQRS** | `EventStoreService`, `TaskProjector`, `StoredEventEntity`, `TaskProjectionEntity` | Decouples immutable write history from async queryable read views. |
| **Two-Tier & Distributed Locking** | `TaskCommandHandler` (`ReentrantLock` + `RedisDistributedLock`) | Serializes same-JVM threads locally before acquiring cluster-wide Redis locks with Lua release. |
| **Cache-Aside & Write-Invalidation** | `RedisCacheConfig`, `@Cacheable`, `@CacheEvict` | Caches read queries and immutable event replays in Redis as JSON; evicts on projection commit. |
| **Retrieval-Augmented Generation (RAG)** | `AiAnalyticsService` (`ChatClient`) | Grounds local `llama3.2` prompts with recent `event_store` rows and live telemetry. |
| **Command Pattern** | `TaskCommand`, `CreateTaskCommand`, `MoveTaskCommand` | Encapsulates write intentions alongside caller security context (`actor`, `actorRoles`). |
| **Strategy Pattern** | `TaskTransitionStrategy` (`OwnershipWorkflowStrategy`) | Encapsulates workflow transition validation and assignee/admin authorization rules. |
| **Observer / Pub-Sub** | `ApplicationEventPublisher`, `@EventListener`, `@TransactionalEventListener` | Decouples persistence from async projections, cache eviction, live SSE streaming, and metrics. |
| **Factory Method** | `TaskCreatedEvent.create(...)`, `TaskStatusChangedEvent.create(...)` | Centralizes event creation with UUIDs, timestamps, actor metadata, and versions. |

---

## Tech Stack

### Backend, Cache & AI
* **Java 21 & Spring Boot 4.x**
* **Spring AI 2.0 (`spring-ai-starter-model-ollama`):** Streaming `ChatClient` connected to local Ollama (`llama3.2`).
* **Spring Data Redis & Redis 8 (`redis:8-alpine`):** JSON caching (`@Cacheable` / `@CacheEvict`) and distributed locks (`StringRedisTemplate` + Lua scripts).
* **Spring Security (OAuth2 Resource Server):** Stateless JWT validation & `@PreAuthorize` RBAC.
* **Spring Data JPA & PostgreSQL 16:** Managed automatically via `spring-boot-docker-compose` (pinned to port `5432:5432`).

### Frontend
* **React 18 + TypeScript (Vite)**
* **OIDC Auth:** `oidc-client-ts` & `react-oidc-context`
* **Event-Sourced UI State:** Pure `useReducer` projection consuming `EventSource` (SSE) streams with event ID deduplication.
* **Streaming AI Markdown & Theming:** Line-buffered `fetch` `ReadableStream` parser + `react-markdown`, with persistent Dark/Light CSS variable themes.

---

## Getting Started

### Prerequisites
* **Java 21+**
* **Docker Desktop** (running)
* **Node.js 20+**
* **Ollama** installed locally with `llama3.2` pulled (`ollama pull llama3.2`)

### 1. Start Backend & Containers
From the Spring Boot project root:

```bash
./mvnw spring-boot:run
```
*(On Windows: `mvnw.cmd spring-boot:run`)*

Spring Boot Docker Compose automatically starts **PostgreSQL 16** (`localhost:5432`), **Keycloak** (`http://localhost:8180`), and **Redis 8** (`localhost:6379`).

### 2. Configure Keycloak (First-Time Setup)
1. Open `http://localhost:8180` and log in with `admin` / `admin`.
2. Create a realm named **`taskflow`**.
3. Create a public client named **`taskflow-ui`**:
   * **Valid redirect URIs:** `http://localhost:5173/*`
   * **Web origins:** `http://localhost:5173`
4. Create a realm role named **`admin`**, create a user (e.g., `devuser`), set a non-temporary password, and assign the `admin` role.
5. Restart Spring Boot so it fetches the `taskflow` OIDC discovery metadata.

### 3. Start the React Frontend
In a separate terminal:

```bash
cd taskflow-ui
npm install
npm run dev
```

Open **`http://localhost:5173`**, log in with Keycloak, toggle between Dark/Light themes, create/move tasks across multiple browser tabs, click **🕒 History** to scrub through cached task versions, and click **▶ Analyze Events** to stream live AI retrospectives from `llama3.2`.

---

## Running the Concurrency Stress Test

Execute the 50-thread `ExecutorService` + `CountDownLatch` benchmark test (runs standalone with H2 in PostgreSQL mode and mocked Redis/JWT beans):

```bash
./mvnw test -Dtest=TaskConcurrencyStressTest
```

---

## API Reference

| Method | Endpoint | Auth Required | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/tasks` | Authenticated | Dispatches `CreateTaskCommand` with JWT `actor`. |
| `PATCH` | `/api/tasks/{taskId}/status` | Authenticated | Acquires local + Redis locks and dispatches `MoveTaskCommand` (`DONE` restricted to assignee/admin). |
| `GET` | `/api/tasks` | Authenticated | Queries the `task_projections` read model (cached in Redis `tasks_board`). |
| `GET` | `/api/tasks/{taskId}/events` | Authenticated | Returns the ordered event audit log for a task. |
| `GET` | `/api/tasks/{taskId}/replay?upToVersion=N` | Authenticated | Rehydrates and caches task state at version `N` in Redis `task_replays`. |
| `GET` | `/api/tasks/metrics` | Authenticated | Returns thread-safe live event and task counters. |
| `POST` | `/api/tasks/metrics/reset` | `ROLE_ADMIN` | Acquires write lock and resets live telemetry metrics. |
| `POST` | `/api/tasks/projections/rebuild` | `ROLE_ADMIN` | Wipes `task_projections` and replays `event_store` to rebuild state. |
| `GET` | `/api/ai/analyze/stream?persona=...` | Authenticated | Streams live Markdown AI insights from Ollama (`llama3.2`) grounded in recent events. |
| `GET` | `/api/stream/events` | Public (SSE) | Streams live `TaskEvent` payloads to connected browsers. |
