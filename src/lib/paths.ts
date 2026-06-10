import path from "node:path";

export const appRoot = process.cwd();
export const dataDir = path.join(appRoot, "data");
export const logsDir = path.join(dataDir, "logs");
export const dbPath = path.join(dataDir, "codex-queue.db");
