import { useEffect, useReducer, useState } from 'react';
import { useAuth } from 'react-oidc-context';
import { taskEventReducer, type Task } from './store/taskEventReducer';
import { BoardView } from './components/BoardView';
import { AiWorkspaceView } from './components/AiWorkspaceView';
import { JvmDiagnosticsView } from './components/JvmDiagnosticsView';
import { ArchitectureFlowView } from './components/ArchitectureFlowView';
import { McpStudioView } from './components/McpStudioView';

const API_BASE = 'http://localhost:8080/api';
type ActiveTab = 'board' | 'ai' | 'jvm' | 'events' | 'arch' | 'mcp';

export default function App() {
  const auth = useAuth();
  const [activeTab, setActiveTab] = useState<ActiveTab>('board');
  const [state, dispatch] = useReducer(taskEventReducer, { tasks: {}, eventLog: [] });
  const [isConnected, setIsConnected] = useState(false);

  type ThemeName = 'copilot' | 'dark' | 'light' | 'dracula' | 'nord' | 'solarized';

  const [theme, setTheme] = useState<ThemeName>(() => {
    return (localStorage.getItem('taskflow-theme') as ThemeName) || 'copilot';
  });
  // const [theme, setTheme] = useState<'light' | 'dark'>(() => {
  //   return (localStorage.getItem('taskflow-theme') as 'light' | 'dark') || 'dark';
  // });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('taskflow-theme', theme);
  }, [theme]);

  useEffect(() => {
    if (!auth.user?.access_token) return;
    fetch(`${API_BASE}/tasks`, {
      headers: { Authorization: `Bearer ${auth.user.access_token}` },
    })
        .then((res) => res.json())
        .then((tasks: Task[]) => dispatch({ type: 'HYDRATE_SNAPSHOT', tasks }));
  }, [auth.user?.access_token]);

  useEffect(() => {
    if (!auth.isAuthenticated) return;
    const sse = new EventSource(`${API_BASE}/stream/events`);
    sse.onopen = () => setIsConnected(true);
    sse.onerror = () => setIsConnected(false);

    sse.addEventListener('TaskCreatedEvent', (e) => {
      dispatch({ type: 'TaskCreatedEvent', ...JSON.parse(e.data) });
    });
    sse.addEventListener('TaskStatusChangedEvent', (e) => {
      dispatch({ type: 'TaskStatusChangedEvent', ...JSON.parse(e.data) });
    });

    return () => {
      setIsConnected(false);
      sse.close();
    };
  }, [auth.isAuthenticated]);

  if (auth.isLoading) {
    return <div className="login-wrapper"><div className="login-card">Authenticating OIDC session...</div></div>;
  }

  if (!auth.isAuthenticated || !auth.user?.access_token) {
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

  const token = auth.user.access_token;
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
            <span className="user-badge">@{auth.user.profile.preferred_username || 'devuser'}</span>
            <select
                className="persona-select"
                value={theme}
                onChange={(e) => setTheme(e.target.value as ThemeName)}
                aria-label="Select UI Theme"
            >
              <option value="copilot">🤖 GitHub Copilot Dark</option>
              <option value="dark">🌑 Midnight Slate</option>
              <option value="dracula">🧛 Dracula</option>
              <option value="nord">❄️ Nord Arctic</option>
              <option value="solarized">🌅 Solarized Light</option>
              <option value="light">☀️ Clean Light</option>
            </select>
            <button className="btn" onClick={() => auth.signoutRedirect()}>Logout</button>
          </div>
        </header>

        <nav className="tab-bar">
          <button className={`tab-btn ${activeTab === 'board' ? 'active' : ''}`} onClick={() => setActiveTab('board')}>
            📋 Kanban Board ({taskList.length})
          </button>
          <button className={`tab-btn ${activeTab === 'ai' ? 'active' : ''}`} onClick={() => setActiveTab('ai')}>
            🤖 AI Co-Pilot &amp; Planner
          </button>
          <button className={`tab-btn ${activeTab === 'jvm' ? 'active' : ''}`} onClick={() => setActiveTab('jvm')}>
            🩺 K8s Pods &amp; JVM Inspector
          </button>
          <button className={`tab-btn ${activeTab === 'events' ? 'active' : ''}`} onClick={() => setActiveTab('events')}>
            📡 Live Event Stream ({state.eventLog.length})
          </button>
          <button className={`tab-btn ${activeTab === 'arch' ? 'active' : ''}`} onClick={() => setActiveTab('arch')}>
            🗺️ Live Architecture Flow
          </button>
          <button className={`tab-btn ${activeTab === 'mcp' ? 'active' : ''}`} onClick={() => setActiveTab('mcp')}>
            🔌 MCP Studio
          </button>
        </nav>

        {activeTab === 'board' && <BoardView tasks={taskList} token={token} apiBase={API_BASE} />}
        {activeTab === 'ai' && <AiWorkspaceView token={token} apiBase={API_BASE} />}
        {activeTab === 'jvm' && <JvmDiagnosticsView token={token} apiBase={API_BASE} />}
        {activeTab === 'events' && (
            <section className="event-panel" style={{ marginTop: 0 }}>
              <div className="event-panel-header">
                <h3>📡 Real-Time Domain Event Store Stream</h3>
                <span className="count-badge">{state.eventLog.length} events received</span>
              </div>
              <pre className="event-stream-box" style={{ maxHeight: 520 }}>
            {state.eventLog.length === 0
                ? '// Waiting for domain events from Spring Boot...'
                : JSON.stringify(state.eventLog, null, 2)}
          </pre>
            </section>
        )}
        {activeTab === 'arch' && (
            <ArchitectureFlowView latestEvent={state.eventLog[0]} />
        )}
        {activeTab === 'mcp' && <McpStudioView token={token} />}
      </div>
  );
}
