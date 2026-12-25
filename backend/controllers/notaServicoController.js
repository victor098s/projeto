import { notaServicoModel } from "../models/notaServicoModel.js";
import { pdfService } from "../services/pdfService.js";
import { validateNotaServicoPayload } from "../validators/notaServicoValidator.js";

export const notaServicoController = {
  async list(filters = {}) {
    return notaServicoModel.list(filters);
  },

  async getById(id) {
    const nota = await notaServicoModel.getById(id);
    if (!nota) {
      const err = new Error("Nota de serviço não encontrada.");
      err.statusCode = 404;
      throw err;
    }
    return nota;
  },

  async save(payload = {}) {
    const validated = validateNotaServicoPayload(payload);
    if (validated.id_nota) {
      return notaServicoModel.update(validated.id_nota, validated);
    }
    return notaServicoModel.create(validated);
  },

  async changeStatus({ id_nota, status, motivo }) {
    if (!id_nota) throw new Error("Informe o identificador da nota.");
    return notaServicoModel.changeStatus(id_nota, status, motivo);
  },

  async delete({ id_nota }) {
    if (!id_nota) throw new Error("Informe o identificador da nota.");
    return notaServicoModel.delete(id_nota);
  },

  async changePaymentStatus({ id_nota, status_pagamento }) {
    if (!id_nota) throw new Error("Informe o identificador da nota.");
    return notaServicoModel.changePaymentStatus(id_nota, status_pagamento);
  },

  async generatePdfBuffer({ mode = "a5", ids = [] }) {
    const cleanIds = Array.isArray(ids) ? ids.map(Number).filter(Boolean) : [Number(ids)].filter(Boolean);
    if (!cleanIds.length) {
      throw new Error("Selecione ao menos uma nota de serviço para gerar o PDF.");
    }

    const notes = await notaServicoModel.getByIds(cleanIds);
    if (!notes.length) {
      const err = new Error("Nota de serviço não encontrada para geração do PDF.");
      err.statusCode = 404;
      throw err;
    }

    const settings = await notaServicoModel.getOficinaSettings();

    if (mode === "a4-double") {
      const first = notes[0];
      const second = notes[1] || first;
      const buffer = await pdfService.generateA4DoubleBuffer(first, second, settings);
      await notaServicoModel.logPdfGeneration(first.id_nota, "A4-2-notas");
      const filename =
        notes[1] && notes[1].id_nota !== first.id_nota
          ? `${first.numero_nota}_${second.numero_nota}_A4.pdf`
          : `${first.numero_nota}_2x_A4.pdf`;
      return { buffer, filename, notes };
    }

    const first = notes[0];
    const buffer = await pdfService.generateA5Buffer(first, settings);
    await notaServicoModel.logPdfGeneration(first.id_nota, "A5");
    return {
      buffer,
      filename: `${first.numero_nota}_A5.pdf`,
      notes,
    };
  },

  async buildPrintHtml({ mode = "a5", ids = [] }) {
    const cleanIds = Array.isArray(ids) ? ids.map(Number).filter(Boolean) : [Number(ids)].filter(Boolean);
    if (!cleanIds.length) {
      throw new Error("Selecione ao menos uma nota de serviço para impressão.");
    }
    const notes = await notaServicoModel.getByIds(cleanIds);
    if (!notes.length) {
      throw new Error("Nota de serviço não encontrada.");
    }
    const settings = await notaServicoModel.getOficinaSettings();
    return {
      html: pdfService.buildPrintHtml({ mode, notes, settings }),
      notes,
    };
  },

  // HTTP (Express) Handlers para futura integração mobile / REST
  async httpList(req, res, next) {
    try {
      const result = await notaServicoController.list(req.query);
      res.json({ ok: true, data: result });
    } catch (err) {
      next(err);
    }
  },

  async httpGetById(req, res, next) {
    try {
      const nota = await notaServicoController.getById(req.params.id);
      res.json({ ok: true, data: nota });
    } catch (err) {
      next(err);
    }
  },

  async httpCreate(req, res, next) {
    try {
      const nota = await notaServicoController.save({ ...req.body, id_nota: null });
      res.status(201).json({ ok: true, data: nota });
    } catch (err) {
      next(err);
    }
  },

  async httpUpdate(req, res, next) {
    try {
      const nota = await notaServicoController.save({
        ...req.body,
        id_nota: Number(req.params.id),
      });
      res.json({ ok: true, data: nota });
    } catch (err) {
      next(err);
    }
  },

  async httpChangeStatus(req, res, next) {
    try {
      const nota = await notaServicoController.changeStatus({
        id_nota: Number(req.params.id),
        status: req.body?.status,
        motivo: req.body?.motivo,
      });
      res.json({ ok: true, data: nota });
    } catch (err) {
      next(err);
    }
  },

  async httpChangePaymentStatus(req, res, next) {
    try {
      const nota = await notaServicoController.changePaymentStatus({
        id_nota: Number(req.params.id),
        status_pagamento: req.body?.status_pagamento,
      });
      res.json({ ok: true, data: nota });
    } catch (err) {
      next(err);
    }
  },

  async httpDelete(req, res, next) {
    try {
      const result = await notaServicoController.delete({
        id_nota: Number(req.params.id),
      });
      res.json({ ok: true, data: result });
    } catch (err) {
      next(err);
    }
  },

  async httpPdf(req, res, next) {
    try {
      const mode = req.query.mode === "a4-double" ? "a4-double" : "a5";
      const secondId = req.query.secondId ? Number(req.query.secondId) : null;
      const ids = [Number(req.params.id), ...(secondId ? [secondId] : [])];
      const { buffer, filename } = await notaServicoController.generatePdfBuffer({
        mode,
        ids,
      });
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `inline; filename="${filename}"`);
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  },
};
