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

  return {
    baseUrl: base,
    token: authToken,
    isRemote: isRemoteUrl(base),
    invoke,
  };
}
