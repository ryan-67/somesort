export interface AcpCatalogEntry {
  id: string;
  name: string;
  role: "coder" | "automator" | "planner";
  command: string;
  args: string[];
  installHint: string;
}

/** Official local launch commands. Each agent owns its own sign-in. */
export const ACP_CATALOG: AcpCatalogEntry[] = [
  {
    id: "codex",
    name: "Codex",
    role: "coder",
    command: "npx",
    args: ["-y", "@agentclientprotocol/codex-acp"],
    installHint: "Uses the Codex ACP adapter. Codex signs in with its own ChatGPT or API login.",
  },
  {
    id: "claude-code",
    name: "Claude Code",
    role: "coder",
    command: "npx",
    args: ["-y", "@agentclientprotocol/claude-agent-acp"],
    installHint:
      "Uses the Claude Agent ACP adapter. Claude Code signs in through its own flow. somesort does not collect a Claude.ai login.",
  },
  {
    id: "gemini-cli",
    name: "Gemini CLI",
    role: "coder",
    command: "gemini",
    args: ["--acp"],
    installHint: "Requires the Gemini CLI on PATH. Gemini CLI owns Google sign-in.",
  },
  {
    id: "grok-build",
    name: "Grok Build",
    role: "coder",
    command: "grok",
    args: ["agent", "stdio"],
    installHint:
      "Grok Build can run as an ACP agent with `grok agent stdio`. This is separate from Grok Bot, which stays on the manual inbox.",
  },
];
