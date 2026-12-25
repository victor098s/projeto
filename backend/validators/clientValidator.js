export function validateClient(data) {
  if (!data || typeof data.nome !== "string" || data.nome.trim().length < 2)
    throw Error("O nome deve ter pelo menos 2 caracteres.");
  if ((data.veiculos || []).some((v) => !v.placa || !v.modelo || !v.marca))
    throw Error("Preencha marca, modelo e placa de cada veículo.");
}
