import { Router } from "express";
import { notaServicoController } from "../controllers/notaServicoController.js";
import { requirePermission } from "../middlewares/authMiddleware.js";

const router = Router();

router.get("/", requirePermission("notas:read"), notaServicoController.httpList);
router.get("/:id", requirePermission("notas:read"), notaServicoController.httpGetById);
router.get("/:id/pdf", requirePermission("notas:read"), notaServicoController.httpPdf);
router.post("/", requirePermission("notas:write"), notaServicoController.httpCreate);
router.put("/:id", requirePermission("notas:write"), notaServicoController.httpUpdate);
router.patch("/:id/status", requirePermission("notas:write"), notaServicoController.httpChangeStatus);
router.delete("/:id", requirePermission("notas:write"), notaServicoController.httpDelete);
router.patch("/:id/pagamento", requirePermission("notas:write"), notaServicoController.httpChangePaymentStatus);

export default router;
