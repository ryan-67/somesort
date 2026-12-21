import type { Agent } from "./types.js";

export const COLLABORATION_HOP_LIMIT = 4;
export const ROLE_LIMIT = 80;
export const INSTRUCTIONS_LIMIT = 2000;

export function defaultProfile(agent: Pick<Agent, "id" | "name" | "role" | "provider">): {
  assignment: string;
  instructions: string;
} {
  if (agent.id === "demo-planner") {
    return {
      assignment: "Planner",
      instructions:
        "Plan the work from the shared goal. Then ask Demo Coder to write the draft. When Demo Coder reports back, summarize the result for the user and stop.",
    };
  }
  if (agent.id === "demo-coder") {
    return {
      assignment: "Coder",
      instructions:
        "When you receive a handoff, write a short draft from the shared workspace. Ask to save demo-draft.md, then send the result back to Demo Planner.",
    };
  }
  if (agent.provider === "manual") {
    return {
      assignment: "Manual inbox",
      instructions:
        "This product is a manual inbox. somesort prepares the outgoing message. The user copies it into the product and pastes the reply back.",
    };
  }
  if (agent.role === "coder" || agent.provider === "acp") {
    return {
      assignment: "Coder",
      instructions: "Do the coding work you are given. Use the shared workspace. Ask another agent when their role fits the next step.",
    };
  }
  if (agent.role === "automator") {
    return {
      assignment: "Automator",
      instructions: "Carry out the workflow you are given. Use the shared workspace. Ask another agent when their role fits the next step.",
    };
  }
  return {
    assignment: "Planner",
      instructions:
        "Plan the work from the shared goal. Ask another agent when their role fits the next step. A file write, a command, or a send waits for the user to approve it.",
  };
}

export function withProfile(agent: Agent): Agent {
  const fallback = defaultProfile(agent);
  return {
    ...agent,
    assignment: agent.assignment?.trim() || fallback.assignment,
    instructions: agent.instructions?.trim() || fallback.instructions,
  };
}

export function cleanProfile(assignment: string, instructions: string): { assignment: string; instructions: string } {
  const role = assignment.trim().slice(0, ROLE_LIMIT);
  const text = instructions.trim().slice(0, INSTRUCTIONS_LIMIT);
  if (!role) throw new Error("Save a role for this agent.");
  if (!text) throw new Error("Save instructions for this agent.");
  return { assignment: role, instructions: text };
}

export function agentBriefing(agent: Agent, agents: Agent[]): string {
  const others = agents.filter((item) => item.id !== agent.id);
  return [
    `Your role: ${agent.assignment}`,
    `Your instructions: ${agent.instructions}`,
    "Other agents and their roles:",
    ...(others.length
      ? others.map((item) => `- ${item.id}: ${item.name}, role ${item.assignment}`)
      : ["- (none yet)"]),
    "If the next step belongs to another agent, address that agent with a handoff directive and that agent's id. somesort will route the message, attach the shared workspace, and show the turn in All activity.",
  ].join("\n");
}
