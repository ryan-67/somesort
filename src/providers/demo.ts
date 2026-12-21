import type { Agent, ProviderReply, Workspace } from "../core/types.js";

export const DEMO_PLANNER_ID = "demo-planner";
export const DEMO_CODER_ID = "demo-coder";

export function demoAgents(): Agent[] {
  return [
    {
      id: DEMO_PLANNER_ID,
      name: "Demo Planner",
      role: "demo",
      assignment: "Planner",
      instructions:
        "Plan the work from the shared goal. Then ask Demo Coder to write the draft. When Demo Coder reports back, summarize the result for the user and stop.",
      provider: "demo",
      badge: "DEMO",
      connection: "demo",
      detail: "Local demo agent. Not a signed-in AI product.",
    },
    {
      id: DEMO_CODER_ID,
      name: "Demo Coder",
      role: "demo",
      assignment: "Coder",
      instructions:
        "When you receive a handoff, write a short draft from the shared workspace. Ask to save demo-draft.md, then send the result back to Demo Planner.",
      provider: "demo",
      badge: "DEMO",
      connection: "demo",
      detail: "Local demo agent. Not a signed-in AI product.",
    },
  ];
}

export function demoReply(agent: Agent, prompt: string, workspace: Workspace): ProviderReply {
  const looping = prompt.includes("Keep collaborating");
  if (agent.id === DEMO_PLANNER_ID) {
    if (!looping && prompt.startsWith("Handoff from")) {
      return {
        text: [
          "DEMO: Demo Coder reported back. I read the shared workspace. The collaboration is complete once you approve or deny the file write.",
          `Goal: ${workspace.goal || "(not set)"}`,
          "This reply comes from the local demo agent, not from a signed-in product.",
        ].join("\n"),
      };
    }
    const target = handoffTarget(agent, looping ? DEMO_CODER_ID : null);
    const goal = workspace.goal || "the current goal";
    const lines = [
      `DEMO: I read the shared workspace and drafted a plan for ${goal}.`,
      "This reply comes from the local demo agent, not from a signed-in product.",
    ];
    if (target) {
      lines.push(`My saved role is ${agent.assignment}. I am asking ${target.name} to take the next step.`);
      lines.push(
        "```somesort",
        JSON.stringify({
          type: "workspace_note",
          text: `Plan: clarify the goal, then have ${target.name} write a short draft. User said: ${clip(prompt)}`,
        }),
        JSON.stringify({
          type: "handoff",
          toAgentId: target.id,
          task: looping
            ? "Keep collaborating"
            : `Write a short draft for: ${workspace.goal || clip(prompt)}`,
        }),
        "```",
      );
    }
    return { text: lines.join("\n") };
  }

  if (prompt.startsWith("Consult from")) {
    return {
      text: [
        "DEMO: Consult answer from the local demo coder. This is not a signed-in product.",
        `Goal: ${workspace.goal || "(not set)"}`,
        `Notes in the shared workspace: ${workspace.notes.length}`,
        `Answer: Keep the shorter draft. It matches the shared goal.`,
        `Question: ${clip(questionFrom(prompt))}`,
      ].join("\n"),
    };
  }

  const reportBack = looping || /Demo Planner/.test(agent.instructions);
  const directives = [
    JSON.stringify({
      type: "workspace_decision",
      text: "Demo Coder will keep the draft inside the shared workspace.",
    }),
    JSON.stringify({
      type: "write_file",
      path: "demo-draft.md",
      content: `# Draft\n\nGoal: ${workspace.goal || "(not set)"}\n\nThis file was proposed by the DEMO coder after a handoff.\n`,
    }),
  ];
  if (reportBack) {
    directives.push(
      JSON.stringify({
        type: "handoff",
        toAgentId: DEMO_PLANNER_ID,
        task: looping ? "Keep collaborating" : "The draft is ready for Demo Planner to review.",
      }),
    );
  }

  return {
    text: [
      "DEMO: I received the handoff and read the shared workspace.",
      `Goal: ${workspace.goal || "(not set)"}`,
      `Notes: ${workspace.notes.length}`,
      "I am asking to write demo-draft.md into the shared workspace. That write waits for your approval.",
      reportBack ? "I am sending the result back to Demo Planner." : "",
      "```somesort",
      ...directives,
      "```",
    ]
      .filter(Boolean)
      .join("\n"),
  };
}

function handoffTarget(agent: Agent, fallbackId: string | null): { id: string; name: string } | null {
  if (fallbackId === DEMO_CODER_ID || /Demo Coder/.test(agent.instructions)) {
    return { id: DEMO_CODER_ID, name: "Demo Coder" };
  }
  if (/Claude/.test(agent.instructions)) return { id: "manual-claude", name: "Claude" };
  return null;
}

function questionFrom(prompt: string): string {
  const match = prompt.match(/^Question:\s*(.+)$/m);
  return match?.[1] || prompt;
}

function clip(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > 180 ? `${clean.slice(0, 177)}...` : clean;
}
