import fs from "node:fs/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

export const DEFAULT_API_URL = "https://projeto-p2qj.onrender.com";

export function normalizeBaseUrl(value) {
  return String(value || "")
    .trim()
    .replace(/\/+$/, "");
}

export function isRemoteUrl(baseUrl) {
  try {
    const { hostname } = new URL(baseUrl);
    return !["127.0.0.1", "localhost", "::1", "[::1]"].includes(
      hostname.toLowerCase(),
    );
  } catch {
    return true;
  }
}

export function createRemoteApi({ baseUrl, token } = {}) {
  const base = normalizeBaseUrl(baseUrl) || DEFAULT_API_URL;
  const authToken = String(token || "").trim();

  async function invoke(action, payload = {}) {
    let response;
    try {
      response = await fetch(`${base}/api/mobile/invoke`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({ action, payload }),
      });
    } catch {
      throw new Error(
        `Não foi possível conectar à API (${base}). Verifique a internet e se o backend está ativo.`,
      );
    }

    const body = await response.json().catch(() => null);
    if (response.status === 401) {
      throw new Error(
        "Não autorizado. Configure API_AUTH_TOKEN em backend/.env com o mesmo valor configurado no Render.",
      );
    }
    if (!response.ok || !body?.ok) {
      throw new Error(body?.error || `Erro da API (${response.status}).`);
    }
    return body.data;
  }

  async function downloadBackup(filePath) {
    let response;
    try {
      response = await fetch(`${base}/api/backup`, {
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      });
    } catch {
      throw new Error(
        `Não foi possível conectar à API (${base}) para baixar o backup.`,
      );
    }

    if (!response.ok) {
      const body = await response.json().catch(() => null);
      if (response.status === 401) {
        throw new Error(
          "Não autorizado. Configure API_AUTH_TOKEN em backend/.env com o mesmo valor configurado no Render.",
        );
      }
      throw new Error(body?.error || `Erro ao gerar backup (${response.status}).`);
    }
    if (!response.body) {
      throw new Error("A API não retornou o arquivo de backup.");
    }

    let fileOpened = false;
    try {
      const file = await fs.open(filePath, "w");
      fileOpened = true;
      await pipeline(
        Readable.fromWeb(response.body),
        file.createWriteStream({ autoClose: true }),
      );
      const stat = await fs.stat(filePath);
      return { filePath, size: stat.size };
    } catch (error) {
      if (fileOpened) {
        await fs.unlink(filePath).catch((cleanupError) => {
          if (cleanupError.code !== "ENOENT") throw cleanupError;
        });
      }
      const failure = new Error(
        error.code === "ENOENT" ||
          error.code === "EACCES" ||
          error.code === "EPERM"
          ? "Não foi possível gravar na pasta escolhida. Selecione Downloads ou outra pasta local com permissão de escrita."
          : `Falha ao receber ou salvar o backup: ${error.message}`,
      );
      if (error.code) failure.code = error.code;
      throw failure;
    }
  }

  return {
    baseUrl: base,
    token: authToken,
    isRemote: isRemoteUrl(base),
    invoke,
    downloadBackup,
  };
}
