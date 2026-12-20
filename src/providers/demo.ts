import type { Agent, ProviderReply, Workspace } from "../core/types.js";

export const DEMO_PLANNER_ID = "demo-planner";
export const DEMO_CODER_ID = "demo-coder";

export function demoAgents(): Agent[] {
  return [
    {
      id: DEMO_PLANNER_ID,
      name: "Demo Planner",
      role: "demo",
      provider: "demo",
      badge: "DEMO",
      connection: "demo",
      detail: "Local demo agent. Not a signed-in AI product.",
    },
    {
      id: DEMO_CODER_ID,
      name: "Demo Coder",
      role: "demo",
      provider: "demo",
      badge: "DEMO",
      connection: "demo",
      detail: "Local demo agent. Not a signed-in AI product.",
    },
  ];
}

export function demoReply(agent: Agent, prompt: string, workspace: Workspace): ProviderReply {
  if (agent.id === DEMO_PLANNER_ID) {
    const goal = workspace.goal || "the current goal";
    return {
      text: [
        `DEMO: I read the shared workspace and drafted a plan for ${goal}.`,
        "I added a note and I am asking to hand the implementation to Demo Coder.",
        "This reply comes from the local demo agent, not from a signed-in product.",
        "```somesort",
        JSON.stringify({
          type: "workspace_note",
          text: `Plan: clarify the goal, then have Demo Coder write a short draft. User said: ${clip(prompt)}`,
        }),
        JSON.stringify({
          type: "handoff",
          toAgentId: DEMO_CODER_ID,
          task: `Write a short draft for: ${workspace.goal || clip(prompt)}`,
        }),
        "```",
      ].join("\n"),
    };
  }

  if (prompt.startsWith("Consult ")) {
    return {
      text: [
        "DEMO: Consult answer from the local demo coder. This is not a signed-in product.",
        `Goal: ${workspace.goal || "(not set)"}`,
        `Notes in the shared workspace: ${workspace.notes.length}`,
        `Question: ${clip(questionFrom(prompt))}`,
      ].join("\n"),
    };
  }

  return {
    text: [
      "DEMO: I received the handoff and read the shared workspace.",
      `Goal: ${workspace.goal || "(not set)"}`,
      `Notes: ${workspace.notes.length}`,
      "I am asking to write demo-draft.md into the shared workspace. That write waits for your approval.",
      "```somesort",
      JSON.stringify({
        type: "workspace_decision",
        text: "Demo Coder will keep the draft inside the shared workspace.",
      }),
      JSON.stringify({
        type: "write_file",
        path: "demo-draft.md",
        content: `# Draft\n\nGoal: ${workspace.goal || "(not set)"}\n\nThis file was proposed by the DEMO coder after a handoff.\n`,
      }),
      "```",
    ].join("\n"),
  };
}

function questionFrom(prompt: string): string {
  const match = prompt.match(/^Question:\s*(.+)$/m);
  return match?.[1] || prompt;
}

function clip(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > 180 ? `${clean.slice(0, 177)}...` : clean;
}
