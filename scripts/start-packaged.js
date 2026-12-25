import { spawn } from "node:child_process";
import electronPath from "electron";

const childEnv = { ...process.env };
delete childEnv.ELECTRON_RUN_AS_NODE;

const child = spawn(electronPath, ["."], {
  cwd: process.cwd(),
  env: childEnv,
  stdio: "inherit",
});

child.on("error", (error) => {
  console.error("Não foi possível iniciar o Electron:", error);
  process.exitCode = 1;
});

child.on("exit", (code) => {
  process.exitCode = code ?? 0;
});
