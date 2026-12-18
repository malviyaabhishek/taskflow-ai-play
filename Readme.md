# TaskFlow — Event-Sourced Task Management System

An enterprise-grade, full-stack **Event-Sourced & CQRS** task management workspace built with **Spring Boot 3**, **PostgreSQL**, **Keycloak (OAuth2 / OIDC & JWT)**, and a **React + TypeScript** frontend with real-time Server-Sent Events (SSE) and Dark/Light theme support.

---

## System Architecture

> **Diagram Placeholder:** Save your architecture diagram as `docs/architecture-diagram.jpeg` to display it below.

![TaskFlow System Architecture](docs/architecture-diagram.jpeg)

### End-to-End Flow
1. **Authentication (OIDC / OAuth2):** The React client authenticates users against **Keycloak** via Authorization Code + PKCE and receives a signed **JWT** access token.
2. **Command Dispatch:** Write operations (`POST /api/tasks`, `PATCH /api/tasks/{id}/status`) send `Bearer` JWTs to Spring Boot.
3. **Security & Concurrency:** Spring Security validates the JWT and extracts realm roles (`ROLE_ADMIN`, `ROLE_USER`). `TaskCommandHandler` acquires a per-task striped `ReentrantLock`, rehydrates the `TaskAggregate` from historical events, validates transitions via the **Strategy Pattern**, and emits a new versioned domain event.
4. **Transactional Persistence:** `EventStoreService` atomically appends the immutable JSON event to PostgreSQL (`event_store`) and updates the query snapshot (`task_projections`) inside a single `@Transactional` boundary.
5. **Real-Time Projection:** Spring's `ApplicationEventPublisher` broadcasts the committed event to `LiveMetricsRegistry` and `EventStreamController` (SSE), streaming live updates to all connected React clients where `useReducer` projects the new UI state.

---

## Tech Stack

### Backend
* **Java 21 & Spring Boot 3.x**
* **Spring Security (OAuth2 Resource Server):** Stateless JWT validation & role-based access control (`@PreAuthorize`).
* **Spring Data JPA & PostgreSQL 16:** Managed automatically via `spring-boot-docker-compose`.
* **Concurrency Primitives:**
  * `ConcurrentHashMap` + `ReentrantLock` (striped locking per `taskId`).
  * `ReentrantReadWriteLock` + `AtomicLong` + `volatile` (`LiveMetricsRegistry`).
  * JPA `@Version` + DB unique constraint `(taskId, version)` for optimistic concurrency control.

### Frontend
* **React 18 + TypeScript (Vite)**
* **OIDC Auth:** `oidc-client-ts` & `react-oidc-context`
* **Event-Sourced UI State:** Pure `useReducer` projection consuming real-time `EventSource` (SSE) streams with idempotency checks.
* **Theming:** CSS Custom Properties supporting persistent Dark and Light modes.

---

## Design Patterns Implemented

| Pattern | Implementation | Purpose |
| :--- | :--- | :--- |
| **Event Sourcing & CQRS** | `EventStoreService`, `StoredEventEntity`, `TaskProjectionEntity` | Separates append-only immutable write logs from fast queryable read models. |
| **Command Pattern** | `TaskCommand`, `CreateTaskCommand`, `MoveTaskCommand` | Encapsulates write intentions as immutable records. |
| **Strategy Pattern** | `TaskTransitionStrategy` (`OwnershipWorkflowStrategy`) | Decouples workflow status transition rules from command execution. |
| **Observer / Pub-Sub** | `ApplicationEventPublisher` & `@EventListener` | Decouples persistence from real-time SSE broadcasting and metrics tracking. |
| **Factory Method** | `TaskCreatedEvent.create(...)`, `TaskStatusChangedEvent.create(...)` | Centralizes event instantiation with UUIDs, timestamps, and version numbers. |

---

## Getting Started

### Prerequisites
* **Java 21+**
* **Docker Desktop** (running)
* **Node.js 20+**

### 1. Start Backend & Containers
From the Spring Boot project root, run:

```bash
./mvnw spring-boot:run
```
*(On Windows: `mvnw.cmd spring-boot:run`)*

Spring Boot Docker Compose will automatically start **PostgreSQL** and **Keycloak** (`http://localhost:8180`).

### 2. Configure Keycloak (First-Time Setup)
1. Open `http://localhost:8180` and sign in with `admin` / `admin`.
2. Create a new realm named **`taskflow`**.
3. Create a public client named **`taskflow-ui`** with:
   * **Valid redirect URIs:** `http://localhost:5173/*`
   * **Web origins:** `http://localhost:5173`
4. Create a realm role named **`admin`**, create a user (e.g., `devuser`), set a password, and assign the `admin` role.
5. Restart the Spring Boot application so it loads the `taskflow` OIDC discovery configuration.

### 3. Start the React Frontend
In a separate terminal, navigate to `taskflow-ui`:

```bash
cd taskflow-ui
npm install
npm run dev
```

Open **`http://localhost:5173`**, log in via Keycloak, and open a second browser tab to watch domain events synchronize across clients in real time.

---

## API Reference

| Method | Endpoint | Auth Required | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/tasks` | Authenticated | Dispatches `CreateTaskCommand` to create a new task. |
| `PATCH` | `/api/tasks/{taskId}/status` | Authenticated | Dispatches `MoveTaskCommand` to transition task status. |
| `GET` | `/api/tasks` | Authenticated | Queries the current `task_projections` read model. |
| `GET` | `/api/tasks/{taskId}/events` | Authenticated | Returns the full ordered event history for a task. |
| `GET` | `/api/tasks/metrics` | Authenticated | Returns thread-safe live event and task counters. |
| `POST` | `/api/tasks/metrics/reset` | `ROLE_ADMIN` | Exclusively locks and resets live telemetry metrics. |
| `GET` | `/api/stream/events` | Public (SSE) | Streams live `TaskEvent` payloads to connected UIs. |
