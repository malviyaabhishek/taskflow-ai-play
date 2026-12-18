import { useEffect, useReducer, useState } from 'react';
import { useAuth } from 'react-oidc-context';
import { taskEventReducer, type Task } from './store/taskEventReducer';
import ReactMarkdown from 'react-markdown';

const API_BASE = 'http://localhost:8080/api';

const COLUMNS: { key: Task['status']; label: string }[] = [
  { key: 'TODO', label: 'To Do' },
  { key: 'IN_PROGRESS', label: 'In Progress' },
  { key: 'DONE', label: 'Completed' },
];

export default function App() {
  const auth = useAuth();
  const [state, dispatch] = useReducer(taskEventReducer, { tasks: {}, eventLog: [] });
  const [title, setTitle] = useState('');
  const [isConnected, setIsConnected] = useState(false);
  const [persona, setPersona] = useState<'coach' | 'roast' | 'pirate' | 'sports'>('coach');
  const [aiOutput, setAiOutput] = useState<string>('');
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);

  const runAiAnalysis = async () => {
    if (!auth.user?.access_token || isAnalyzing) return;
    setIsAnalyzing(true);
    setAiOutput('');

    try {
      const response = await fetch(`${API_BASE}/ai/analyze/stream?persona=${persona}`, {
        headers: {
          Authorization: `Bearer ${auth.user.access_token}`,
          Accept: 'text/event-stream',
        },
      });

      if (!response.body) return;
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        // Keep the last potentially incomplete line in the buffer for the next chunk
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          if (line.startsWith('data:')) {
            // Strip only 'data:' (and the single optional SSE spec space after ':')
            const token = line.startsWith('data: ') ? line.slice(6) : line.slice(5);
            // Empty 'data:' lines represent newlines in SSE
            setAiOutput((prev) => prev + (token === '' ? '\n' : token));
          }
        }
      }
    } catch (err) {
      setAiOutput('⚠️ Could not reach Ollama AI service. Make sure Ollama is running locally.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Theme state persisted in localStorage
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    return (localStorage.getItem('taskflow-theme') as 'light' | 'dark') || 'dark';
  });

  // Add inside App() state declarations:
  const [inspectTask, setInspectTask] = useState<Task | null>(null);
  const [replayVersion, setReplayVersion] = useState<number>(1);
  const [replaySnapshot, setReplaySnapshot] = useState<Task | null>(null);
  const [taskEvents, setTaskEvents] = useState<any[]>([]);

// Open Time-Travel Modal for a task
  const openTimeTravel = async (task: Task) => {
    if (!auth.user?.access_token) return;
    setInspectTask(task);
    setReplayVersion(task.version);
    setReplaySnapshot(task);

    const res = await fetch(`${API_BASE}/tasks/${task.id}/events`, {
      headers: { Authorization: `Bearer ${auth.user.access_token}` },
    });
    setTaskEvents(await res.json());
  };

