#!/usr/bin/env node
/**
 * Local fake ACP agent for tests. It is not a real AI product.
 * Speaks enough of the Agent Client Protocol to cover initialize, session, prompt,
 * and a permission request.
 */
import readline from "node:readline";

const rl = readline.createInterface({ input: process.stdin });
let sessionId = "sess_fake";

function send(message) {
  process.stdout.write(JSON.stringify(message) + "\n");
}

rl.on("line", (line) => {
  if (!line.trim()) return;
  const message = JSON.parse(line);
  if (message.method === "initialize") {
    send({
      jsonrpc: "2.0",
      id: message.id,
      result: {
        protocolVersion: 1,
        agentCapabilities: { loadSession: false },
        agentInfo: { name: "fake-acp", title: "Fake ACP", version: "0.0.1" },
        authMethods: [],
      },
    });
    return;
  }
  if (message.method === "session/new") {
    send({ jsonrpc: "2.0", id: message.id, result: { sessionId } });
    return;
  }
  if (message.method === "session/prompt") {
    send({
      jsonrpc: "2.0",
      method: "session/update",
      params: {
        sessionId,
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "Fake ACP agent received the prompt." },
        },
      },
    });
    send({
      jsonrpc: "2.0",
      id: message.id,
      result: { stopReason: "end_turn", usage: { inputTokens: 3, outputTokens: 5 } },
    });
    return;
  }
  if (message.id !== undefined) {
    send({ jsonrpc: "2.0", id: message.id, result: {} });
  }
});
