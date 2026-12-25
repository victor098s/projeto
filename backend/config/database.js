import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

dotenv.config({
  path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.env"),
});

const { Pool } = pg;

const dbVars = ["DB_HOST", "DB_PORT", "DB_USER", "DB_PASSWORD", "DB_NAME"];
const hasDbVars = dbVars.every((key) => process.env[key]);
const connectionString = process.env.DATABASE_URL?.trim();

if (!hasDbVars && !connectionString) {
  throw new Error(
    "Variáveis do banco ausentes. Configure DB_HOST, DB_PORT, DB_USER, DB_PASSWORD e DB_NAME ou DATABASE_URL em backend/.env.",
  );
}

const host = process.env.DB_HOST || "";
const sslFlag = String(process.env.DB_SSL || "")
  .trim()
  .toLowerCase();
const isLocal = hasDbVars
  ? ["127.0.0.1", "localhost", "::1"].includes(host)
  : /@(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?\//i.test(connectionString);

const poolConfig = hasDbVars
  ? {
      host,
      port: Number(process.env.DB_PORT),
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
    }
  : { connectionString };

// Neon e outros bancos em nuvem exigem SSL. Por padrão, ativa em hosts remotos.
if (sslFlag === "true" || (sslFlag !== "false" && !isLocal)) {
  poolConfig.ssl = { rejectUnauthorized: false };
}

export const pool = new Pool({
  ...poolConfig,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
});

pool.on("error", (error) => {
  console.error("Erro em conexão PostgreSQL ociosa:", error.message);
});

export async function verifyConnection() {
  const client = await pool.connect();

  try {
    await client.query("SELECT 1");
    console.log("PostgreSQL conectado com sucesso!");
  } finally {
    client.release();
  }
}

export async function closeDatabase() {
  await pool.end();
}
