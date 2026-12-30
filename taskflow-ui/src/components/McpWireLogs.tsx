import React from 'react';
import { type RpcLog } from '../services/mcpClient';

export const McpWireLogs: React.FC<{ logs: RpcLog[]; onClear: () => void }> = ({ logs, onClear }) => (
    <div className="kafka-panel" style={{ maxHeight: 540, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>📡 JSON-RPC 2.0 Wire Frames ({logs.length})</strong>
            <button className="tab-btn" onClick={onClear}>Clear</button>
        </div>
        {logs.length === 0 ? (
            <div style={{ background: 'var(--bg-column)', padding: '12px 14px', borderRadius: 8, fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                No JSON-RPC frames captured yet. Click <strong>⚡ Connect & Discover</strong> to inspect the live MCP handshake.
            </div>
        ) : (
            logs.map(l => (
                <div
                    key={l.id}
                    style={{
                        background: 'var(--bg-column)',
                        padding: '10px 14px',
                        borderRadius: 8,
                        borderLeft: `3px solid ${l.isError ? '#ef4444' : '#38bdf8'}`,
                    }}
                >
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'monospace', fontSize: '0.78rem' }}>
                        <strong style={{ color: l.isError ? '#ef4444' : '#38bdf8' }}>
                            {l.direction} • {l.method}
                        </strong>
                        <span style={{ color: 'var(--text-secondary)' }}>
              {l.latencyMs !== undefined ? `${l.latencyMs}ms • ` : ''}{l.timestamp}
            </span>
                    </div>
                    <pre style={{ margin: '6px 0 0', fontSize: '0.78rem', overflowX: 'auto' }}>
            {JSON.stringify(l.payload, null, 2)}
          </pre>
                </div>
            ))
        )}
    </div>
);
