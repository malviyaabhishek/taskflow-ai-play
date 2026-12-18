# TaskFlow — Event-Sourced Task Management System

An enterprise-grade, full-stack **Event-Sourced & CQRS** task management workspace built with **Spring Boot**, **PostgreSQL**, **Keycloak (OAuth2 / OIDC & JWT)**, and a **React + TypeScript** frontend featuring real-time Server-Sent Events (SSE), Time-Travel Debugging, and persistent Dark/Light theming.

---

## System Architecture

> **Diagram Placeholder:** Save your architecture diagram as `docs/architecture-diagram.png` to render it below.

![TaskFlow System Architecture](docs/architecture-diagram.png)

### End-to-End Flow
1. **Authentication (OIDC / OAuth2):** The React client authenticates users against **Keycloak** via Authorization Code + PKCE and obtains a signed **JWT** access token.
2. **Command Dispatch:** Write requests (`POST /api/tasks`, `PATCH /api/tasks/{id}/status`) pass `Bearer` JWTs to Spring Boot.
3. **Security & Striped Concurrency:** Spring Security validates the JWT and maps realm roles (`ROLE_ADMIN`, `ROLE_USER`). `TaskCommandHandler` extracts the caller's `preferred_username` and roles, acquires a per-task striped `ReentrantLock`, rehydrates `TaskAggregate` from historical events, enforces ownership & workflow rules via `OwnershipWorkflowStrategy`, and emits a versioned domain event tagged with the `actor`.
4. **Transactional Write & Async Read Projection:**
   * `EventStoreService` atomically appends the immutable JSON event to PostgreSQL (`event_store`) within an ACID `@Transactional` boundary.
   * Once committed (`TransactionPhase.AFTER_COMMIT`), `TaskProjector` asynchronously updates the `task_projections` read table on a dedicated `ThreadPoolTaskExecutor`.
5. **Real-Time UI Projection & Time-Travel:** `EventStreamController` (SSE) streams live events to all connected React clients where `useReducer` projects the board state in real time. Users can scrub through any task's version history via the Time-Travel Debugger.

---

## Key Features & Concepts Demonstrated

* **Event Sourcing & CQRS:** Separates the append-only `event_store` write log from the query-optimized `task_projections` read model.
* **Time-Travel Debugging:** Point-in-time aggregate rehydration (`GET /api/tasks/{taskId}/replay?upToVersion=N`) paired with an interactive timeline slider in React.
* **Eventual Consistency & Disaster Recovery:** Asynchronous read-model updates (`@TransactionalEventListener` + `@Async`) and an Admin-only rebuild endpoint (`POST /api/tasks/projections/rebuild`) that wipes and reconstructs `task_projections` by replaying all historical events.
* **JWT Audit Trail & Fine-Grained Authorization:** Every event records the JWT `actor`, and `OwnershipWorkflowStrategy` restricts completing tasks (`DONE`) to the task's `assignee` or a `ROLE_ADMIN`.
* **Java Concurrency Primitives:**
  * `ConcurrentHashMap` + `ReentrantLock` (striped locking per `taskId`).
  * `ReentrantReadWriteLock` + `AtomicLong` + `volatile` (`LiveMetricsRegistry`).
  * Custom `ThreadPoolTaskExecutor` (`projectionExecutor`) for background read projections.
  * DB unique constraint `(taskId, version)` and JPA `@Version` optimistic locking.
* **50-Thread Concurrency Stress Test:** JUnit 5 test using `ExecutorService` and `CountDownLatch` verifying zero version collisions under simultaneous contention.

---

## Design Patterns Implemented

| Pattern | Implementation | Purpose |
| :--- | :--- | :--- |
| **Event Sourcing & CQRS** | `EventStoreService`, `TaskProjector`, `StoredEventEntity`, `TaskProjectionEntity` | Decouples immutable write history from async queryable read views. |
| **Command Pattern** | `TaskCommand`, `CreateTaskCommand`, `MoveTaskCommand` | Encapsulates write intentions alongside caller security context (`actor`, `actorRoles`). |
| **Strategy Pattern** | `TaskTransitionStrategy` (`OwnershipWorkflowStrategy`) | Encapsulates workflow transition validation and assignee/admin authorization rules. |
| **Observer / Pub-Sub** | `ApplicationEventPublisher`, `@EventListener`, `@TransactionalEventListener` | Decouples persistence from async projections, live SSE streaming, and metrics. |
| **Factory Method** | `TaskCreatedEvent.create(...)`, `TaskStatusChangedEvent.create(...)` | Centralizes event creation with UUIDs, timestamps, actor metadata, and versions. |

---

## Tech Stack

### Backend
* **Java 21 & Spring Boot**
* **Spring Security (OAuth2 Resource Server):** Stateless JWT validation & `@PreAuthorize` RBAC.
* **Spring Data JPA & PostgreSQL 16:** Managed automatically via `spring-boot-docker-compose`.

### Frontend
* **React 18 + TypeScript (Vite)**
* **OIDC Auth:** `oidc-client-ts` & `react-oidc-context`
* **Event-Sourced UI State:** Pure `useReducer` projection consuming `EventSource` (SSE) streams with event ID deduplication.
* **Theming:** CSS Custom Properties supporting persistent Dark and Light themes (`localStorage`).

---

## Getting Started

### Prerequisites
* **Java 21+**
* **Docker Desktop** (running)
* **Node.js 20+**

### 1. Start Backend & Containers
From the Spring Boot project root:

```bash
./mvnw spring-boot:run
```
*(On Windows: `mvnw.cmd spring-boot:run`)*

Spring Boot Docker Compose automatically starts **PostgreSQL** and **Keycloak** (`http://localhost:8180`).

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

Open **`http://localhost:5173`**, log in with Keycloak, toggle between Dark/Light themes, create/move tasks across multiple browser tabs, and click **🕒 History** on any card to scrub through its event history.

---

## Running the Concurrency Stress Test

Execute the 50-thread `ExecutorService` + `CountDownLatch` benchmark test (runs standalone using H2 in PostgreSQL compatibility mode):

```bash
./mvnw test -Dtest=TaskConcurrencyStressTest
```

---

## API Reference

| Method | Endpoint | Auth Required | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/tasks` | Authenticated | Dispatches `CreateTaskCommand` with JWT `actor`. |
| `PATCH` | `/api/tasks/{taskId}/status` | Authenticated | Dispatches `MoveTaskCommand` (enforces assignee/admin rule for `DONE`). |
| `GET` | `/api/tasks` | Authenticated | Queries the `task_projections` read model. |
| `GET` | `/api/tasks/{taskId}/events` | Authenticated | Returns the ordered event audit log for a task. |
| `GET` | `/api/tasks/{taskId}/replay?upToVersion=N` | Authenticated | Rehydrates and returns the task state at version `N`. |
| `GET` | `/api/tasks/metrics` | Authenticated | Returns thread-safe live event and task counters. |
| `POST` | `/api/tasks/metrics/reset` | `ROLE_ADMIN` | Acquires write lock and resets live telemetry metrics. |
| `POST` | `/api/tasks/projections/rebuild` | `ROLE_ADMIN` | Wipes `task_projections` and replays `event_store` to rebuild state. |
| `GET` | `/api/stream/events` | Public (SSE) | Streams live `TaskEvent` payloads to connected browsers. |
