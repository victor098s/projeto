import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { verifyConnection, closeDatabase, runDatabaseScript } from "./config/database.js";
import { createHttpApp } from "./app.js";
import { createAppController } from "./controllers/appController.js";
import { migrateVehiclePhotosFromDisk } from "./models/appModel.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || process.env.API_PORT || 3333);
const host = process.env.API_HOST || "0.0.0.0";

async function runMigrations() {
  runDatabaseScript(
    fs.readFileSync(path.join(here, "database/schema.sql"), "utf8"),
  );
}

async function start() {
  await verifyConnection();
  await runMigrations();

  const storageRoot = path.join(here, "storage");
  for (const dir of ["imagens/veiculos", "documentos", "backups"])
    fs.mkdirSync(path.join(storageRoot, dir), { recursive: true });
  await migrateVehiclePhotosFromDisk(storageRoot);
  const app = createHttpApp(createAppController(storageRoot));
  const server = app.listen(port, host, () => {
    console.log(`Oficina JR API HTTP ativa em http://${host}:${port}`);
  });

  const shutdown = async () => {
    server.close();
    await closeDatabase();
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

start().catch((err) => {
  console.error("Falha ao iniciar servidor HTTP Oficina JR:", err);
  process.exit(1);
});
