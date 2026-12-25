export function notFoundMiddleware(_req, res) {
  res.status(404).json({
    ok: false,
    error: "Endpoint não encontrado.",
  });
}

export function errorMiddleware(err, _req, res, _next) {
  const status = err.statusCode || (err.code === "23505" ? 409 : 400);
  res.status(status).json({
    ok: false,
    error: err.message || "Erro interno ao processar requisição.",
  });
}
