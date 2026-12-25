import { geminiService } from "../services/geminiService.js";

export const geminiController = {
  status() {
    return geminiService.getStatus();
  },

  async parseText(payload) {
    return geminiService.parseText(payload);
  },

  async parseAudio(payload) {
    return geminiService.parseAudio(payload);
  },

  // HTTP (Express) Handlers
  httpStatus(_req, res) {
    res.json({ ok: true, data: geminiController.status() });
  },

  async httpParseText(req, res, next) {
    try {
      const result = await geminiController.parseText(req.body);
      res.json({ ok: true, data: result });
    } catch (err) {
      next(err);
    }
  },

  async httpParseAudio(req, res, next) {
    try {
      const result = await geminiController.parseAudio(req.body);
      res.json({ ok: true, data: result });
    } catch (err) {
      next(err);
    }
  },
};
