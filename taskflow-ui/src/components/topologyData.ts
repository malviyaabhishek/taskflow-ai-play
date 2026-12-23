export interface ArchNode {
    id: string;
    icon: string;
    title: string;
    sub: string;
    x: number;
    y: number;
    desc: string;
}

export interface ArchEdge {
    id: string;
    from: string;
    to: string;
    label: string;
}

export interface FlowStep {
    step: number;
    activeNodes: string[];
    activeEdges: string[];
    reverseEdges?: string[];
    label: string;
    payload: string;
}

export const NODES: ArchNode[] = [
    // Left Column (Edge & Identity)
    { id: 'keycloak', icon: '🔐', title: 'Keycloak 26', sub: 'OIDC Pod :8180', x: 30, y: 50, desc: 'Issues signed JWTs with preferred_username and realm_access.roles via auto-imported ConfigMap.' },
    { id: 'ui', icon: '⚛️', title: 'React + TS UI', sub: 'Nginx Pod :5173', x: 30, y: 220, desc: 'Projects state via useReducer from SSE events, handles PKCE auth, and renders live Markdown streams.' },

    // Central Spine (Gateway & Backend)
    { id: 'gateway', icon: '🛡️', title: 'API Gateway', sub: 'Spring Cloud :8080', x: 255, y: 220, desc: 'Enforces Redis token-bucket rate limits, Resilience4j circuit breakers, automatic retries, and CORS.' },
    { id: 'backend', icon: '🍃', title: 'Spring Boot 4', sub: 'K8s Replicas :8080', x: 525, y: 220, desc: 'Hosts CommandHandlers, Spring AI 2.0 ChatClient, JVM MXBean Inspector, and SSE broadcasters.' },

    // Top Row (Redis shared by Gateway & Backend, ELK top-right)
    { id: 'redis', icon: '⚡', title: 'Redis 8', sub: 'Cache & Lock :6379', x: 390, y: 50, desc: 'Backs Gateway rate-limiter buckets, SET NX PX + Lua distributed locks, and JSON query caching.' },
    { id: 'elk', icon: '📊', title: 'ELK + Fluent Bit', sub: 'Kibana UI :5601', x: 775, y: 50, desc: 'DaemonSet tails JSON stdout logs (correlated with OTel traceId & MDC actor) into Elasticsearch.' },

    // Right Column (PostgreSQL & Kafka)
    { id: 'postgres', icon: '🐘', title: 'PostgreSQL 16', sub: 'PVC Storage :5432', x: 775, y: 220, desc: 'Stores immutable event_store log and async task_projections read model on a PersistentVolumeClaim.' },
    { id: 'kafka', icon: '📨', title: 'Apache Kafka', sub: 'KRaft Broker :9092', x: 775, y: 380, desc: 'Streams domain events across pods for competing-consumer projections and multi-pod SSE fan-out.' },

    // Bottom Row (Jaeger below API Gateway, Ollama below Spring Boot)
    { id: 'jaeger', icon: '🔭', title: 'OTel + Jaeger', sub: 'Tracing UI :16686', x: 255, y: 380, desc: 'Collects W3C traceparent spans across Gateway, Backend, Redis, Postgres, Kafka, and Ollama.' },
    { id: 'ollama', icon: '🦙', title: 'Local Ollama', sub: 'Host GPU :11434', x: 525, y: 380, desc: 'Runs llama3.2 locally for streaming retrospectives, @Tool agents, sprint planning, and JVM diagnostics.' },
];

export const EDGES: ArchEdge[] = [
    { id: 'ui-kc', from: 'ui', to: 'keycloak', label: 'PKCE Auth' },
    { id: 'ui-gw', from: 'ui', to: 'gateway', label: 'REST / SSE' },
    { id: 'gw-rd', from: 'gateway', to: 'redis', label: 'Rate Limit' },
    { id: 'gw-jg', from: 'gateway', to: 'jaeger', label: 'OTLP Span' },
    { id: 'gw-be', from: 'gateway', to: 'backend', label: 'Route / CB' },
    { id: 'be-jg', from: 'backend', to: 'jaeger', label: 'OTLP Span' },
    { id: 'be-elk', from: 'backend', to: 'elk', label: 'JSON Logs' },
    { id: 'be-rd', from: 'backend', to: 'redis', label: 'Lock / Cache' },
    { id: 'be-pg', from: 'backend', to: 'postgres', label: 'Event / Query' },
    { id: 'be-kf', from: 'backend', to: 'kafka', label: 'Pub / Sub' },
    { id: 'be-ol', from: 'backend', to: 'ollama', label: 'AI Stream' },
];

