import express from "express";
import { initialize } from "./models/appModel.js";
import { authMiddleware } from "./middlewares/authMiddleware.js";
import {
  errorMiddleware,
  notFoundMiddleware,
} from "./middlewares/errorMiddleware.js";
import notaServicoRoutes from "./routes/notaServicoRoutes.js";
import geminiRoutes from "./routes/geminiRoutes.js";
import backupRoutes from "./routes/backupRoutes.js";
import { createAppController } from "./controllers/appController.js";
import path from "node:path";

export function createHttpApp(
  controller = createAppController(path.resolve("backend/storage")),
  { trustedLocal = false } = {},
) {
  const app = express();
  const mobileActions = new Set([
    "init",
    "dashboard.services",
    "client.save",
    "client.delete",
    "appointment.save",
    "appointment.status",
    "appointment.delete",
    "task.save",
    "task.status",
    "task.delete",
    "service.add",
    "settings.save",
    "nota.list",
    "nota.get",
    "nota.save",
    "nota.status",
    "nota.delete",
    "nota.paymentStatus",
    "gemini.status",
    "gemini.parseText",
    "gemini.parseAudio",
    "vehicle.setPhoto",
  ]);

  app.use((req, res, next) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader(
      "Access-Control-Allow-Methods",
      "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    );
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization",
    );
    if (req.method === "OPTIONS") return res.sendStatus(204);
    next();
  });

  app.use(express.json({ limit: "20mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: "Oficina JR API" });
  });

  app.use("/api", (req, res, next) => {
    if (!trustedLocal) return authMiddleware(req, res, next);
    req.user = { id: "electron-local", role: "admin", permissions: ["*"] };
    next();
  });

  app.post("/api/mobile/invoke", async (req, res, next) => {
    try {
      const { action, payload = {} } = req.body || {};
      if (typeof action !== "string" || !mobileActions.has(action)) {
        return res.status(400).json({ ok: false, error: "Ação inválida." });
      }
      res.json({ ok: true, data: await controller.invoke(action, payload) });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/clientes", async (_req, res, next) => {
    try {
      const data = await initialize();
      res.json({ ok: true, data: data.clients });
    } catch (err) {
      next(err);
    }
  });

  app.use("/api/notas-servico", notaServicoRoutes);
  app.use("/api/gemini", geminiRoutes);
  app.use(
    "/api/backup",
    (_req, res, next) => {
      if (!process.env.API_AUTH_TOKEN?.trim()) {
        return res.status(503).json({
          ok: false,
          error: "Backup indisponível sem API_AUTH_TOKEN configurado.",
        });
      }
      next();
    },
    authMiddleware,
    backupRoutes,
  );

  app.use(notFoundMiddleware);
  app.use(errorMiddleware);

  return app;
}
