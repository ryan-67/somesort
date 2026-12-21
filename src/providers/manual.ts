import type { Agent } from "../core/types.js";

export function manualAgents(): Agent[] {
  return [
    {
      id: "manual-claude",
      name: "Claude",
      role: "manual",
      assignment: "Manual inbox",
      instructions:
        "This product is a manual inbox. somesort prepares the outgoing message. The user copies it into the product and pastes the reply back.",
      provider: "manual",
      badge: "Manual",
      connection: "manual",
      manualProduct: "claude",
      detail:
        "Claude consumer chat has no supported outside integration for this app. Paste messages in and copy replies out. somesort does not open or drive claude.ai.",
    },
    {
      id: "manual-grok-bot",
      name: "Grok Bot",
      role: "manual",
      assignment: "Manual inbox",
      instructions:
        "This product is a manual inbox. somesort prepares the outgoing message. The user copies it into the product and pastes the reply back.",
      provider: "manual",
      badge: "Manual",
      connection: "manual",
      manualProduct: "grok-bot",
      detail:
        "Grok Bot has no supported inbound chat API for a third-party desktop app. Paste messages in and copy replies out. somesort does not open or drive the Grok Bot website.",
    },
  ];
}

/** Official Grok Bot deep link. It fills the message box and does not send. */
export function grokBotPromptLink(text: string): string {
  const clipped = text.trim().slice(0, 1000);
  return `grokbot://app/v1/prompt?text=${encodeURIComponent(clipped)}`;
}

export function compactWorkspace(workspace: {
  goal: string;
  notes: Array<{ author: string; text: string }>;
  decisions: Array<{ author: string; text: string }>;
  files: Array<{ path: string }>;
}): string {
  const notes = workspace.notes.length
    ? workspace.notes.map((note) => `- ${note.author}: ${note.text}`).join("\n")
    : "- none";
  const decisions = workspace.decisions.length
    ? workspace.decisions.map((decision) => `- ${decision.author}: ${decision.text}`).join("\n")
    : "- none";
  const files = workspace.files.length ? workspace.files.map((file) => `- ${file.path}`).join("\n") : "- none";
  return [`Goal: ${workspace.goal || "(not set)"}`, "Notes:", notes, "Decisions:", decisions, "Files:", files].join("\n");
}

export function manualOutboundText(agent: Agent, prompt: string): string {
  return [
    `Message for ${agent.name} (manual inbox):`,
    "",
    prompt.trim(),
    "",
    `Copy this into ${agent.name}, then paste the reply back into somesort.`,
  ].join("\n");
}
