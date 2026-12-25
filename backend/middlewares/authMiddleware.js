export function authMiddleware(req, res, next) {
  const configuredToken = (process.env.API_AUTH_TOKEN || "").trim();
  if (!configuredToken) {
    req.user = { id: "local", role: "admin", permissions: ["*"] };
    return next();
  }

  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token || token !== configuredToken) {
    return res.status(401).json({
      ok: false,
      error: "Não autorizado. Informe um token Bearer válido.",
    });
  }

  req.user = { id: "api-client", role: "operator", permissions: ["notas:*", "gemini:*", "clients:*", "vehicles:*", "appointments:*", "tasks:*", "services:*", "settings:*"] };
  return next();
}

export function requirePermission(permission) {
  return (req, res, next) => {
    const perms = req.user?.permissions || [];
    if (perms.includes("*") || perms.includes(permission)) {
      return next();
    }
    return res.status(403).json({
      ok: false,
      error: "Permissão insuficiente para executar esta operação.",
    });
  };
}
