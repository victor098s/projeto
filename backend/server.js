import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool, verifyConnection, closeDatabase } from "./config/database.js";
import { createHttpApp } from "./app.js";
import { createAppController } from "./controllers/appController.js";
import { migrateVehiclePhotosFromDisk } from "./models/appModel.js";

const here = path.dirname(fileURLToPath(import.meta.url));
// Render define PORT automaticamente e exige escuta em 0.0.0.0.
const port = Number(process.env.PORT || process.env.API_PORT || 3333);
const host =
  process.env.API_HOST || (process.env.PORT ? "0.0.0.0" : "127.0.0.1");
const isLocalHost = host === "127.0.0.1" || host === "localhost";

async function runMigrations() {
  await pool.query(
    fs.readFileSync(path.join(here, "database/schema.sql"), "utf8"),
  );
  const migrationsDir = path.join(here, "database/migrations");
  if (fs.existsSync(migrationsDir)) {
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();
    for (const file of files) {
      await pool.query(fs.readFileSync(path.join(migrationsDir, file), "utf8"));
    }
  }
}

async function start() {
  if (!isLocalHost && !process.env.API_AUTH_TOKEN?.trim()) {
    throw new Error(
      "Defina API_AUTH_TOKEN antes de expor a API fora da máquina local.",
    );
  }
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
