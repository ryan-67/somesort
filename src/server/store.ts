import { mkdir, readFile, writeFile, chmod } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { emptyWorkspace } from "../core/workspace.js";
import { emptyUsage } from "../core/usage.js";
import { defaultProfile, withProfile } from "../core/briefing.js";
import { demoAgents } from "../providers/demo.js";
import { manualAgents } from "../providers/manual.js";
import type { AppState, Agent, AgentUsage } from "../core/types.js";
import type { ChatGPTCredentials } from "../providers/chatgpt-oauth.js";
import { newHostId } from "../providers/chatgpt-oauth.js";

export function dataDir(): string {
  return process.env.SOMESORT_HOME || path.join(os.homedir(), ".somesort");
}

export function workspaceDir(): string {
  return path.join(dataDir(), "workspace");
}

interface DiskState {
  agents: Agent[];
  messages: AppState["messages"];
  workspace: AppState["workspace"];
  handoffs: AppState["handoffs"];
  approvals: AppState["approvals"];
  usage: AgentUsage[];
  hostId?: string;
  chatgptClientId?: string;
}

export async function ensureDataDir(): Promise<void> {
  await mkdir(dataDir(), { recursive: true, mode: 0o700 });
  await mkdir(workspaceDir(), { recursive: true, mode: 0o700 });
  await mkdir(path.join(dataDir(), "credentials"), { recursive: true, mode: 0o700 });
}

export async function loadState(): Promise<{ state: AppState; hostId: string; chatgptClientId?: string }> {
  await ensureDataDir();
  const file = path.join(dataDir(), "state.json");
  let disk: DiskState | null = null;
  try {
    disk = JSON.parse(await readFile(file, "utf8")) as DiskState;
  } catch {
    disk = null;
  }

  const seeded = seedAgents(disk?.agents ?? []).map(withProfile);
  const usage = seeded.map((agent) => disk?.usage.find((item) => item.agentId === agent.id) ?? emptyUsage(agent.id));
  const hostId = disk?.hostId || newHostId();

  const state: AppState = {
    agents: seeded,
    messages: disk?.messages ?? [],
    workspace: disk?.workspace ?? {
      ...emptyWorkspace(),
      goal: "Try a demo collaboration, then connect the agents you already use",
    },
    handoffs: disk?.handoffs ?? [],
    approvals: disk?.approvals ?? [],
    usage,
    demoMode: true,
    chatgpt: { connected: false, planSharing: false, accountLabel: null },
  };

  if (!disk?.hostId) {
    await saveState(state, hostId, disk?.chatgptClientId);
  }

  return { state, hostId, chatgptClientId: disk?.chatgptClientId };
}

export async function saveState(state: AppState, hostId: string, chatgptClientId?: string): Promise<void> {
  await ensureDataDir();
  const disk: DiskState = {
    agents: state.agents,
    messages: state.messages,
    workspace: state.workspace,
    handoffs: state.handoffs,
    approvals: state.approvals,
    usage: state.usage,
    hostId,
    chatgptClientId,
  };
  const file = path.join(dataDir(), "state.json");
  await writeFile(file, JSON.stringify(disk, null, 2), { mode: 0o600 });
}

export async function loadChatGPTCredentials(): Promise<ChatGPTCredentials | null> {
  try {
    const raw = await readFile(path.join(dataDir(), "credentials", "chatgpt.json"), "utf8");
    return JSON.parse(raw) as ChatGPTCredentials;
  } catch {
    return null;
  }
}

export async function saveChatGPTCredentials(credentials: ChatGPTCredentials): Promise<void> {
  await ensureDataDir();
  const file = path.join(dataDir(), "credentials", "chatgpt.json");
  await writeFile(file, JSON.stringify(credentials, null, 2), { mode: 0o600 });
  await chmod(file, 0o600);
}

function seedAgents(existing: Agent[]): Agent[] {
  const byId = new Map(existing.map((agent) => [agent.id, agent]));
  for (const agent of [...demoAgents(), ...manualAgents()]) {
    if (!byId.has(agent.id)) byId.set(agent.id, agent);
  }
  if (![...byId.values()].some((agent) => agent.provider === "chatgpt")) {
    const profile = defaultProfile({ id: "chatgpt", name: "ChatGPT", role: "planner", provider: "chatgpt" });
    byId.set("chatgpt", {
      id: "chatgpt",
      name: "ChatGPT",
      role: "planner",
      assignment: profile.assignment,
      instructions: profile.instructions,
      provider: "chatgpt",
      badge: "Not signed in",
      connection: "disconnected",
      detail: "Sign in with ChatGPT to use your plan through the official Responses API.",
    });
  }
  return [...byId.values()];
}
