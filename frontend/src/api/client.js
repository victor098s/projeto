// Backend padrão no Render, o mesmo usado pelo app mobile.
// Para usar um backend local, defina OFICINA_API_URL em backend/.env
// (ou VITE_API_URL no ambiente do Vite).
const DEFAULT_API_URL = "https://projeto-p2qj.onrender.com";

const normalizeBaseUrl = (value) =>
  String(value || "")
    .trim()
    .replace(/\/+$/, "");

const API_BASE_URL =
  normalizeBaseUrl(window.oficina?.apiBaseUrl) ||
  normalizeBaseUrl(import.meta.env.VITE_API_URL) ||
  DEFAULT_API_URL;

const API_TOKEN =
  window.oficina?.apiToken || import.meta.env.VITE_API_TOKEN || "";

export function getApiBaseUrl() {
  return API_BASE_URL;
}

export function isRemoteApi() {
  try {
    const { hostname } = new URL(API_BASE_URL);
    return !["127.0.0.1", "localhost", "::1", "[::1]"].includes(
      hostname.toLowerCase(),
    );
  } catch {
    return true;
  }
}

export async function apiInvoke(action, payload = {}) {
  let response;
  try {
    response = await fetch(`${API_BASE_URL}/api/mobile/invoke`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(API_TOKEN ? { Authorization: `Bearer ${API_TOKEN}` } : {}),
      },
      body: JSON.stringify({ action, payload }),
    });
  } catch {
    throw new Error(
      `Não foi possível conectar à API (${API_BASE_URL}). Verifique sua internet e se o backend está ativo.`,
    );
  }

  if (response.status === 401) {
    throw new Error(
      "Não autorizado. Configure API_AUTH_TOKEN em backend/.env com o mesmo valor configurado no Render.",
    );
  }

  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.ok) {
    throw new Error(body?.error || `Erro da API (${response.status}).`);
  }

  return body.data;
}
