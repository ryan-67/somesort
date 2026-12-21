import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Engine } from "./engine.js";

const uiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../dist");

export async function startServer(options: {
  port: number;
  openBrowser?: (url: string) => Promise<void>;
}): Promise<{ port: number; close: () => void }> {
  const engine = new Engine();
  await engine.init();

  const server = createServer((req, res) => {
    void handle(engine, req, res, options.openBrowser).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : "Request failed.";
      json(res, 400, { error: message });
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", (error: NodeJS.ErrnoException) => {
      if (error.code === "EADDRINUSE") {
        reject(
          new Error(
            `Port ${options.port} is already in use. Close the other somesort window, or start again with SOMESORT_PORT set to a free port.`,
          ),
        );
        return;
      }
      reject(error);
    });
    server.listen(options.port, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : options.port;
  return { port, close: () => server.close() };
}

async function handle(
  engine: Engine,
  req: IncomingMessage,
  res: ServerResponse,
  openBrowser?: (url: string) => Promise<void>,
): Promise<void> {
  const url = new URL(req.url || "/", "http://127.0.0.1");

  if (url.pathname === "/api/events") {
    res.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
      connection: "keep-alive",
    });
    const send = () => res.write(`data: ${JSON.stringify(engine.snapshot())}\n\n`);
    send();
    const unsubscribe = engine.subscribe(() => send());
    req.on("close", unsubscribe);
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/state") {
    json(res, 200, engine.snapshot());
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/catalog") {
    json(res, 200, await engine.catalog());
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/message") {
    const body = await readJson(req);
    json(res, 200, await engine.sendUserMessage(String(body.agentId), String(body.text || "")));
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/manual-reply") {
    const body = await readJson(req);
    json(res, 200, await engine.pasteManualReply(String(body.agentId), String(body.text || "")));
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/consult") {
    const body = await readJson(req);
    json(
      res,
      200,
      await engine.consult({
        fromId: String(body.fromId),
        toId: String(body.toId),
        question: String(body.question || ""),
      }),
    );
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/agents/connect") {
    const body = await readJson(req);
    json(res, 200, await engine.connectAgent(String(body.agentId || "")));
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/manual/open") {
    const body = await readJson(req);
    json(
      res,
      200,
      await engine.openManualTarget(String(body.agentId || ""), String(body.text || ""), async (target) => {
        if (openBrowser) await openBrowser(target);
      }),
    );
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/handoff") {
    const body = await readJson(req);
    json(
      res,
      200,
      await engine.requestHandoff({
        fromId: String(body.fromId),
        toId: String(body.toId),
        task: String(body.task || ""),
        initiatedBy: "user",
      }),
    );
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/approval") {
    const body = await readJson(req);
    const decision = body.decision === "denied" ? "denied" : "approved";
    json(res, 200, await engine.decide(String(body.id), decision));
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/goal") {
    const body = await readJson(req);
    json(res, 200, await engine.setGoal(String(body.goal || "")));
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/note") {
    const body = await readJson(req);
    json(res, 200, await engine.addUserNote(String(body.text || "")));
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/agents/profile") {
    const body = await readJson(req);
    json(
      res,
      200,
      await engine.saveAgentProfile(String(body.agentId || ""), String(body.assignment || ""), String(body.instructions || "")),
    );
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/agents/acp") {
    const body = await readJson(req);
    json(res, 200, await engine.addAcpAgent(String(body.catalogId || "")));
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/chatgpt/signin") {
    const result = await engine.startChatGPTSignIn(async () => {
      // The app window opens the returned sign-in link.
    });
    json(res, 200, result);
    return;
  }

  await serveUi(url.pathname, res);
}

async function serveUi(pathname: string, res: ServerResponse): Promise<void> {
  const relative = pathname === "/" ? "/index.html" : pathname;
  const file = path.normalize(path.join(uiRoot, relative));
  if (!file.startsWith(uiRoot)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }
  try {
    const data = await readFile(file);
    res.writeHead(200, { "content-type": contentType(file) });
    res.end(data);
  } catch {
    try {
      const data = await readFile(path.join(uiRoot, "index.html"));
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(data);
    } catch {
      res.writeHead(503, { "content-type": "text/plain" });
      res.end("UI is not built yet. Run npm run build:ui.");
    }
  }
}

function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk));
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
}

function contentType(file: string): string {
  if (file.endsWith(".html")) return "text/html; charset=utf-8";
  if (file.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (file.endsWith(".css")) return "text/css; charset=utf-8";
  if (file.endsWith(".svg")) return "image/svg+xml";
  if (file.endsWith(".png")) return "image/png";
  return "application/octet-stream";
}