// Scrub slider to replay state up to a chosen version
  const handleScrubVersion = async (version: number) => {
    if (!inspectTask || !auth.user?.access_token) return;
    setReplayVersion(version);

    const res = await fetch(`${API_BASE}/tasks/${inspectTask.id}/replay?upToVersion=${version}`, {
      headers: { Authorization: `Bearer ${auth.user.access_token}` },
    });
    if (res.ok) {
      setReplaySnapshot(await res.json());
    }
  };

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('taskflow-theme', theme);
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));

  // 1. Load initial Read Model snapshot
  useEffect(() => {
    if (!auth.user?.access_token) return;

    fetch(`${API_BASE}/tasks`, {
      headers: { Authorization: `Bearer ${auth.user.access_token}` },
    })
        .then((res) => res.json())
        .then((tasks: Task[]) => dispatch({ type: 'HYDRATE_SNAPSHOT', tasks }));
  }, [auth.user?.access_token]);

  // 2. Subscribe to real-time Domain Events via SSE
  useEffect(() => {
    if (!auth.isAuthenticated) return;

    const sse = new EventSource(`${API_BASE}/stream/events`);
    sse.onopen = () => setIsConnected(true);
    sse.onerror = () => setIsConnected(false);

    sse.addEventListener('TaskCreatedEvent', (e) => {
      const payload = JSON.parse(e.data);
      dispatch({ type: 'TaskCreatedEvent', ...payload });
    });

    sse.addEventListener('TaskStatusChangedEvent', (e) => {
      const payload = JSON.parse(e.data);
      dispatch({ type: 'TaskStatusChangedEvent', ...payload });
    });

    return () => {
      setIsConnected(false);
      sse.close();
    };
  }, [auth.isAuthenticated]);

  // 3. Dispatch Commands to Backend
  const createTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !auth.user?.access_token) return;

    await fetch(`${API_BASE}/tasks`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${auth.user.access_token}`,
      },
      body: JSON.stringify({ title }),
    });
    setTitle('');
  };

  const moveTask = async (taskId: string, status: Task['status']) => {
    if (!auth.user?.access_token) return;
    await fetch(`${API_BASE}/tasks/${taskId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${auth.user.access_token}`,
      },
      body: JSON.stringify({ status }),
    });
  };

  if (auth.isLoading) {
    return (
        <div className="login-wrapper">
          <div className="login-card">Authenticating OIDC session...</div>
        </div>
    );
  }

  if (!auth.isAuthenticated) {
    return (
        <div className="login-wrapper">
          <div className="login-card">
            <h1 style={{ marginBottom: 8 }}>TaskFlow</h1>
            <p style={{ color: 'var(--text-secondary)', marginBottom: 24, fontSize: '0.9rem' }}>
              Event-Sourced Project Workspace secured with OAuth2 &amp; OIDC
            </p>
            <button className="btn btn-primary" style={{ width: '100%', padding: 12 }} onClick={() => auth.signinRedirect()}>
              Sign in with Keycloak
            </button>
          </div>
        </div>
    );
  }

  const taskList = Object.values(state.tasks);

  return (
      <div className="app-container">
        <header className="navbar">
          <div className="brand">
            <h1>TaskFlow</h1>
            <span className="live-pill">
            <span className="live-dot" />
              {isConnected ? 'SSE Stream Live' : 'Connecting...'}
          </span>
          </div>

          <div className="nav-actions">
            <span className="user-badge">@{auth.user?.profile.preferred_username}</span>
            <button className="btn" onClick={toggleTheme} title="Switch Theme">
              {theme === 'dark' ? '☀️ Light' : '🌙 Dark'}
            </button>
            <button className="btn" onClick={() => auth.signoutRedirect()}>
              Logout
            </button>
          </div>
        </header>

        <form className="create-bar" onSubmit={createTask}>
          <input
              className="input-field"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="What needs to be done? (Dispatches CreateTaskCommand)"
          />
          <button type="submit" className="btn btn-primary">
            + Add Task
          </button>
        </form>

        <main className="board-grid">
          {COLUMNS.map(({ key, label }) => {
            const items = taskList.filter((t) => t.status === key);
            return (
                <section key={key} className="column">
                  <div className="column-header">
                    <span className="column-title">{label}</span>
                    <span className="count-badge">{items.length}</span>
                  </div>

                  {items.map((task) => (
                      <article key={task.id} className="task-card">
                        <div className="task-title">{task.title}</div>
                        <div className="task-meta">
                          <span>👤 {task.assignee}</span>
                          <span className="version-tag">v{task.version}</span>
                        </div>
                        <div className="card-actions">
                          {key !== 'TODO' && (
                              <button className="btn btn-sm" onClick={() => moveTask(task.id, 'TODO')}>
                                ← To Do
                              </button>
                          )}
                          {key !== 'IN_PROGRESS' && (
                              <button className="btn btn-sm" onClick={() => moveTask(task.id, 'IN_PROGRESS')}>
                                In Progress
                              </button>
                          )}
                          {key !== 'DONE' && (
                              <button className="btn btn-sm" onClick={() => moveTask(task.id, 'DONE')}>
                                Done ✓
                              </button>
                          )}
                          <button className="btn btn-sm" onClick={() => openTimeTravel(task)}>
                            🕒 History
                          </button>
                        </div>
                      </article>
                  ))}
                </section>
            );
          })}
        </main>

        <section className="ai-panel">
          <div className="ai-controls">
            <div>
              <h3>✨ Ollama AI Retrospective ({persona.toUpperCase()})</h3>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
        Grounded in your last 25 PostgreSQL domain events via llama3.2
      </span>
            </div>

            <div style={{ display: 'flex', gap: 10 }}>
              <select
                  className="persona-select"
                  value={persona}
                  onChange={(e) => setPersona(e.target.value as any)}
                  disabled={isAnalyzing}
              >
                <option value="coach">🧠 Agile Coach</option>
                <option value="roast">🔥 Standup Roast</option>
                <option value="pirate">🏴‍☠️ Pirate Captain</option>
                <option value="sports">🎙️ ESPN Commentator</option>
              </select>

              <button className="btn btn-primary" onClick={runAiAnalysis} disabled={isAnalyzing}>
                {isAnalyzing ? 'Streaming...' : '▶ Analyze Events'}
              </button>
            </div>
          </div>

          <div className="ai-output-box">
            {aiOutput ? (
                <ReactMarkdown>{aiOutput}</ReactMarkdown>
            ) : (
                'Select a persona and click "Analyze Events" to stream live insights from llama3.2...'
            )}
          </div>
        </section>

        <section className="event-panel">
          <div className="event-panel-header">
            <h3>Domain Event Store Stream</h3>
            <span className="count-badge">{state.eventLog.length} events received</span>
          </div>
          <pre className="event-stream-box">
          {state.eventLog.length === 0
              ? '// Waiting for domain events from Spring Boot...'
              : JSON.stringify(state.eventLog, null, 2)}
        </pre>
        </section>
        {inspectTask && replaySnapshot && (
            <div style={{
              position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50
            }}>
              <div style={{
                background: 'var(--bg-surface)', border: '1px solid var(--border-color)',
                borderRadius: 14, padding: 24, maxWidth: 520, width: '90%', boxShadow: 'var(--shadow-md)'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
                  <h3>🕒 Time-Travel Debugger</h3>
                  <button className="btn btn-sm" onClick={() => setInspectTask(null)}>✕ Close</button>
                </div>

                <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: 8 }}>
                  Replaying up to <strong>Version {replayVersion}</strong> of {inspectTask.version}
                </label>
                <input
                    type="range"
                    min={1}
                    max={inspectTask.version}
                    value={replayVersion}
                    onChange={(e) => handleScrubVersion(Number(e.target.value))}
                    style={{ width: '100%', marginBottom: 16 }}
                />

                <div style={{
                  background: 'var(--bg-column)', padding: 14, borderRadius: 10,
                  border: '1px solid var(--border-color)', marginBottom: 16
                }}>
                  <div><strong>Title:</strong> {replaySnapshot.title}</div>
                  <div><strong>Status at v{replaySnapshot.version}:</strong> {replaySnapshot.status}</div>
                  <div><strong>Assignee:</strong> {replaySnapshot.assignee}</div>
                </div>

                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  <strong>Event Audit Log ({taskEvents.length} events):</strong>
                  <ul style={{ marginTop: 6, paddingLeft: 18 }}>
                    {taskEvents.map((ev) => (
                        <li key={ev.eventId}>
                          <code>v{ev.version}</code> — <strong>{ev.eventType}</strong> ({new Date(ev.occurredAt).toLocaleTimeString()})
                        </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
        )}
      </div>
  );
}
