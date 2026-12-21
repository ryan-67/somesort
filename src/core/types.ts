export type AgentRole = "planner" | "automator" | "coder" | "manual" | "demo";

export type ProviderKind =
  | "demo"
  | "chatgpt"
  | "acp"
  | "manual";

export type ConnectionState =
  | "demo"
  | "disconnected"
  | "connecting"
  | "connected"
  | "manual"
  | "error";

export interface Agent {
  id: string;
  name: string;
  role: AgentRole;
  /** Role the user saved for this agent, such as "Planner". */
  assignment: string;
  /** Instructions the user saved for this agent. */
  instructions: string;
  provider: ProviderKind;
  /** Short label shown in the sidebar, such as "ChatGPT plan" or "DEMO". */
  badge: string;
  connection: ConnectionState;
  detail: string;
  /** ACP launch command, when this agent is a local coding agent. */
  command?: string;
  args?: string[];
  manualProduct?: "claude" | "grok-bot" | "other";
}

export interface WorkspaceFile {
  path: string;
  content: string;
  updatedAt: string;
  updatedBy: string;
}

export interface WorkspaceNote {
  id: string;
  text: string;
  createdAt: string;
  author: string;
}

export interface WorkspaceDecision {
  id: string;
  text: string;
  createdAt: string;
  author: string;
}

export interface Workspace {
  goal: string;
  notes: WorkspaceNote[];
  decisions: WorkspaceDecision[];
  files: WorkspaceFile[];
  updatedAt: string;
}

export type MessageKind =
  | "user"
  | "agent"
  | "handoff"
  | "system"
  | "approval"
  | "manual";

export interface ChatMessage {
  id: string;
  at: string;
  kind: MessageKind;
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  text: string;
  /** Present on handoffs so the history shows what context traveled with the task. */
  handoffId?: string;
  demo?: boolean;
}

export interface HandoffRecord {
  id: string;
  at: string;
  fromId: string;
  toId: string;
  task: string;
  initiatedBy: "user" | "agent";
  status: "pending_approval" | "waiting_for_reply" | "delivered" | "denied" | "failed";
  workspaceSnapshot: Workspace;
  /** Consult asks another agent and brings the answer back. Handoff passes the work over. */
  kind?: "handoff" | "consult";
}

export type ApprovalKind =
  | "handoff"
  | "write_file"
  | "run_command"
  | "send"
  | "acp_permission";

export interface ApprovalRequest {
  id: string;
  at: string;
  kind: ApprovalKind;
  agentId: string;
  agentName: string;
  title: string;
  detail: string;
  status: "pending" | "approved" | "denied";
  payload: Record<string, unknown>;
}

export interface UsageLimitError {
  at: string;
  code: string;
  message: string;
  httpStatus?: number;
}

export interface AgentUsage {
  agentId: string;
  messagesSent: number;
  inputTokens: number | null;
  outputTokens: number | null;
  /** "provider" when the provider returned token counts; otherwise tokens were not reported. */
  tokenSource: "provider" | "unavailable";
  limitErrors: UsageLimitError[];
  lastError: string | null;
}

export interface AppState {
  agents: Agent[];
  messages: ChatMessage[];
  workspace: Workspace;
  handoffs: HandoffRecord[];
  approvals: ApprovalRequest[];
  usage: AgentUsage[];
  demoMode: boolean;
  chatgpt: {
    connected: boolean;
    planSharing: boolean;
    accountLabel: string | null;
  };
}

export interface ProviderUsageReport {
  inputTokens?: number;
  outputTokens?: number;
}

export interface ProviderReply {
  text: string;
  usage?: ProviderUsageReport;
  limitError?: UsageLimitError;
}
