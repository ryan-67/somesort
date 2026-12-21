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
  const [manualReplies, setManualReplies] = useState<Record<string, string>>({});
  const [handoffTo, setHandoffTo] = useState("demo-coder");
  const [handoffTask, setHandoffTask] = useState("");
  const [exchange, setExchange] = useState<"consult" | "handoff">("consult");
  const [goalDraft, setGoalDraft] = useState("");
  const [noteDraft, setNoteDraft] = useState("");
  const [roleDraft, setRoleDraft] = useState("");
  const [instructionsDraft, setInstructionsDraft] = useState("");
  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signInUrl, setSignInUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [savedProfile, setSavedProfile] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "agent">("all");
  const threadRef = useRef<HTMLDivElement>(null);
  const snappingThread = useRef(false);
  const snapTimer = useRef<number | null>(null);

  useEffect(() => {
    const source = new EventSource("/api/events");
    source.onmessage = (event) => {
      const next = JSON.parse(event.data) as AppState;
      setState(next);
      setBootError(null);
      setGoalDraft((current) => current || next.workspace.goal);
    };
    source.onerror = () => {
      setBootError((current) => current ?? "somesort could not connect to the local server. Start it with npm start or npm run web, then reload.");
    };
    fetch("/api/catalog")
      .then((response) => response.json())
      .then((entries: CatalogEntry[]) => setCatalog(entries))
      .catch(() => undefined);
    return () => source.close();
  }, []);

  const selected = state?.agents.find((agent) => agent.id === selectedId) ?? state?.agents[0];
  useEffect(() => {
    if (!selected) return;
    setRoleDraft(selected.assignment || "");
    setInstructionsDraft(selected.instructions || "");
    setSavedProfile(false);
  }, [selected?.id]);
  const groups = useMemo(() => groupAgents(state?.agents ?? []), [state]);
  useEffect(() => {
    const thread = threadRef.current;
    if (!thread) return;
    const frame = requestAnimationFrame(() => {
      const prepared = [...thread.querySelectorAll(".bubble.kind-manual")].at(-1);
      const waiting = state?.handoffs.some((item) => item.status === "waiting_for_reply");
      if (waiting && prepared) {
        prepared.scrollIntoView({ block: "nearest" });
      } else {
        thread.scrollTop = thread.scrollHeight;
      }
      snappingThread.current = true;
      keepWholeBubbles(thread, "bottom");
      hidePartialBubbles(thread);
      window.setTimeout(() => {
        snappingThread.current = false;
      }, 250);
    });
    return () => cancelAnimationFrame(frame);
  }, [state?.messages.length, state?.approvals.length, selectedId, filter, error]);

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
      if (!Array.isArray(json.agents)) {
        throw new Error("The app received an unexpected response.");
      }
      setState(json as AppState);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function startChatGPTSignIn() {
    const popup = window.open("about:blank", "_blank");
    setBusy(true);
    setError(null);
    setSignInUrl(null);
    try {
      const response = await fetch("/api/chatgpt/signin", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || "ChatGPT sign-in could not start.");
      if (typeof json.url !== "string" || !json.url.startsWith("https://auth.openai.com/")) {
        throw new Error("ChatGPT sign-in did not return an OpenAI sign-in link.");
      }
      if (popup) {
        popup.location.href = json.url;
      } else {
        setSignInUrl(json.url);
        setError("The sign-in page did not open. Use the link below.");
      }
    } catch (err) {
      popup?.close();
      setError(err instanceof Error ? err.message : "ChatGPT sign-in could not start.");
    } finally {
      setBusy(false);
    }
  }

  async function onSend(event: FormEvent) {
    event.preventDefault();
    if (!selected || !draft.trim()) return;
    const text = draft;
    const sent = await post("/api/message", { agentId: selected.id, text });
    if (sent) setDraft("");
  }

  if (!state || !selected) {
    return <div className="boot">{bootError || "Starting somesort…"}</div>;
  }

  const usage = state.usage.find((item) => item.agentId === selected.id);
  const others = state.agents.filter((agent) => agent.id !== selected.id);
  const targetId = others.some((agent) => agent.id === handoffTo) ? handoffTo : others[0]?.id || "";
  const chatgpt = state.agents.find((agent) => agent.id === "chatgpt");
  const chatgptError = chatgpt?.connection === "error" ? chatgpt.detail : null;
  const selectedError = selected.connection === "error" ? selected.detail : null;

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
                onClick={() => setSelectedId(agent.id)}
              >
                <span className="avatar">{agent.name.slice(0, 1)}</span>
                <span className="agent-copy">
                  <span className="agent-name">{agent.name}</span>
                  <span className="agent-meta">
                    <i className={`dot ${agent.connection}`} />
                    {statusText(agent)} · {usageGlance(state, agent.id)}
                  </span>
                </span>
              </button>
            ))}
          </section>
        ))}
        <button className="add" onClick={() => setShowAdd(true)}>
          Add agent
        </button>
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
            <p>{selected.assignment ? `${selected.assignment}. ${selected.detail}` : selected.detail}</p>
            {selected.provider === "chatgpt" && selected.connection !== "connected" && (
              <button className="inline-action" disabled={busy} onClick={() => void startChatGPTSignIn()}>
                Continue with ChatGPT
              </button>
            )}
            {selected.provider === "acp" && selected.connection !== "connected" && (
              <button
                className="inline-action"
                disabled={busy}
                onClick={() => post("/api/agents/connect", { agentId: selected.id })}
              >
                Connect {selected.name}
              </button>
            )}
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
            {state.approvals.slice(0, 1).map((approval) => (
              <article key={approval.id} className="approval">
                <strong>Waiting for you: {approval.title}</strong>
                {approval.detail && <p>{approval.detail}</p>}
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
            {state.approvals.length > 1 && (
              <p className="muted">{state.approvals.length - 1} more approval{state.approvals.length === 2 ? "" : "s"} waiting after this one.</p>
            )}
          </div>
        )}

        <div
          className="thread"
          ref={threadRef}
          onScroll={(event) => {
            if (snappingThread.current) return;
            const thread = event.currentTarget;
            hidePartialBubbles(thread);
            if (snapTimer.current) window.clearTimeout(snapTimer.current);
            snapTimer.current = window.setTimeout(() => {
              snappingThread.current = true;
              keepWholeBubbles(thread, "nearest");
              window.setTimeout(() => {
                snappingThread.current = false;
              }, 250);
            }, 90);
          }}
        >
          {filter === "all" && (
            <div className="monitor">
              All activity is the monitor. It shows every conversation, including consults, handoffs, and pasted manual replies.
            </div>
          )}
          {visibleMessages.length === 0 && <FirstRun agent={selected} connected={state.chatgpt.connected} />}
          {visibleMessages.map((message) => (
            <MessageBubble key={message.id} message={message} />
          ))}
        </div>

        {(error || selectedError || chatgptError) && <div className="error">{error || selectedError || chatgptError}</div>}
        {signInUrl && !state.chatgpt.connected && (
          <div className="error">
            <a href={signInUrl} target="_blank" rel="noreferrer">
              Open ChatGPT sign-in
            </a>
          </div>
        )}

        <form className="composer" onSubmit={onSend}>
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={`Message ${selected.name}`}
            rows={2}
          />
          <div className="composer-row">
            <button type="submit" disabled={busy || !draft.trim()}>
              Send
            </button>
            <label className="handoff-label">
              <select value={exchange} onChange={(event) => setExchange(event.target.value as "consult" | "handoff")}>
                <option value="consult">Consult</option>
                <option value="handoff">Hand off to</option>
              </select>
              <select value={targetId} onChange={(event) => setHandoffTo(event.target.value)}>
                {others.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name}
                  </option>
                ))}
              </select>
            </label>
            <input
              value={handoffTask}
              onChange={(event) => setHandoffTask(event.target.value)}
              placeholder={exchange === "consult" ? "Question for the other agent" : "Task to hand off"}
            />
            <button
              type="button"
              className="ghost"
              disabled={busy || !handoffTask.trim() || !targetId}
              onClick={() => {
                const task = handoffTask;
                setHandoffTask("");
                if (exchange === "consult") {
                  void post("/api/consult", { fromId: selected.id, toId: targetId, question: task });
                } else {
                  void post("/api/handoff", { fromId: selected.id, toId: targetId, task });
                }
              }}
            >
              {exchange === "consult" ? "Consult" : "Hand off"}
            </button>
          </div>
        </form>

        {manualTargets(state, selected).map((agent) => {
          const waiting = state.handoffs.find(
            (item) => item.toId === agent.id && item.status === "waiting_for_reply",
          );
          const reply = manualReplies[agent.id] || "";
          return (
            <form
              key={agent.id}
              className="manual-inbox"
              onSubmit={(event) => {
                event.preventDefault();
                const text = reply;
                void post("/api/manual-reply", { agentId: agent.id, text }).then((saved) => {
                  if (saved) {
                    setManualReplies((current) => ({ ...current, [agent.id]: "" }));
                  }
                });
              }}
            >
              {agent.id === "manual-grok-bot" && (
                <button
                  type="button"
                  className="ghost"
                  disabled={busy}
                  onClick={() => post("/api/manual/open", { agentId: agent.id, text: draft || state.workspace.goal })}
                >
                  Open in Grok Bot
                </button>
              )}
              <label>
                {waiting
                  ? `Paste ${agent.name}'s reply to continue the ${waiting.kind === "consult" ? "consult" : "handoff"}`
                  : `Paste the reply from ${agent.name}`}
                <textarea
                  value={reply}
                  onChange={(event) =>
                    setManualReplies((current) => ({ ...current, [agent.id]: event.target.value }))
                  }
                  rows={2}
                />
              </label>
              <button type="submit" disabled={busy || !reply.trim()}>
                Save pasted reply
              </button>
            </form>
          );
        })}
      </main>

      <aside className="inspector">
        <section>
          <h2>Role and instructions</h2>
          <p className="muted">Saved on this machine. {selected.name} sees this role, these instructions, and the other agents' roles.</p>
          <label>Role</label>
          <input value={roleDraft} onChange={(event) => setRoleDraft(event.target.value)} />
          <label>Instructions</label>
          <textarea
            value={instructionsDraft}
            onChange={(event) => setInstructionsDraft(event.target.value)}
            rows={5}
          />
          <button
            disabled={busy || !roleDraft.trim() || !instructionsDraft.trim()}
            onClick={() => {
              void post("/api/agents/profile", {
                agentId: selected.id,
                assignment: roleDraft,
                instructions: instructionsDraft,
              }).then((saved) => setSavedProfile(saved));
            }}
          >
            Save role and instructions
          </button>
          {savedProfile && <p className="muted">Saved. The next message to {selected.name} uses this role and these instructions.</p>}
        </section>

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
                <span>
                  {handoff.kind === "consult" ? "Consult" : "Handoff"} · {statusLabel(handoff.status)}
                </span>
                <p>{handoff.task}</p>
                {handoff.workspaceSnapshot && (
                  <p>
                    Workspace traveled: {handoff.workspaceSnapshot.goal || "no goal"},{" "}
                    {handoff.workspaceSnapshot.notes.length} notes, {handoff.workspaceSnapshot.files.length} files
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h2>Usage</h2>
          <p className="muted">Only measured counts. No remaining quota is estimated.</p>
          {state.agents.map((agent) => {
            const item = state.usage.find((entry) => entry.agentId === agent.id);
            if (!item) return null;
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

      {showAdd && (
        <div className="modal" role="dialog" aria-label="Add agent">
          <div className="modal-card">
            <header>
              <h2>Add agent</h2>
              <button className="ghost" onClick={() => setShowAdd(false)}>
                Close
              </button>
            </header>
            <p className="muted">Coding agents in this list: Codex, Claude Code, Gemini CLI, and Grok Build.</p>
            <article className="connect-card">
              <strong>ChatGPT</strong>
              <p>
                {state.chatgpt.connected
                  ? "Signed in. Messages use your ChatGPT plan through the official Responses API."
                  : chatgpt?.connection === "connecting"
                    ? "Finish sign-in in the browser. somesort does not ask for an API key."
                    : "Not signed in. Continue with ChatGPT opens the official sign-in. somesort does not ask for an API key."}
              </p>
              <button disabled={busy} onClick={() => void startChatGPTSignIn()}>
                Continue with ChatGPT
              </button>
            </article>
            {catalog.map((entry) => {
              const added = state.agents.find((agent) => agent.id === entry.id);
              return (
                <article key={entry.id} className="connect-card">
                  <strong>{entry.name}</strong>
                  <p>{entry.status}</p>
                  <p>{entry.installHint}</p>
                  {!added ? (
                    <button
                      disabled={busy}
                      onClick={() => {
                        void post("/api/agents/acp", { catalogId: entry.id }).then((ok) => {
                          if (ok) setShowAdd(false);
                        });
                      }}
                    >
                      Add {entry.name}
                    </button>
                  ) : (
                    <button
                      disabled={busy || added.connection === "connected"}
                      onClick={() => post("/api/agents/connect", { agentId: entry.id })}
                    >
                      {added.connection === "connected" ? "Connected" : `Connect ${entry.name}`}
                    </button>
                  )}
                </article>
              );
            })}
            <article className="connect-card">
              <strong>Claude chat and Grok Bot</strong>
              <p>
                These stay manual. Claude consumer chat has no supported outside login for this app. Grok Bot has no
                chat API that can send a message and read the reply. somesort does not drive those websites.
              </p>
            </article>
          </div>
        </div>
      )}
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
        <em className="kind">{kindLabel(message.kind)}</em>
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

function statusText(agent: Agent) {
  if (agent.connection === "demo") return "Demo";
  if (agent.connection === "connected") return "Connected";
  if (agent.connection === "connecting") return "Connecting";
  if (agent.connection === "manual") return "Manual";
  if (agent.connection === "error") return "Needs attention";
  if (agent.provider === "chatgpt") return "Not signed in";
  return "Not connected";
}

function FirstRun({ agent, connected }: { agent: Agent; connected: boolean }) {
  if (agent.provider === "chatgpt") {
    return (
      <div className="empty first-run">
        <strong>ChatGPT in this hub</strong>
        <ol>
          <li>{connected ? "ChatGPT is signed in." : "Choose Continue with ChatGPT and finish the OpenAI sign-in."}</li>
          <li>Save a role and instructions for ChatGPT. Name the other agent that should take the next step.</li>
          <li>Send one message. ChatGPT receives that role, those instructions, and the other agents' roles.</li>
          <li>If the reply addresses another agent, the turn appears in All activity. A file write, a command, or a send still waits for approval.</li>
        </ol>
      </div>
    );
  }
  if (agent.provider === "manual") {
    return (
      <div className="empty first-run">
        <strong>{agent.name} is a manual inbox</strong>
        <p>somesort prepares the outgoing message. Copy it into {agent.name}, then paste the reply back. This product is not signed in here.</p>
      </div>
    );
  }
  if (agent.provider === "demo") {
    return (
      <div className="empty first-run">
        <strong>Start here</strong>
        <ol>
          <li>Set a role and instructions for the selected agent in the right panel, then save.</li>
          <li>Open Add agent and choose Continue with ChatGPT, or add a coding agent. Claude and Grok Bot stay manual.</li>
          <li>Send one message. Agents can continue the collaboration from their saved roles. You do not need to press Consult for every turn.</li>
        </ol>
        <p>Demo Planner and Demo Coder are local demos. Send Demo Planner a message to watch a short collaboration. Approve a file write if one appears.</p>
      </div>
    );
  }
  return (
    <div className="empty first-run">
      <strong>{agent.name}</strong>
      <p>Save a role and instructions, connect {agent.name} if it is not connected, then send one message. A file write, a command, or a send waits for approval.</p>
    </div>
  );
}

function usageGlance(state: AppState, agentId: string) {
  const usage = state.usage.find((item) => item.agentId === agentId);
  if (!usage) return "0 sent";
  const messages = `${usage.messagesSent} sent`;
  if (usage.limitErrors.length > 0) return `${messages} · limit hit`;
  if (usage.tokenSource === "provider") {
    return `${messages} · ${(usage.inputTokens ?? 0) + (usage.outputTokens ?? 0)} tokens`;
  }
  return messages;
}

function clippedCount(thread: HTMLElement) {
  const bounds = thread.getBoundingClientRect();
  return [...thread.querySelectorAll<HTMLElement>(".bubble")].filter((bubble) => {
    const rect = bubble.getBoundingClientRect();
    if (rect.height > bounds.height - 8) return false;
    const cutTop = rect.top < bounds.top - 1 && rect.bottom > bounds.top + 1;
    const cutBottom = rect.top < bounds.bottom - 1 && rect.bottom > bounds.bottom + 1;
    return cutTop || cutBottom;
  }).length;
}

function lastBubbleVisible(thread: HTMLElement) {
  const last = [...thread.querySelectorAll<HTMLElement>(".bubble")].at(-1);
  if (!last) return true;
  const bounds = thread.getBoundingClientRect();
  const rect = last.getBoundingClientRect();
  return rect.top >= bounds.top - 1 && rect.bottom <= bounds.bottom + 1;
}

function keepWholeBubbles(thread: HTMLElement, prefer: "bottom" | "nearest") {
  if (!clippedCount(thread)) {
    hidePartialBubbles(thread);
    return;
  }
  const current = thread.scrollTop;
  const maxScroll = thread.scrollHeight - thread.clientHeight;
  const bounds = thread.getBoundingClientRect();
  const candidates = new Set<number>([current, 0, maxScroll]);
  for (const bubble of thread.querySelectorAll<HTMLElement>(".bubble")) {
    const rect = bubble.getBoundingClientRect();
    candidates.add(Math.min(maxScroll, Math.max(0, current + (rect.top - bounds.top))));
    candidates.add(Math.min(maxScroll, Math.max(0, current + (rect.bottom - bounds.bottom))));
  }

  let best: number | null = null;
  let bestClips = Number.POSITIVE_INFINITY;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const candidate of candidates) {
    thread.scrollTop = candidate;
    const clips = clippedCount(thread);
    const distance = Math.abs(candidate - (prefer === "bottom" ? maxScroll : current));
    const showsLatest = prefer !== "bottom" || lastBubbleVisible(thread);
    if (!showsLatest) continue;
    if (prefer === "nearest" && distance > 180) continue;
    if (clips < bestClips || (clips === bestClips && distance < bestDistance)) {
      best = candidate;
      bestClips = clips;
      bestDistance = distance;
    }
  }
  thread.scrollTop = best ?? current;
  const view = thread.getBoundingClientRect();
  const topPartial = [...thread.querySelectorAll<HTMLElement>(".bubble")].find((bubble) => {
    const rect = bubble.getBoundingClientRect();
    return rect.height <= view.height - 8 && rect.top < view.top - 1 && rect.bottom > view.top + 1;
  });
  if (topPartial) {
    const rect = topPartial.getBoundingClientRect();
    const next = thread.scrollTop + (rect.bottom - view.top + 4);
    const limit = thread.scrollHeight - thread.clientHeight;
    const last = [...thread.querySelectorAll<HTMLElement>(".bubble")].at(-1)?.getBoundingClientRect();
    if (next <= limit + 1 && (!last || last.bottom - (next - thread.scrollTop) >= view.top)) {
      thread.scrollTop = next;
    }
  }
  hidePartialBubbles(thread);
}

function hidePartialBubbles(thread: HTMLElement) {
  const bounds = thread.getBoundingClientRect();
  for (const bubble of thread.querySelectorAll<HTMLElement>(".bubble")) {
    const rect = bubble.getBoundingClientRect();
    const visible = rect.bottom > bounds.top && rect.top < bounds.bottom;
    const clipped =
      visible &&
      rect.height <= bounds.height - 8 &&
      (rect.top < bounds.top - 1 || rect.bottom > bounds.bottom + 1);
    bubble.classList.toggle("partial", clipped);
  }
}

function manualTargets(state: AppState, selected: Agent) {
  const waitingIds = new Set(
    state.handoffs.filter((item) => item.status === "waiting_for_reply").map((item) => item.toId),
  );
  return state.agents.filter(
    (agent) => agent.provider === "manual" && (agent.id === selected.id || waitingIds.has(agent.id)),
  );
}

function kindLabel(kind: string) {
  if (kind === "handoff") return "Agent exchange";
  if (kind === "manual") return "Manual";
  if (kind === "approval") return "Approval";
  if (kind === "user") return "You";
  if (kind === "agent") return "Agent";
  return "Note";
}

function statusLabel(status: string) {
  if (status === "pending_approval") return "Waiting for approval";
  if (status === "waiting_for_reply") return "Waiting for pasted reply";
  if (status === "delivered") return "Delivered";
  if (status === "denied") return "Denied";
  if (status === "failed") return "Failed";
  return status;
}
