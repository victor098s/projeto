import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execute, vehicleExists, updateVehiclePhoto } from "../models/appModel.js";
import { validateClient } from "../validators/clientValidator.js";
import { notaServicoController } from "./notaServicoController.js";
import { geminiController } from "./geminiController.js";

export function createAppController(root) {
  const withPhoto = (v) => {
    try {
      const file=v?.imagem_path;
      if(file&&fs.existsSync(file)) { const ext=path.extname(file).slice(1).toLowerCase(); return {...v,photo:`data:image/${ext==="jpg"?"jpeg":ext};base64,${fs.readFileSync(file).toString("base64")}`}; }
    } catch {}
    return v;
  };
  async function invoke(action,p={}) {
    if(action==="nota.list") return notaServicoController.list(p);
    if(action==="nota.get") return notaServicoController.getById(p.id_nota);
    if(action==="nota.save") return notaServicoController.save(p);
    if(action==="nota.status") return notaServicoController.changeStatus(p);
    if(action==="nota.paymentStatus") return notaServicoController.changePaymentStatus(p);
    if(action==="nota.delete") return notaServicoController.remove(p);
    if(action==="gemini.status") return geminiController.status();
    if(action==="gemini.parseText") return geminiController.parseText(p);
    if(action==="gemini.parseAudio") return geminiController.parseAudio(p);
    if(action==="vehicle.setPhoto") return setPhotoFromBase64(p);

    if(action==="client.save") validateClient(p);
    if(action==="appointment.save"&&(!p.cliente_id||!p.data||!p.horario||!p.servico_solicitado)) throw Error("Preencha cliente, data, horário e serviço.");
    if(action==="task.save"&&(!p.cliente_id||!p.nome)) throw Error("Escolha cliente e informe o serviço.");
    const result=await execute(action,p);
    if(result?.clients) result.clients=result.clients.map(c=>({...c,veiculos:c.veiculos.map(withPhoto)}));
    if(result?.vehicles) result.vehicles=result.vehicles.map(withPhoto);
    return result;
  }
  async function setPhoto(id,source) {
    if(!(await vehicleExists(id))) throw Error("Veículo não encontrado.");
    const ext=path.extname(source).toLowerCase();
    if(![".jpg",".jpeg",".png",".webp"].includes(ext)) throw Error("Formato de imagem inválido.");
    if(fs.statSync(source).size>12*1024*1024) throw Error("A imagem deve ter até 12 MB.");
    const dest=path.join(root,"imagens","veiculos",`${id}-${crypto.randomUUID()}${ext}`);
    fs.copyFileSync(source,dest); await updateVehiclePhoto(id,dest); return withPhoto({imagem_path:dest}).photo;
  }
  async function setPhotoFromBase64({ id, imageBase64, mimeType = "image/jpeg", filename = "" }) {
    if(!(await vehicleExists(id))) throw Error("Veículo não encontrado.");
    if(!imageBase64) throw Error("Imagem não informada.");
    const mime = String(mimeType || "image/jpeg").toLowerCase();
    const extFromMime = mime.includes("png") ? ".png" : mime.includes("webp") ? ".webp" : ".jpg";
    const extFromName = path.extname(String(filename || "")).toLowerCase();
    const ext = [".jpg",".jpeg",".png",".webp"].includes(extFromName) ? extFromName : extFromMime;
    const base64 = String(imageBase64).replace(/^data:.*;base64,/, "");
    const buf = Buffer.from(base64, "base64");
    if(!buf.length) throw Error("Imagem inválida.");
    if(buf.length > 12*1024*1024) throw Error("A imagem deve ter até 12 MB.");
    const dest=path.join(root,"imagens","veiculos",`${id}-${crypto.randomUUID()}${ext}`);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, buf);
    await updateVehiclePhoto(id,dest);
    return { photo: withPhoto({imagem_path:dest}).photo };
  }
  return {invoke,setPhoto};
}