export const FLOWS: Record<'WRITE' | 'AUTH' | 'AI', FlowStep[]> = {
    AUTH: [
        { step: 1, activeNodes: ['ui', 'keycloak'], activeEdges: ['ui-kc'], label: '1. OIDC Auth Code + PKCE Redirect', payload: 'GET /realms/taskflow/protocol/openid-connect/auth?code_challenge=S256' },
        { step: 2, activeNodes: ['keycloak', 'ui'], activeEdges: [], reverseEdges: ['ui-kc'], label: '2. Token Exchange & JWT Issue', payload: 'POST /token -> 200 OK { access_token: "eyJ...", roles: ["admin"] }' },
    ],
    WRITE: [
        { step: 1, activeNodes: ['ui', 'gateway', 'redis'], activeEdges: ['ui-gw', 'gw-rd'], label: '1. Edge Gateway & Redis Rate Limit Check', payload: 'POST /api/tasks -> Gateway checks Redis Token Bucket (15 req/s) & starts OTel trace' },
        { step: 2, activeNodes: ['gateway', 'backend', 'jaeger'], activeEdges: ['gw-be', 'gw-jg'], label: '2. Circuit Breaker Route & W3C Trace Propagation', payload: 'Gateway forwards Bearer JWT + traceparent header to Spring Boot Backend' },
        { step: 3, activeNodes: ['backend', 'redis', 'elk'], activeEdges: ['be-rd', 'be-elk'], label: '3. Two-Tier Lock & Correlated JSON Log', payload: 'Local ReentrantLock + Redis SET NX PX | Fluent Bit ships traceId + actor to ES' },
        { step: 4, activeNodes: ['backend', 'postgres'], activeEdges: ['be-pg'], label: '4. ACID Event Store Append', payload: 'INSERT INTO event_store (event_id, task_id, actor, payload, version)' },
        { step: 5, activeNodes: ['backend', 'kafka', 'redis', 'jaeger'], activeEdges: ['be-kf', 'be-rd', 'be-jg'], label: '5. Kafka Publish, Lua Unlock & OTel Export', payload: 'Kafka send(taskflow.domain-events) + EVAL Lua Unlock + Export spans to Jaeger' },
        { step: 6, activeNodes: ['kafka', 'backend', 'postgres', 'redis'], activeEdges: ['be-pg', 'be-rd'], reverseEdges: ['be-kf'], label: '6. Kafka Consumer: task-projector-group', payload: 'Consume Kafka event -> UPSERT task_projections & @CacheEvict tasks_board::all' },
        { step: 7, activeNodes: ['kafka', 'backend', 'gateway', 'ui'], activeEdges: [], reverseEdges: ['be-kf', 'gw-be', 'ui-gw'], label: '7. Cross-Pod SSE Fan-Out via Gateway to UI', payload: 'Group: sse-pod-{host} -> Gateway SSE proxy -> React useReducer updates board' },
    ],
    AI: [
        { step: 1, activeNodes: ['ui', 'gateway', 'redis'], activeEdges: ['ui-gw', 'gw-rd'], label: '1. AI Gateway Rate Limit (2 req/s)', payload: 'POST /api/ai/goal -> Strict Redis RateLimiter protects local Ollama GPU' },
        { step: 2, activeNodes: ['gateway', 'backend', 'postgres'], activeEdges: ['gw-be', 'be-pg'], label: '2. Grounded Event-Log RAG Retrieval', payload: 'SELECT * FROM event_store ORDER BY occurred_at DESC LIMIT 25' },
        { step: 3, activeNodes: ['backend', 'ollama', 'jaeger'], activeEdges: ['be-ol', 'be-jg'], label: '3. Local LLM Inference & Spring AI Tracing', payload: 'POST http://docker.internal { model: "llama3.2" } -> Jaeger' },
        { step: 4, activeNodes: ['ollama', 'backend', 'gateway', 'ui'], activeEdges: [], reverseEdges: ['be-ol', 'gw-be', 'ui-gw'], label: '4. Streaming Tokens / @Tool Execution', payload: 'Flux<String> text/event-stream -> ReactMarkdown live render' },
    ],
};
