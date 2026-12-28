import { spawn } from "node:child_process";
import express from "express";
import pg from "pg";

const { Client } = pg;
const activeDumpProcesses = new Set();

function terminateActiveDumpProcesses() {
  for (const child of activeDumpProcesses) {
    if (!child.killed) child.kill("SIGTERM");
  }
}

process.on("SIGINT", terminateActiveDumpProcesses);
process.on("SIGTERM", terminateActiveDumpProcesses);

function parseDatabaseUrl(value) {
  if (!value) {
    const error = new Error("DATABASE_URL não está configurada no servidor.");
    error.statusCode = 503;
    throw error;
  }

  let url;
  try {
    url = new URL(value);
  } catch {
    const error = new Error("DATABASE_URL está inválida.");
    error.statusCode = 500;
    throw error;
  }

  if (!["postgres:", "postgresql:"].includes(url.protocol)) {
    const error = new Error("DATABASE_URL precisa usar PostgreSQL.");
    error.statusCode = 500;
    throw error;
  }

  return {
    connectionString: value,
    host: url.hostname,
    port: url.port || "5432",
    username: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.slice(1)),
  };
}

function processEnvironment(extra = {}) {
  return {
    PATH: process.env.PATH || "",
    ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
    ...extra,
  };
}

function getPgDumpVersion(spawnProcess) {
  return new Promise((resolve, reject) => {
    const child = spawnProcess("pg_dump", ["--version"], {
      windowsHide: true,
      env: processEnvironment(),
      stdio: ["ignore", "pipe", "ignore"],
    });
    let output = "";

    child.stdout.on("data", (chunk) => {
      output += chunk.toString();
    });
    child.once("error", (error) => {
      const notFound = error.code === "ENOENT";
      const failure = new Error(
        notFound
          ? "pg_dump não está instalado no servidor."
          : "Não foi possível iniciar o pg_dump no servidor.",
      );
      failure.statusCode = 503;
      reject(failure);
    });
    child.once("close", (code) => {
      if (code !== 0) {
        const error = new Error("Não foi possível verificar a versão do pg_dump.");
        error.statusCode = 503;
        reject(error);
        return;
      }

      const match = output.match(/PostgreSQL\)\s+(\d+)(?:\.\d+)?/i);
      if (!match) {
        const error = new Error("A versão do pg_dump não pôde ser identificada.");
        error.statusCode = 503;
        reject(error);
        return;
      }
      resolve(Number(match[1]));
    });
  });
}

async function getServerMajor(createClient, connectionString) {
  const client = createClient({
    connectionString,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 10_000,
  });

  try {
    await client.connect();
    const result = await client.query("SHOW server_version_num");
    const versionNumber = Number(result.rows[0]?.server_version_num);
    if (!Number.isInteger(versionNumber) || versionNumber <= 0) {
      throw new Error("Versão PostgreSQL inválida.");
    }
    return Math.floor(versionNumber / 10_000);
  } catch {
    const error = new Error("Não foi possível conectar ao PostgreSQL para gerar o backup.");
    error.statusCode = 502;
    throw error;
  } finally {
    await client.end();
  }
}

export function createBackupRouter({
  getDatabaseUrl = () => process.env.DATABASE_URL,
  createClient = (options) => new Client(options),
  spawnProcess = spawn,
} = {}) {
  const router = express.Router();

  router.get("/", async (req, res) => {
    let child;
    let disconnected = false;
    let finished = false;

    const stopForDisconnect = () => {
      if (res.writableEnded) return;
      disconnected = true;
      if (child && !child.killed) child.kill("SIGTERM");
    };
    req.once("aborted", stopForDisconnect);
    res.once("close", stopForDisconnect);

    const fail = (statusCode, message) => {
      if (finished) return;
      finished = true;
      if (disconnected || res.destroyed) return;
      if (!res.headersSent) {
        res.removeHeader("Content-Disposition");
        res.status(statusCode).json({ ok: false, error: message });
      } else {
        res.destroy();
      }
    };

    try {
      const database = parseDatabaseUrl(getDatabaseUrl());
      const serverMajor = await getServerMajor(
        createClient,
        database.connectionString,
      );
      if (disconnected) return;

      const clientMajor = await getPgDumpVersion(spawnProcess);
      if (clientMajor < serverMajor) {
        fail(
          503,
          `pg_dump ${clientMajor} não é compatível com PostgreSQL ${serverMajor}; atualize o cliente no servidor.`,
        );
        return;
      }
      if (disconnected) return;

      child = spawnProcess("pg_dump", ["-Fc", "--no-password"], {
        windowsHide: true,
        env: processEnvironment({
          PGHOST: database.host,
          PGPORT: database.port,
          PGUSER: database.username,
          PGPASSWORD: database.password,
          PGDATABASE: database.database,
          PGSSLMODE: "require",
          PGCONNECT_TIMEOUT: "15",
          PGAPPNAME: "oficina-jr-backup",
        }),
        stdio: ["ignore", "pipe", "ignore"],
      });
      activeDumpProcesses.add(child);

      child.once("error", () => {
        console.error("Não foi possível iniciar o processo pg_dump.");
        fail(503, "Não foi possível iniciar o pg_dump no servidor.");
      });
      child.stdout.once("error", () => {
        console.error("Falha ao transmitir a saída do pg_dump.");
        fail(502, "Falha ao transmitir o backup.");
      });
      child.once("close", (code, signal) => {
        activeDumpProcesses.delete(child);
        if (finished) return;
        if (code !== 0) {
          console.error("pg_dump encerrou com erro.", { code, signal });
          fail(502, "O PostgreSQL não conseguiu gerar o backup.");
          return;
        }
        finished = true;
        if (!disconnected && !res.destroyed) res.end();
      });

      res.status(200);
      res.setHeader("Content-Type", "application/octet-stream");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="oficina-backup-${new Date().toISOString().slice(0, 10)}.dump"`,
      );
      res.setHeader("Cache-Control", "no-store");
      child.stdout.pipe(res, { end: false });
    } catch (error) {
      if (child && !child.killed) child.kill("SIGTERM");
      fail(
        error.statusCode || 500,
        error.statusCode
          ? error.message
          : "Falha ao preparar o backup do banco de dados.",
      );
    }
  });

  return router;
}

export default createBackupRouter();
