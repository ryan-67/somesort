import type { Agent } from "../core/types.js";

export function manualAgents(): Agent[] {
  return [
    {
      id: "manual-claude",
      name: "Claude",
      role: "manual",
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

export function manualOutboundText(agent: Agent, prompt: string): string {
  return [
    `Message for ${agent.name} (manual inbox):`,
    "",
    prompt,
    "",
    "Copy this into the product yourself, then paste the reply back into somesort.",
  ].join("\n");
}
