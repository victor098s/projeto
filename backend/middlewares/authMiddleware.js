export function authMiddleware(req, res, next) {
  req.user = { id: "local", role: "admin", permissions: ["*"] };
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
