import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import type { Agent, AppState, CatalogEntry, ChatMessage } from "./types";

const ROLE_LABEL: Record<string, string> = {
  demo: "Demo",
  planner: "Planners",
  automator: "Automators",
  coder: "Coders",
  manual: "Manual inboxes",
};

export function App() {
  const [state, setState] = useState<AppState | null>(null);
  const [selectedId, setSelectedId] = useState("demo-planner");
  const [draft, setDraft] = useState("");
  const [manualReply, setManualReply] = useState("");
  const [handoffTo, setHandoffTo] = useState("demo-coder");
  const [handoffTask, setHandoffTask] = useState("");
  const [goalDraft, setGoalDraft] = useState("");
  const [noteDraft, setNoteDraft] = useState("");
  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<"all" | "agent">("all");
  const threadRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const source = new EventSource("/api/events");
    source.onmessage = (event) => {
      const next = JSON.parse(event.data) as AppState;
      setState(next);
      setGoalDraft((current) => current || next.workspace.goal);
    };
    fetch("/api/catalog")
      .then((response) => response.json())
      .then((entries: CatalogEntry[]) => setCatalog(entries))
      .catch(() => undefined);
    return () => source.close();
  }, []);

  const selected = state?.agents.find((agent) => agent.id === selectedId) ?? state?.agents[0];
  const groups = useMemo(() => groupAgents(state?.agents ?? []), [state]);
  useEffect(() => {
    const thread = threadRef.current;
    if (thread) thread.scrollTop = thread.scrollHeight;
  }, [state?.messages.length, state?.approvals.length, selectedId, filter]);

  const visibleMessages = useMemo(() => {
    if (!state) return [];
    if (filter === "all" || !selected) return state.messages;
    return state.messages.filter(
      (message) => message.fromId === selected.id || message.toId === selected.id,
    );
  }, [state, filter, selected]);

  async function post(path: string, body: unknown) {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || "Request failed");
      setState(json as AppState);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed");
    } finally {
      setBusy(false);
    }
  }

  async function onSend(event: FormEvent) {
    event.preventDefault();
    if (!selected || !draft.trim()) return;
    const text = draft;
    setDraft("");
    await post("/api/message", { agentId: selected.id, text });
  }

  if (!state || !selected) {
    return <div className="boot">Starting somesort…</div>;
  }

  const usage = state.usage.find((item) => item.agentId === selected.id);

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="mark" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <div>
            <strong>somesort</strong>
            <span>agents, one window</span>
          </div>
        </div>
        <div className="demo-banner">Demo agents are local. They are not signed-in products.</div>
        {groups.map((group) => (
          <section key={group.role} className="group">
            <h2>{ROLE_LABEL[group.role] || group.role}</h2>
            {group.agents.map((agent) => (
              <button
                key={agent.id}
                className={agent.id === selected.id ? "agent-row active" : "agent-row"}
                onClick={() => {
                  setSelectedId(agent.id);
                  if (agent.provider === "manual") setFilter("agent");
                }}
              >
                <span className="avatar">{agent.name.slice(0, 1)}</span>
                <span className="agent-copy">
                  <span className="agent-name">{agent.name}</span>
                  <span className="agent-meta">{agent.badge}</span>
                </span>
              </button>
            ))}
          </section>
        ))}
        <button className="add" onClick={() => setShowAdd((value) => !value)}>
          Add agent
        </button>
        {showAdd && (
          <div className="add-panel">
            <button onClick={() => post("/api/chatgpt/signin", {})}>Continue with ChatGPT</button>
            {catalog.map((entry) => (
              <button key={entry.id} onClick={() => post("/api/agents/acp", { catalogId: entry.id })}>
                Add {entry.name}
              </button>
            ))}
            <p>Claude chat and Grok Bot stay in the manual inboxes. somesort does not drive those websites.</p>
          </div>
        )}
      </aside>

      <main className="conversation">
        <header className="topbar">
          <div>
            <h1>
              {selected.name}
              <span className={`badge ${selected.provider === "demo" ? "demo" : selected.provider === "manual" ? "manual" : ""}`}>
                {selected.badge}
              </span>
            </h1>
            <p>{selected.detail}</p>
          </div>
          <div className="top-actions">
            <button className={filter === "all" ? "chip on" : "chip"} onClick={() => setFilter("all")}>
              All activity
            </button>
            <button className={filter === "agent" ? "chip on" : "chip"} onClick={() => setFilter("agent")}>
              This agent
            </button>
          </div>
        </header>

        {state.approvals.length > 0 && (
          <div className="approvals">
            {state.approvals.map((approval) => (
              <article key={approval.id} className="approval">
                <strong>{approval.title}</strong>
                <p>{approval.detail}</p>
                <div>
                  <button disabled={busy} onClick={() => post("/api/approval", { id: approval.id, decision: "approved" })}>
                    Approve
                  </button>
                  <button
                    className="ghost"
                    disabled={busy}
                    onClick={() => post("/api/approval", { id: approval.id, decision: "denied" })}
                  >
                    Deny
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}

        <div className="thread" ref={threadRef}>
          {visibleMessages.length === 0 && (
            <div className="empty">
              Send a message to {selected.name}. Handoffs, approvals, and agent-to-agent messages show up here.
            </div>
          )}
          {visibleMessages.map((message) => (
            <MessageBubble key={message.id} message={message} />
          ))}
        </div>

        {error && <div className="error">{error}</div>}

        <form className="composer" onSubmit={onSend}>
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={`Message ${selected.name}`}
            rows={3}
          />
          <div className="composer-row">
            <button type="submit" disabled={busy || !draft.trim()}>
              Send
            </button>
            <label className="handoff-label">
              Hand off to
              <select value={handoffTo} onChange={(event) => setHandoffTo(event.target.value)}>
                {state.agents
                  .filter((agent) => agent.id !== selected.id)
                  .map((agent) => (
                    <option key={agent.id} value={agent.id}>
                      {agent.name}
                    </option>
                  ))}
              </select>
            </label>
            <input
              value={handoffTask}
              onChange={(event) => setHandoffTask(event.target.value)}
              placeholder="Handoff task"
            />
            <button
              type="button"
              className="ghost"
              disabled={busy || !handoffTask.trim()}
              onClick={() => {
                const task = handoffTask;
                setHandoffTask("");
                void post("/api/handoff", { fromId: selected.id, toId: handoffTo, task });
              }}
            >
              Hand off
            </button>
          </div>
        </form>

        {selected.provider === "manual" && (
          <form
            className="manual"
            onSubmit={(event) => {
              event.preventDefault();
              const text = manualReply;
              setManualReply("");
              void post("/api/manual-reply", { agentId: selected.id, text });
            }}
          >
            <label>Paste the reply from {selected.name}</label>
            <textarea value={manualReply} onChange={(event) => setManualReply(event.target.value)} rows={3} />
            <button type="submit" disabled={busy || !manualReply.trim()}>
              Save pasted reply
            </button>
          </form>
        )}
      </main>

      <aside className="inspector">
        <section>
          <h2>Shared workspace</h2>
          <label>Goal</label>
          <textarea value={goalDraft} onChange={(event) => setGoalDraft(event.target.value)} rows={3} />
          <button disabled={busy} onClick={() => post("/api/goal", { goal: goalDraft })}>
            Save goal
          </button>
          <h3>Notes</h3>
          <ul>
            {state.workspace.notes.map((note) => (
              <li key={note.id}>
                <span>{note.author}</span> {note.text}
              </li>
            ))}
          </ul>
          <textarea
            value={noteDraft}
            onChange={(event) => setNoteDraft(event.target.value)}
            placeholder="Add a note"
            rows={2}
          />
          <button
            className="ghost"
            disabled={busy || !noteDraft.trim()}
            onClick={() => {
              const text = noteDraft;
              setNoteDraft("");
              void post("/api/note", { text });
            }}
          >
            Add note
          </button>
          <h3>Decisions</h3>
          <ul>
            {state.workspace.decisions.map((decision) => (
              <li key={decision.id}>
                <span>{decision.author}</span> {decision.text}
              </li>
            ))}
          </ul>
          <h3>Files</h3>
          <ul>
            {state.workspace.files.map((file) => (
              <li key={file.path}>
                {file.path} <span>{file.updatedBy}</span>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h2>Handoffs</h2>
          {state.handoffs.length === 0 && <p className="muted">No handoffs yet.</p>}
          <ul className="handoffs">
            {state.handoffs.map((handoff) => (
              <li key={handoff.id}>
                <strong>{nameOf(state, handoff.fromId)}</strong> → <strong>{nameOf(state, handoff.toId)}</strong>
                <span>{statusLabel(handoff.status)}</span>
                <p>{handoff.task}</p>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h2>Usage</h2>
          <p className="muted">Only measured counts. No remaining quota is estimated.</p>
          {state.usage.map((item) => {
            const agent = state.agents.find((entry) => entry.id === item.agentId);
            return (
              <div key={item.agentId} className={item.agentId === selected.id ? "usage on" : "usage"}>
                <strong>{agent?.name || item.agentId}</strong>
                <span>
                  {item.messagesSent} {item.messagesSent === 1 ? "message" : "messages"} sent
                </span>
                <span>
                  Tokens:{" "}
                  {item.tokenSource === "provider"
                    ? `${item.inputTokens ?? "—"} in / ${item.outputTokens ?? "—"} out`
                    : "not reported by this provider"}
                </span>
                {item.limitErrors.map((limit) => (
                  <span key={limit.at} className="limit">
                    Limit: {limit.code}
                  </span>
                ))}
              </div>
            );
          })}
          {usage?.lastError && <p className="limit">{usage.lastError}</p>}
        </section>

      </aside>
    </div>
  );
}

function MessageBubble({ message }: { message: ChatMessage }) {
  return (
    <article className={`bubble kind-${message.kind}`}>
      <header>
        <span>
          {message.fromName} → {message.toName}
        </span>
        {message.demo && <em>DEMO</em>}
        <time>{new Date(message.at).toLocaleTimeString()}</time>
      </header>
      <pre>{message.text}</pre>
      {message.kind === "manual" && message.fromId === "somesort" && (
        <button className="ghost" onClick={() => navigator.clipboard.writeText(message.text)}>
          Copy message
        </button>
      )}
    </article>
  );
}

function groupAgents(agents: Agent[]) {
  const order = ["demo", "planner", "coder", "automator", "manual"];
  return order
    .map((role) => ({ role, agents: agents.filter((agent) => agent.role === role) }))
    .filter((group) => group.agents.length > 0);
}

function nameOf(state: AppState, id: string) {
  return state.agents.find((agent) => agent.id === id)?.name || id;
}

function statusLabel(status: string) {
  if (status === "pending_approval") return "Waiting for approval";
  if (status === "delivered") return "Delivered";
  if (status === "denied") return "Denied";
  if (status === "failed") return "Failed";
  return status;
}
