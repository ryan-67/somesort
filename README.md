# somesort

somesort is a local desktop window where agents from different AI products can share one workspace, hand work to each other, and leave a history you can watch.

## Why

Using several AI products usually means copying messages by hand. One assistant may be better at planning, another at research, and a coding agent at changing files. somesort keeps those agents in one place. A handoff carries the shared goal, notes, decisions, and files, so the next agent does not start from a pasted prompt.

## Screenshots

The screenshots below are from the running app in demo mode. Demo agents are local. They are not signed-in products.

![Starting window with the agent sidebar, conversation, and shared workspace](docs/screenshots/start.png)

![A demo handoff waiting for approval](docs/screenshots/approval.png)

![Handoff history, shared workspace, and per-agent usage after the demo handoff](docs/screenshots/handoff.png)

![Claude manual inbox](docs/screenshots/manual.png)

## Install and run

You need Node.js 22 or newer.

```bash
git clone https://github.com/ryan-67/somesort.git
cd somesort
npm install
npm start
```

`npm start` builds the app and opens the desktop window.

To try the same window in a browser:

```bash
npm run build
npm run web
```

Then open the printed local address, usually `http://127.0.0.1:7420`.

On first launch, somesort creates a data folder at `~/.somesort`. Demo Planner and Demo Coder are already there, labeled **DEMO**.

### Try a demo handoff

1. Select **Demo Planner**.
2. Send `Plan a short draft for the shared goal.`
3. Approve the handoff to Demo Coder.
4. Approve the request to write `demo-draft.md`.

The conversation shows who said what to whom. The right panel shows the shared workspace, the handoff, and usage counts.

## Add agents

Open **Add agent**.

### ChatGPT

Choose **Continue with ChatGPT**. somesort uses OpenAI's official Sign in with ChatGPT flow for open-source and local apps:

- browser sign-in with PKCE
- a loopback callback on `127.0.0.1`
- the Responses API at `https://api.openai.com/v1/responses`
- `store: false` and `stream: true`

Requests count against the ChatGPT plan you approve. somesort does not open or scrape chatgpt.com, and it does not ask for an API key. Plan usage works only when the sign-in grants `chatgpt.tokens.use.direct`.

This environment did not complete a real ChatGPT sign-in. The authorization request, token handling, and Responses client are implemented against the official interface. Demo mode is the path that was exercised end to end here.

### Coding agents

Each coding agent owns its own sign-in. somesort launches it over the [Agent Client Protocol](https://agentclientprotocol.com/) and asks you before a tool call with side effects.

| Agent | What somesort launches | What you install |
| --- | --- | --- |
| Codex | `npx -y @agentclientprotocol/codex-acp` | Node.js. Codex signs in with its own ChatGPT or API login. |
| Claude Code | `npx -y @agentclientprotocol/claude-agent-acp` | Node.js. Claude Code signs in through its own flow. somesort does not collect a Claude.ai login. |
| Gemini CLI | `gemini --acp` | [Gemini CLI](https://geminicli.com/) on your `PATH`. Gemini CLI owns Google sign-in. |
| Grok Build | `grok agent stdio` | The Grok Build CLI, already signed in with `grok login`. This is separate from Grok Bot. |

These adapters were not signed in during development. A local fake ACP agent covers the protocol client in tests.

### Manual inboxes

Claude consumer chat and Grok Bot do not offer a supported outside chat integration for this app.

- Anthropic does not permit a third-party app to offer Claude.ai login or to drive a consumer Claude session.
- Grok Bot can call out to MCP tools. It does not publish an inbound chat API that a desktop app can use to send and receive Bot conversations.

somesort therefore gives each of those products a **Manual** inbox. Copy the prepared message into the product yourself, then paste the reply back. somesort does not open or drive those websites.

## Shared workspace and approvals

The shared workspace holds the goal, notes, decisions, and files. Agents can read it and add notes or decisions. A file write, a command, a send, or an agent-to-agent handoff waits for **Approve** or **Deny**.

Usage shows only what can be measured:

- messages sent
- tokens, when the provider returns them
- plan-limit or rate-limit errors, when the provider returns them

If a provider does not report tokens, somesort says so. It does not invent a remaining quota.

## Privacy

Conversations, the shared workspace, and credentials stay on your machine under `~/.somesort`. Credential files are written with owner-only permissions. Do not commit that folder. somesort does not include a hosted backend.

## Development

```bash
npm test
npm run typecheck
npm run secret-scan
npm run build
```

CI runs the same checks.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT. See [LICENSE](LICENSE).
