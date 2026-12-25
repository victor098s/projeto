import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

dotenv.config({
  path: path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../.env"
  ),
});

const { Pool } = pg;

const required = [
  "DB_HOST",
  "DB_PORT",
  "DB_USER",
  "DB_PASSWORD",
  "DB_NAME",
];

const missing = required.filter(
  (key) => !process.env[key]
);

if (missing.length) {
  throw new Error(
    `Variáveis do banco ausentes: ${missing.join(", ")}.`
  );
}

export const pool = new Pool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,

  // SSL para conexão com Neon
  ssl: process.env.DB_SSL === "true"
    ? { rejectUnauthorized: true }
    : false,

  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
});

pool.on("error", (error) => {
  console.error(
    "Erro em conexão PostgreSQL ociosa:",
    error.message
  );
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
