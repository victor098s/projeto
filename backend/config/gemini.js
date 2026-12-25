import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";

dotenv.config({
  path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.env"),
});

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
export const FALLBACK_GEMINI_MODELS = ["gemini-3.8-flash", "gemini-3.5-flash-lite"];

export function getGeminiConfig() {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  const model = (process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL).trim();
  return {
    configured: Boolean(apiKey),
    model,
    apiKey,
  };
}

export function createGeminiClient() {
  const { configured, apiKey, model } = getGeminiConfig();
  if (!configured) {
    const err = new Error(
      "A chave GEMINI_API_KEY não está configurada no servidor (backend/.env). Preencha a nota manualmente ou configure a variável de ambiente.",
    );
    err.statusCode = 503;
    throw err;
  }
  return {
    client: new GoogleGenAI({ apiKey }),
    model,
  };
}
