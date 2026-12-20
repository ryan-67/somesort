import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Engine } from "../src/server/engine.js";

export async function withEngine(): Promise<{ engine: Engine; cleanup: () => Promise<void> }> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "somesort-"));
  process.env.SOMESORT_HOME = dir;
  const engine = new Engine();
  await engine.init();
  return {
    engine,
    cleanup: async () => {
      await rm(dir, { recursive: true, force: true });
    },
  };
}
