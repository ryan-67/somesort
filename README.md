# somesort

somesort is a universal hub for multiple AI agents from different products. The agents sit in one local window, share a workspace, and can communicate with each other. The goal is that they operate together from the roles and instructions you set, while you watch the work.

## Purpose

### The problem

People use different AI products for different jobs. One assistant may handle automation and workflows, ChatGPT may handle day-to-day questions, research, and analysis, and a coding agent may handle code. Those products do not share a workspace, and they do not talk to each other. The person has to moderate the workflow and the communication: brainstorm in one tool, copy the plan or prompt into another, then carry the result back. Existing agent connectors are often aimed at coding agents, or are awkward as the place where several agents work together.

### The point of somesort

somesort is a universal hub for multiple AI agents from different products. The goal is that the user does not have to moderate and manage the workflow or the communication between those agents. The agents communicate and interact on their own. The user sets up roles and instructions for each agent, and then the agents operate and function together.

The user saves a role and instructions for each agent. When an agent is prompted, it receives its role, its instructions, and the other agents' roles. After a reply, if the agent addresses another agent, somesort routes that message, attaches the shared workspace, and shows the exchange in the activity history. A collaboration stops after 4 agent-to-agent turns. The user can watch every conversation. File writes, commands, and sends still wait for approval. Manual inboxes still need the user to paste the reply.

### Why someone would use it

Use somesort so agents from different products can work in one place, and so the person is no longer the one carrying every message between them. You can see who said what to whom, and how much each AI has been used. Each product has its own plan and limits, so usage is shown per AI. Set each agent's role and instructions, then let the agents carry the work between themselves.

### How it fixes the problem

- A connected agent uses an official connection or a coding-agent adapter. If a product has no supported outside connection, somesort gives it a clearly labeled manual inbox.
- A shared workspace holds the goal, notes, decisions, and files. That workspace travels with a handoff or a consult, so the agents work from the same context.
- Each agent has a saved role and instructions. A prompt includes that role, those instructions, and the other agents' roles.
- After a reply, an agent can address another agent. somesort routes the message, attaches the shared workspace, and records it in the activity history. The chain stops after 4 agent-to-agent turns.
- The user can watch the hub. A file write, a command, or a send waits for approval.
- Conversations, workspace data, and credentials stay on the user's machine.

### Current limits

The user still starts the work by sending a message. Consult and Hand off remain available when the user wants to start an exchange directly. A collaboration started by an agent stops after 4 agent-to-agent turns.

`npm install` and `npm start` are the install path on Windows, macOS, and Linux. CI builds a Linux AppImage and `.deb`, a Windows installer, and a macOS disk image. Those packages are unsigned, and CI does not publish a release.

A file write, a command, or a send waits for approval. Manual inboxes still need the user to copy a message out and paste the reply back. somesort does not treat a manual inbox as an automatic agent.

Demo Planner and Demo Coder are local demo agents. They are labeled **DEMO** and are not signed-in products. Their replies are scripted. With their saved roles, one message to Demo Planner starts a short collaboration with Demo Coder. The user does not press Consult for each turn. The demo file write still waits for approval.

ChatGPT uses the official Sign in with ChatGPT flow. A real ChatGPT sign-in was completed on the local web app. ChatGPT showed Connected, replied `connected` to `Reply with the word connected.`, and usage showed 1 message sent, 417 tokens in and 5 out. During that test, a blank-page bug meant the OpenAI link had to be opened by hand. Continue with ChatGPT now opens the sign-in page. The completed sign-in happened before that button fix was retested. A later ChatGPT collaboration, after that sign-in, has not been retested here.

Codex, Claude Code, Gemini CLI, and Grok Build are coding-agent adapters. Each one owns its own sign-in. Those sign-ins have not been verified here.

Claude consumer chat and Grok Bot have no supported outside chat connection for this app. They stay on labeled manual inboxes. A real Claude or Grok Bot login has not been verified, because somesort does not sign in to those products.

## Screenshots

The screenshots below are from the running app in demo mode. Demo agents are local. They are not signed-in products.

![Starting window with readable agent marks, connection status, usage, and saved role](docs/screenshots/start.png)

