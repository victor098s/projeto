import { Router } from "express";
import { geminiController } from "../controllers/geminiController.js";
import { requirePermission } from "../middlewares/authMiddleware.js";

const router = Router();

router.get("/status", requirePermission("gemini:read"), geminiController.httpStatus);
router.post("/parse-text", requirePermission("gemini:use"), geminiController.httpParseText);
router.post("/parse-audio", requirePermission("gemini:use"), geminiController.httpParseAudio);

export default router;
