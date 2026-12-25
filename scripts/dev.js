import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import electronPath from "electron";
import { createServer } from "vite";
const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const vite = await createServer({
  configFile: path.join(projectRoot, "frontend", "vite.config.js"),
  configLoader: "runner",
  server: { host: "127.0.0.1", port: 5173, strictPort: false },
});
await vite.listen();
const address = vite.httpServer.address();
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
env.VITE_DEV_SERVER_URL = `http://127.0.0.1:${address.port}`;
vite.printUrls();
const child = spawn(electronPath, [".", "--enable-logging"], {
  cwd: projectRoot,
  env,
  stdio: "inherit",
});
let closing = false;
const close = async (code = 0) => {
  if (closing) return;
  closing = true;
  await vite.close();
  process.exit(code);
};
child.on("error", (error) => {
  console.error("Não foi possível iniciar o Electron:", error);
  close(1);
});
child.on("exit", (code) => {
  if (code) console.error("Electron finalizou com código:", code);
  close(code ?? 0);
});
process.on("SIGINT", () => {
  child.kill("SIGINT");
  close(0);
});
process.on("SIGTERM", () => {
  child.kill("SIGTERM");
  close(0);
});
