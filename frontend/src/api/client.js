const normalizeBaseUrl = (value) => String(value || "").replace(/\/+$/, "");

const browserBaseUrl =
  typeof window !== "undefined" &&
  /^https?:$/.test(window.location.protocol) &&
  !["5173", "4173"].includes(window.location.port)
    ? window.location.origin
    : "";

const API_BASE_URL = normalizeBaseUrl(
  window.oficina?.apiBaseUrl ||
    import.meta.env.VITE_API_URL ||
    browserBaseUrl ||
    "http://127.0.0.1:3333",
);

const API_TOKEN =
  window.oficina?.apiToken || import.meta.env.VITE_API_TOKEN || "";

export async function apiInvoke(action, payload = {}) {
  if (!API_BASE_URL) {
    throw new Error(
      "A URL da API local não foi configurada. Reinicie o aplicativo.",
    );
  }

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
      `Não foi possível conectar à API local (${API_BASE_URL}). Verifique se o backend está ativo.`,
    );
  }

  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.ok) {
    throw new Error(body?.error || `Erro da API (${response.status}).`);
  }

  return body.data;
}