![Demo Planner and Demo Coder finishing a collaboration from their saved roles](docs/screenshots/collaboration.png)

![Add agent dialog, including Grok Build](docs/screenshots/add-agent.png)

![A consult to Claude waiting for a pasted reply](docs/screenshots/manual-consult.png)

![All activity after the pasted Claude reply continued the thread](docs/screenshots/all-activity.png)

![Claude manual inbox](docs/screenshots/manual.png)

## Install and run

You need Node.js 22 or newer.

```bash
git clone https://github.com/ryan-67/somesort.git
cd somesort
npm install
npm start
```

`npm start` builds the app and opens the desktop window. This is the supported install from the GitHub repo on Windows, macOS, and Linux.

To try the same window in a browser:

```bash
npm run build
npm run web
```

Then open the printed local address, usually `http://127.0.0.1:7420`. If that port is already in use, somesort says so and stops. Start again with `SOMESORT_PORT` set to a free port.

On first launch, somesort creates a data folder at `~/.somesort`. Demo Planner and Demo Coder are already there, labeled **DEMO**. The empty conversation explains how to set roles, connect ChatGPT, and start a collaboration.

### Packaged desktop builds

A packaged build is optional. `npm start` remains the install path that works from a fresh clone.

```bash
npm run pack:linux
npm run pack:win
npm run pack:mac
```

`pack:linux` writes a Linux AppImage and `.deb` under `release/`. Run it on Linux. `pack:win` writes a Windows installer and needs Windows. `pack:mac` writes a macOS disk image and needs a Mac. Each command stops with a clear error if it is run on the wrong system. CI builds each package on the matching runner for pull requests and for pushes to `main`, and it does not publish a release. The packages are unsigned. The window and the packages use the somesort icon in `build/icon.png`.

## Roles and instructions

Select an agent. In the right panel, set **Role** and **Instructions**, then choose **Save role and instructions**. Those values stay on this machine.

When that agent is prompted, somesort includes its role, its instructions, and the other agents' roles. After a reply, if the agent addresses another agent, somesort routes the message, attaches the shared workspace, and shows the exchange in All activity. The chain stops after 4 agent-to-agent turns.

The user still starts the work with **Send**. **Consult** and **Hand off** stay available when you want to start an exchange yourself. A handoff or consult to ChatGPT stays blocked until ChatGPT is signed in, and somesort does not mark that exchange as delivered.

### Try a demo consult

1. Select **Demo Planner**.
2. Leave the composer action on **Consult**, choose **Demo Coder**, and ask `Which draft should we keep?`
3. The conversation shows the question going to Demo Coder and the answer coming back to Demo Planner. The handoff history records the consult and the workspace that traveled with it.

To consult or hand off to a manual inbox, choose Claude or Grok Bot instead. somesort prepares the outgoing message. Copy it into that product, paste the reply back, and the asking agent continues the thread.

### Try a demo collaboration

1. Select **Demo Planner**.
2. Check the saved role and instructions in the right panel. You can edit them and save.
3. Send `Plan a short draft for the shared goal.`
4. Demo Planner asks Demo Coder to write the draft. Demo Coder replies and sends the result back. The activity history shows both turns and the workspace that traveled with them.
5. Approve the request to write `demo-draft.md`.

The user starts that collaboration with one message. The demo agents continue it from their saved roles.

### Collaborate with ChatGPT

1. Select **ChatGPT** and choose **Continue with ChatGPT**. Finish the OpenAI sign-in. somesort does not ask for an API key.
2. Save a role and instructions for ChatGPT. Name the other agent that should take the next step, and use that agent's id in the instructions if you want a handoff.
3. Send one message. ChatGPT receives its role, its instructions, the other agents' roles, and the shared workspace.
4. If the reply addresses another agent, the turn appears in All activity. The chain stops after 4 agent-to-agent turns.
5. A file write, a command, or a send waits for approval.

This path uses the saved role and instructions. It has not been retested with a new ChatGPT sign-in in this change. The earlier verified sign-in is the one described above.

The sidebar shows whether each agent is demo, manual, connected, not signed in, or not connected, plus messages sent. Tokens appear only when a provider returns them.

