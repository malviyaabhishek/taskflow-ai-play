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
    { id: 'ui', icon: '⚛️', title: 'React + TS UI', sub: 'Nginx Pod :5173', x: 70, y: 190, desc: 'Projects state via useReducer from SSE events, handles PKCE auth, and renders live Markdown streams.' },
    { id: 'keycloak', icon: '🔐', title: 'Keycloak 26', sub: 'OIDC Pod :8180', x: 70, y: 45, desc: 'Issues signed JWTs with preferred_username and realm_access.roles via auto-imported ConfigMap.' },
    { id: 'backend', icon: '🍃', title: 'Spring Boot 4', sub: 'K8s Replicas :8080', x: 360, y: 190, desc: 'Hosts CommandHandlers, Spring AI 2.0 ChatClient, JVM MXBean Inspector, and SSE broadcasters.' },
    { id: 'elk', icon: '📊', title: 'ELK + Fluent Bit', sub: 'Kibana UI :5601', x: 360, y: 45, desc: 'DaemonSet tails JSON stdout logs (with MDC taskId & actor) into Elasticsearch for Kibana search.' },
    { id: 'redis', icon: '⚡', title: 'Redis 8', sub: 'Cache & Lock :6379', x: 670, y: 45, desc: 'Provides SET NX PX + Lua distributed locks and JSON caching (@Cacheable tasks_board & replays).' },
    { id: 'postgres', icon: '🐘', title: 'PostgreSQL 16', sub: 'PVC Storage :5432', x: 670, y: 190, desc: 'Stores immutable event_store log and async task_projections read model on a PersistentVolumeClaim.' },
    { id: 'kafka', icon: '📨', title: 'Apache Kafka', sub: 'KRaft Broker :9092', x: 670, y: 335, desc: 'Streams domain events across pods for competing-consumer projections and multi-pod SSE fan-out.' },
    { id: 'ollama', icon: '🦙', title: 'Local Ollama', sub: 'Host GPU :11434', x: 360, y: 335, desc: 'Runs llama3.2 locally for streaming retrospectives, @Tool agents, sprint planning, and JVM diagnostics.' },
];

export const EDGES: ArchEdge[] = [
    { id: 'ui-kc', from: 'ui', to: 'keycloak', label: 'PKCE Auth' },
    { id: 'ui-be', from: 'ui', to: 'backend', label: 'REST / SSE' },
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
        { step: 1, activeNodes: ['ui', 'backend'], activeEdges: ['ui-be'], label: '1. Command Dispatch (Bearer JWT)', payload: 'POST /api/tasks | Header: Authorization: Bearer JWT | { title, assignee }' },
        { step: 2, activeNodes: ['backend', 'redis', 'elk'], activeEdges: ['be-rd', 'be-elk'], label: '2. Two-Tier Lock & MDC Log Export', payload: 'Local ReentrantLock + Redis SET lock:task:{id} NX PX | Fluent Bit -> ES' },
        { step: 3, activeNodes: ['backend', 'postgres'], activeEdges: ['be-pg'], label: '3. ACID Event Store Append', payload: 'INSERT INTO event_store (event_id, task_id, actor, payload, version)' },
        { step: 4, activeNodes: ['backend', 'kafka'], activeEdges: ['be-kf'], label: '4. Publish Event to Apache Kafka (AFTER_COMMIT)', payload: 'KafkaTemplate.send("taskflow.domain-events", key=taskId, EventEnvelope)' },
        { step: 5, activeNodes: ['backend', 'redis'], activeEdges: ['be-rd'], label: '5. Release Distributed Lock (Lua Script)', payload: 'Redis EVAL Lua Unlock (KEYS[1]=lock:task:{id}, ARGV[1]=token) -> 1' },
        { step: 6, activeNodes: ['kafka', 'backend', 'postgres', 'redis'], activeEdges: ['be-pg', 'be-rd'], reverseEdges: ['be-kf'], label: '6. Kafka Consumer Group: task-projector-group', payload: 'Consume taskflow.domain-events -> UPSERT task_projections & @CacheEvict Redis' },
        { step: 7, activeNodes: ['kafka', 'backend', 'ui'], activeEdges: [], reverseEdges: ['be-kf', 'ui-be'], label: '7. Kafka Broadcast Group: sse-pod-{host} -> UI', payload: 'Cross-pod SSE fan-out (text/event-stream) -> React useReducer updates board' },
    ],
    AI: [
        { step: 1, activeNodes: ['ui', 'backend'], activeEdges: ['ui-be'], label: '1. AI Co-Pilot Request', payload: 'POST /api/ai/goal or GET /api/ai/analyze/stream?persona=coach' },
        { step: 2, activeNodes: ['backend', 'postgres'], activeEdges: ['be-pg'], label: '2. Grounded Event-Log RAG Retrieval', payload: 'SELECT * FROM event_store ORDER BY occurred_at DESC LIMIT 25' },
        { step: 3, activeNodes: ['backend', 'ollama'], activeEdges: ['be-ol'], label: '3. Local LLM Inference (Spring AI 2.0)', payload: 'POST /api/chat { model: "llama3.2", stream: true }' },
        { step: 4, activeNodes: ['ollama', 'backend', 'ui'], activeEdges: [], reverseEdges: ['be-ol', 'ui-be'], label: '4. Streaming Tokens / @Tool Execution', payload: 'Flux<String> text/event-stream -> ReactMarkdown live render' },
    ],
};
