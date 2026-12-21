export type AgentRole = "planner" | "automator" | "coder" | "manual" | "demo";

export interface Agent {
  id: string;
  name: string;
  role: AgentRole;
  assignment: string;
  instructions: string;
  provider: string;
  badge: string;
  connection: string;
  detail: string;
}

export interface ChatMessage {
  id: string;
  at: string;
  kind: string;
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  text: string;
  handoffId?: string;
  demo?: boolean;
}

export interface Workspace {
  goal: string;
  notes: Array<{ id: string; text: string; author: string }>;
  decisions: Array<{ id: string; text: string; author: string }>;
  files: Array<{ path: string; content: string; updatedBy: string }>;
}

export interface ApprovalRequest {
  id: string;
  kind: string;
  agentName: string;
  title: string;
  detail: string;
}

export interface AgentUsage {
  agentId: string;
  messagesSent: number;
  inputTokens: number | null;
  outputTokens: number | null;
  tokenSource: "provider" | "unavailable";
  limitErrors: Array<{ at: string; code: string; message: string }>;
  lastError: string | null;
}

export interface HandoffRecord {
  id: string;
  at: string;
  fromId: string;
  toId: string;
  task: string;
  status: string;
  initiatedBy: string;
  kind?: "handoff" | "consult";
  workspaceSnapshot?: {
    goal: string;
    notes: unknown[];
    decisions: unknown[];
    files: unknown[];
  };
}

export interface AppState {
  agents: Agent[];
  messages: ChatMessage[];
  workspace: Workspace;
  handoffs: HandoffRecord[];
  approvals: ApprovalRequest[];
  usage: AgentUsage[];
  demoMode: boolean;
  chatgpt: { connected: boolean; planSharing: boolean; accountLabel: string | null };
}

export interface CatalogEntry {
  id: string;
  name: string;
  installHint: string;
  command: string;
  commandFound: boolean;
  status: string;
}
