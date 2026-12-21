import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import readline from "node:readline";
import type { ProviderReply, ProviderUsageReport } from "../core/types.js";

export interface AcpPermissionRequest {
  sessionId: string;
  toolCall: Record<string, unknown>;
  options: Array<{ optionId: string; name: string; kind?: string }>;
}

export interface AcpClientOptions {
  command: string;
  args: string[];
  cwd: string;
  onPermission: (request: AcpPermissionRequest) => Promise<"approved" | "denied">;
  onText?: (chunk: string) => void;
}

interface Pending {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
}

export class AcpClient {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private nextId = 1;
  private pending = new Map<number, Pending>();
  private sessionId: string | null = null;
  private text = "";
  private usage: ProviderUsageReport | undefined;
  private authMethods: Array<{ id: string; name?: string }> = [];

  constructor(private readonly options: AcpClientOptions) {}

  async start(): Promise<{ authMethods: Array<{ id: string; name?: string }> }> {
    this.proc = spawn(this.options.command, this.options.args, {
      cwd: this.options.cwd,
      stdio: ["pipe", "pipe", "pipe"],
      env: process.env,
    });
    const rl = readline.createInterface({ input: this.proc.stdout });
    rl.on("line", (line) => this.onLine(line));
    this.proc.stderr.on("data", () => {
      // Agent diagnostics stay off the conversation. They may contain local paths.
    });
    this.proc.on("exit", (code) => {
      const error = new Error(`ACP agent exited (${code ?? "unknown"}).`);
      for (const pending of this.pending.values()) pending.reject(error);
      this.pending.clear();
    });

    const init = (await this.request("initialize", {
      protocolVersion: 1,
      clientCapabilities: {
        fs: { readTextFile: false, writeTextFile: false },
        terminal: false,
      },
      clientInfo: { name: "somesort", title: "somesort", version: "0.1.0" },
    })) as { authMethods?: Array<{ id: string; name?: string }> };

    this.authMethods = init.authMethods ?? [];
    return { authMethods: this.authMethods };
  }

  async authenticate(methodId: string): Promise<void> {
    await this.request("authenticate", { methodId });
  }

  async ensureSession(): Promise<string> {
    if (this.sessionId) return this.sessionId;
    const created = (await this.request("session/new", {
      cwd: this.options.cwd,
      mcpServers: [],
    })) as { sessionId: string };
    this.sessionId = created.sessionId;
    return this.sessionId;
  }

  async prompt(text: string): Promise<ProviderReply> {
    const sessionId = await this.ensureSession();
    this.text = "";
    this.usage = undefined;
    const result = (await this.request("session/prompt", {
      sessionId,
      prompt: [{ type: "text", text }],
    })) as { stopReason?: string; usage?: Record<string, unknown> };
    const usage = this.usage ?? readUsage(result?.usage);
    return { text: this.text.trim(), usage };
  }

  close(): void {
    this.proc?.kill();
    this.proc = null;
  }

  private onLine(line: string): void {
    if (!line.trim()) return;
    let message: {
      id?: number;
      method?: string;
      params?: Record<string, unknown>;
      result?: unknown;
      error?: { message?: string };
    };
    try {
      message = JSON.parse(line) as typeof message;
    } catch {
      return;
    }

    if (message.method === "session/update") {
      this.onUpdate(message.params);
      return;
    }

    if (message.method === "session/request_permission" && message.id !== undefined) {
      void this.handlePermission(message.id, message.params);
      return;
    }

    if (message.method && message.id !== undefined) {
      // Unsupported client method. Refuse rather than performing a side effect.
      this.respond(message.id, undefined, {
        code: -32601,
        message: `somesort does not allow ${message.method} without an approval path.`,
      });
      return;
    }

    if (message.id !== undefined && this.pending.has(message.id)) {
      const pending = this.pending.get(message.id)!;
      this.pending.delete(message.id);
      if (message.error) pending.reject(new Error(message.error.message || "ACP request failed."));
      else pending.resolve(message.result);
    }
  }

  private onUpdate(params: Record<string, unknown> | undefined): void {
    const update = params?.update as Record<string, unknown> | undefined;
    if (!update) return;
    if (update.sessionUpdate === "agent_message_chunk") {
      const content = update.content as { text?: string } | undefined;
      if (content?.text) {
        this.text += content.text;
        this.options.onText?.(content.text);
      }
    }
    if (update.sessionUpdate === "usage_update") {
      // usage_update reports context-window fill, which is not a billable token total.
      // Keep provider token counts only when a prompt result returns them.
    }
  }

  private async handlePermission(id: number, params: Record<string, unknown> | undefined): Promise<void> {
    const options = Array.isArray(params?.options)
      ? (params!.options as Array<{ optionId: string; name: string; kind?: string }>)
      : [];
    const decision = await this.options.onPermission({
      sessionId: String(params?.sessionId || ""),
      toolCall: (params?.toolCall as Record<string, unknown>) || {},
      options,
    });
    if (decision === "denied") {
      this.respond(id, { outcome: { outcome: "cancelled" } });
      return;
    }
    const allow =
      options.find((option) => option.kind === "allow_once" || option.kind === "allow_always") ||
      options[0];
    if (!allow) {
      this.respond(id, { outcome: { outcome: "cancelled" } });
      return;
    }
    this.respond(id, { outcome: { outcome: "selected", optionId: allow.optionId } });
  }

  private request(method: string, params: unknown): Promise<unknown> {
    if (!this.proc) return Promise.reject(new Error("ACP agent is not running."));
    const id = this.nextId++;
    const payload = JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n";
    this.proc.stdin.write(payload);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${method} timed out.`));
      }, 120_000);
      this.pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
    });
  }

  private respond(id: number, result?: unknown, error?: { code: number; message: string }): void {
    if (!this.proc) return;
    const message = error
      ? { jsonrpc: "2.0", id, error }
      : { jsonrpc: "2.0", id, result };
    this.proc.stdin.write(JSON.stringify(message) + "\n");
  }
}

function readUsage(usage: Record<string, unknown> | undefined): ProviderUsageReport | undefined {
  if (!usage) return undefined;
  const report: ProviderUsageReport = {};
  if (typeof usage.inputTokens === "number") report.inputTokens = usage.inputTokens;
  if (typeof usage.outputTokens === "number") report.outputTokens = usage.outputTokens;
  if (typeof usage.input_tokens === "number") report.inputTokens = usage.input_tokens;
  if (typeof usage.output_tokens === "number") report.outputTokens = usage.output_tokens;
  return report.inputTokens === undefined && report.outputTokens === undefined ? undefined : report;
}