## Connect each product

Open **Add agent**. The dialog lists ChatGPT, Codex, Claude Code, Gemini CLI, and Grok Build.

| Connection | Kind | What that means |
| --- | --- | --- |
| ChatGPT | Official | Sign in with ChatGPT, then the Responses API. A real sign-in was completed on the local web app. |
| Codex, Claude Code, Gemini CLI, Grok Build | Coding-agent adapter | Agent Client Protocol. Each agent signs in on its own. Not signed in here. |
| Claude chat, Grok Bot | Manual | No supported outside chat connection. Copy a message out and paste the reply back. |

### ChatGPT

Choose **Continue with ChatGPT**. somesort uses OpenAI's official Sign in with ChatGPT flow for open-source and local apps:

- browser sign-in with PKCE
- a loopback callback on `127.0.0.1`
- the Responses API at `https://api.openai.com/v1/responses`
- `store: false` and `stream: true`

Requests count against the ChatGPT plan you approve. somesort does not open or scrape chatgpt.com, and it does not ask for an API key. Plan usage works only when the sign-in grants `chatgpt.tokens.use.direct`.

A real ChatGPT sign-in was completed on the local web app. ChatGPT showed Connected and answered the test message. Usage recorded the provider token counts from that reply. Sending a message before sign-in stays blocked and tells you to choose **Continue with ChatGPT**. The unsent text stays in the composer. Continue with ChatGPT opens the OpenAI sign-in page. If sign-in fails, ChatGPT shows the error and stays disconnected. After sign-in, a message includes the saved role and instructions. An agent-to-agent turn appears in All activity. A file write still waits for approval.

### Coding agents

Each coding agent owns its own sign-in. somesort launches it over the [Agent Client Protocol](https://agentclientprotocol.com/) and asks you before a tool call with side effects.

| Agent | What somesort launches | What you install |
| --- | --- | --- |
| Codex | `npx -y @agentclientprotocol/codex-acp` | Node.js. Codex signs in with its own ChatGPT or API login. |
| Claude Code | `npx -y @agentclientprotocol/claude-agent-acp` | Node.js. Claude Code signs in through its own flow. somesort does not collect a Claude.ai login. |
| Gemini CLI | `gemini --acp` | [Gemini CLI](https://geminicli.com/) on your `PATH`. Gemini CLI owns Google sign-in. |
| Grok Build | `grok agent stdio` | The Grok Build CLI, already signed in with `grok login`. This is separate from Grok Bot. |

If the launch command is missing, somesort says the agent is disconnected and names the command. Codex ACP 2.16.1 and Claude Agent ACP 0.118.1 both answered an ACP `initialize` request in this environment. Neither was signed in, and no prompt was sent to a real model. Gemini CLI and Grok Build were not installed here. Those coding-agent logins have not been verified.

### Manual inboxes

Claude consumer chat and Grok Bot do not offer a supported outside chat integration for this app.

- Anthropic does not permit a third-party app to offer Claude.ai login or to drive a consumer Claude session. Claude Platform OAuth is for Claude API organizations, not consumer chat. Claude Code remains available separately as a coding agent that signs in through its own flow.
- Grok Bot can call out to MCP tools and can open a deep link that fills the message box. That deep link does not send the message or return the reply. There is still no supported chat API for a third-party desktop app.

somesort therefore gives each of those products a **Manual** inbox. Copy the prepared message into the product yourself, then paste the reply back. For Grok Bot, **Open in Grok Bot** uses the official deep link to fill the message. You still send it yourself. somesort does not drive those websites or a logged-in browser session.

## Shared workspace and approvals

The shared workspace holds the goal, notes, decisions, and files. Agents can read it and add notes or decisions. Each agent also has a saved role and instructions. A file write, a command, or a send waits for **Approve** or **Deny**. An agent-to-agent message is routed with the shared workspace and stops after 4 turns.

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

CI runs the same checks on pull requests and on pushes to `main`, then builds the Linux, Windows, and macOS packages without publishing a release. A push to a pull request branch does not start a second copy of those jobs.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT. See [LICENSE](LICENSE).
