export interface McpTool {
    name: string;
    description?: string;
    inputSchema?: {
        properties?: Record<string, { type?: string; description?: string }>;
        required?: string[];
    };
}

export interface RpcLog {
    id: number;
    direction: 'CLIENT -> SERVER' | 'SERVER -> CLIENT';
    method: string;
    latencyMs?: number;
    isError?: boolean;
    payload: unknown;
    timestamp: string;
}

export async function sendMcpRpc(
    endpoint: string,
    method: string,
    params: unknown,
    sessionId: string | null,
    token: string | undefined,
    onLog: (entry: RpcLog) => void
) {
    const body = { jsonrpc: '2.0', id: Date.now(), method, ...(params ? { params } : {}) };
    onLog({
        id: Date.now() + Math.random(),
        direction: 'CLIENT -> SERVER',
        method,
        payload: body,
        timestamp: new Date().toLocaleTimeString(),
    });

    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
    };
    if (sessionId) headers['Mcp-Session-Id'] = sessionId;
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const t0 = performance.now();
    const res = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify(body) });
    const latencyMs = Math.round(performance.now() - t0);
    const rawText = await res.text();

    if (!res.ok) {
        throw new Error(`HTTP ${res.status}: ${rawText.slice(0, 120) || res.statusText}`);
    }

    const nextSessionId = res.headers.get('Mcp-Session-Id') || sessionId;
    const jsonLine = rawText.split('\n').find(l => l.startsWith('data:'))?.replace(/^data:\s*/, '') || rawText;

    let parsed: any;
    try {
        parsed = jsonLine ? JSON.parse(jsonLine) : { error: { message: 'Empty response from server' } };
    } catch {
        parsed = { error: { message: 'Non-JSON response', raw: rawText.slice(0, 200) } };
    }

    const isError = Boolean(parsed?.error || parsed?.result?.isError);

    onLog({
        id: Date.now() + Math.random(),
        direction: 'SERVER -> CLIENT',
        method,
        latencyMs,
        isError,
        payload: parsed,
        timestamp: new Date().toLocaleTimeString(),
    });

    return { parsed, sessionId: nextSessionId };
}
