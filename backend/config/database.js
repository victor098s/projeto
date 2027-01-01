import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";

export function getDatabaseDirectory() {
  if (process.env.OFICINA_DATA_DIR) {
    return path.resolve(process.env.OFICINA_DATA_DIR);
  }

  if (process.platform === "win32") {
    const appData = process.env.APPDATA;
    if (appData) return path.join(appData, "Oficina JR");
  }

  if (process.platform === "linux" && process.env.XDG_DATA_HOME) {
    return path.join(process.env.XDG_DATA_HOME, "Oficina JR");
  }

  return path.join(os.homedir(), ".oficina-jr");
}

export const databaseDirectory = getDatabaseDirectory();
export const databasePath = path.join(databaseDirectory, "oficina.db");

fs.mkdirSync(databaseDirectory, { recursive: true });

function createDatabase() {
  const connection = new Database(databasePath, { timeout: 5000 });
  connection.pragma("journal_mode = WAL");
  connection.pragma("busy_timeout = 5000");
  connection.pragma("foreign_keys = ON");
  connection.pragma("synchronous = NORMAL");
  return connection;
}

export let db = createDatabase();

export function reopenDatabase() {
  if (!db.open) db = createDatabase();
  return db;
}

export function runDatabaseScript(sql) {
  db.exec(sql);
}

function translateSql(sql, parameterIndexes) {
  let translated = String(sql)
    .replace(/\sILIKE\s/gi, " LIKE ")
    .replace(/::[a-zA-Z_][a-zA-Z0-9_]*(?:\[[\]]|\s*\([^)]*\))?/g, "")
    .replace(/\bFOR\s+UPDATE\b/gi, "")
    .replace(/\bCOALESCE\s*\(/gi, "COALESCE(")
    .replace(/\bCURRENT_TIMESTAMP\b/gi, "CURRENT_TIMESTAMP")
    .replace(/\bCURRENT_DATE\b/gi, "CURRENT_DATE");

  return translated.replace(/\$(\d+)/g, (_match, index) => {
    parameterIndexes.push(Number(index));
    return "?";
  });
}

function normalizeStatementResult(sql, statement, params) {
  const trimmed = String(sql).trim().toUpperCase();
  if (/\bRETURNING\b/i.test(sql)) {
    const rows = statement.all(...params);
    return { rows, rowCount: rows.length };
  }
  const isRead =
    trimmed.startsWith("SELECT") ||
    trimmed.startsWith("WITH") ||
    trimmed.startsWith("PRAGMA") ||
    trimmed.startsWith("EXPLAIN");
  if (isRead) {
    const rows = statement.all(...params);
    return { rows, rowCount: rows.length };
  }

  const result = statement.run(...params);
  return {
    rows: [],
    rowCount: Number(result.changes || 0),
    insertId:
      typeof result.lastInsertRowid === "bigint"
        ? Number(result.lastInsertRowid)
        : result.lastInsertRowid,
  };
}

async function query(sql, values = []) {
  const params = Array.isArray(values) ? values : [values];
  const parameterIndexes = [];
  const translated = translateSql(sql, parameterIndexes);
  const statementParams = parameterIndexes.length
    ? parameterIndexes.map((index) => params[index - 1])
    : params;
  try {
    const statement = db.prepare(translated);
    return normalizeStatementResult(sql, statement, statementParams);
  } catch (error) {
    if (error.code === "SQLITE_BUSY" || error.code === "SQLITE_LOCKED") {
      const busy = new Error("O banco de dados está ocupado. Tente novamente.");
      busy.cause = error;
      busy.statusCode = 503;
      throw busy;
    }
    throw error;
  }
}

let lockTail = Promise.resolve();

async function acquireDatabaseLock() {
  const previous = lockTail;
  let release;
  lockTail = new Promise((resolve) => {
    release = resolve;
  });
  await previous;
  return release;
}

export const pool = {
  async query(sql, values = []) {
    const release = await acquireDatabaseLock();
    try {
      return await query(sql, values);
    } finally {
      release();
    }
  },
  async connect() {
    const releaseLock = await acquireDatabaseLock();
    let released = false;
    return {
      async query(sql, values = []) {
        return query(sql, values);
      },
      release() {
        if (released) return;
        released = true;
        releaseLock();
      },
    };
  },
};

export async function verifyConnection() {
  await query("SELECT 1 AS ok");
  console.log(`SQLite conectado: ${databasePath}`);
}

export async function closeDatabase() {
  if (db.open) db.close();
}
