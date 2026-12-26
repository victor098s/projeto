import fs from "node:fs";
import path from "node:path";
import {
  execute,
  vehicleExists,
  updateVehiclePhoto,
} from "../models/appModel.js";
import { validateClient } from "../validators/clientValidator.js";
import { notaServicoController } from "./notaServicoController.js";
import { geminiController } from "./geminiController.js";

const MIME_BY_EXT = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};
const MAX_PHOTO_BYTES = 12 * 1024 * 1024;

function mimeFromExt(ext) {
  return MIME_BY_EXT[String(ext || "").toLowerCase()] || "";
}

function normalizeMime(value) {
  const mime = String(value || "").split(";")[0].trim().toLowerCase();
  if (mime === "image/jpg") return "image/jpeg";
  return mime === "image/jpeg" || mime === "image/png" || mime === "image/webp"
    ? mime
    : "";
}

function bufferFromDb(value) {
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) return Buffer.from(value);
  if (typeof value === "string") {
    if (value.startsWith("\\x")) return Buffer.from(value.slice(2), "hex");
    return Buffer.from(value, "base64");
  }
  return null;
}

function dataUri(buffer, mimeType) {
  const mime = normalizeMime(mimeType) || "image/jpeg";
  return `data:${mime};base64,${buffer.toString("base64")}`;
}

export function createAppController(root = "") {
  const withPhoto = (vehicle) => {
    const { imagem_dados, imagem_mime, imagem_path, ...rest } = vehicle || {};
    try {
      const saved = bufferFromDb(imagem_dados);
      if (saved && saved.length) {
        const mime =
          normalizeMime(imagem_mime) ||
          mimeFromExt(path.extname(String(imagem_path || ""))) ||
          "image/jpeg";
        return { ...rest, photo: dataUri(saved, mime) };
      }
      // Compatibilidade com fotos antigas salvas apenas em arquivo local.
      const legacyPath = String(imagem_path || "").trim();
      if (legacyPath) {
        const candidates = path.isAbsolute(legacyPath)
          ? [legacyPath]
          : [
              legacyPath,
              path.resolve(legacyPath),
              root ? path.join(root, legacyPath) : "",
            ].filter(Boolean);
        const file = candidates.find((candidate) => {
          try {
            return fs.statSync(candidate).isFile();
          } catch {
            return false;
          }
        });
        if (file) {
          const buffer = fs.readFileSync(file);
          if (buffer.length) {
            return {
              ...rest,
              photo: dataUri(
                buffer,
                mimeFromExt(path.extname(file)) || "image/jpeg",
              ),
            };
          }
        }
      }
    } catch (error) {
      console.warn(
        "Não foi possível carregar a foto do veículo:",
        error.message,
      );
    }
    return rest;
  };

  async function invoke(action, p = {}) {
    if (action === "nota.list") return notaServicoController.list(p);
    if (action === "nota.get") return notaServicoController.getById(p.id_nota);
    if (action === "nota.save") return notaServicoController.save(p);
    if (action === "nota.status") return notaServicoController.changeStatus(p);
    if (action === "nota.paymentStatus")
      return notaServicoController.changePaymentStatus(p);
    if (action === "nota.delete") return notaServicoController.remove(p);
    if (action === "gemini.status") return geminiController.status();
    if (action === "gemini.parseText") return geminiController.parseText(p);
    if (action === "gemini.parseAudio") return geminiController.parseAudio(p);
    if (action === "vehicle.setPhoto") return setPhotoFromBase64(p);

    if (action === "client.save") validateClient(p);
    if (
      action === "appointment.save" &&
      (!p.cliente_id || !p.data || !p.horario || !p.servico_solicitado)
    )
      throw Error("Preencha cliente, data, horário e serviço.");
    if (action === "task.save" && (!p.cliente_id || !p.nome))
      throw Error("Escolha cliente e informe o serviço.");
    const result = await execute(action, p);
    if (result?.clients)
      result.clients = result.clients.map((client) => ({
        ...client,
        veiculos: (client.veiculos || []).map(withPhoto),
      }));
    if (result?.vehicles) result.vehicles = result.vehicles.map(withPhoto);
    return result;
  }

  async function setPhoto(id, source) {
    if (!(await vehicleExists(id))) throw Error("Veículo não encontrado.");
    const ext = path.extname(String(source || "")).toLowerCase();
    const mimeType = mimeFromExt(ext);
    if (!mimeType) throw Error("Formato de imagem inválido.");
    const stat = fs.statSync(source);
    if (stat.size > MAX_PHOTO_BYTES)
      throw Error("A imagem deve ter até 12 MB.");
    const buffer = fs.readFileSync(source);
    if (!buffer.length) throw Error("Imagem inválida.");
    await updateVehiclePhoto(id, { buffer, mimeType });
    return dataUri(buffer, mimeType);
  }

  async function setPhotoFromBase64({
    id,
    imageBase64,
    mimeType = "image/jpeg",
    filename = "",
  }) {
    if (!(await vehicleExists(id))) throw Error("Veículo não encontrado.");
    if (!imageBase64) throw Error("Imagem não informada.");
    const mime =
      normalizeMime(mimeType) ||
      mimeFromExt(path.extname(String(filename || ""))) ||
      "image/jpeg";
    const base64 = String(imageBase64)
      .replace(/^data:[^;]+;base64,/i, "")
      .replace(/\s+/g, "");
    const buf = Buffer.from(base64, "base64");
    if (!buf.length) throw Error("Imagem inválida.");
    if (buf.length > MAX_PHOTO_BYTES)
      throw Error("A imagem deve ter até 12 MB.");
    await updateVehiclePhoto(id, { buffer: buf, mimeType: mime });
    return { photo: dataUri(buf, mime) };
  }

  return { invoke, setPhoto };
}
