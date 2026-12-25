const ALLOWED_STATUSES = ["Rascunho", "Emitida", "Cancelada", "Arquivada"];
const ALLOWED_AUDIO_MIMES = [
  "audio/webm",
  "audio/ogg",
  "audio/opus",
  "audio/mp4",
  "audio/m4a",
  "audio/x-m4a",
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/aac",
  "audio/flac",
];

export function parseMoneyToCents(value, fieldLabel = "Valor") {
  if (value === undefined || value === null || value === "") return 0;

  let normalized;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new Error(`${fieldLabel} inválido.`);
    }
    normalized = value;
  } else if (typeof value === "string") {
    const cleaned = value
      .replace(/R\$/gi, "")
      .replace(/\s+/g, "")
      .trim();
    if (!cleaned) return 0;
    const hasComma = cleaned.includes(",");
    const hasDot = cleaned.includes(".");
    let numericStr = cleaned;
    if (hasComma && hasDot) {
      numericStr =
        cleaned.lastIndexOf(",") > cleaned.lastIndexOf(".")
          ? cleaned.replace(/\./g, "").replace(",", ".")
          : cleaned.replace(/,/g, "");
    } else if (hasComma) {
      numericStr = cleaned.replace(",", ".");
    }
    normalized = Number(numericStr);
  } else {
    throw new Error(`${fieldLabel} inválido.`);
  }

  if (!Number.isFinite(normalized) || normalized < 0) {
    throw new Error(`${fieldLabel} deve ser um número igual ou maior que zero.`);
  }
  const cents = Math.round(normalized * 100);
  if (cents > 9999999999) {
    throw new Error(`${fieldLabel} excede o limite permitido.`);
  }
  return cents;
}

export function centsToNumber(cents) {
  return Number((cents / 100).toFixed(2));
}

export function calculateTotals(valorPecas, valorMaoObra) {
  const pecasCents = parseMoneyToCents(valorPecas, "Valor das peças");
  const maoObraCents = parseMoneyToCents(valorMaoObra, "Valor da mão de obra");
  const totalCents = pecasCents + maoObraCents;
  return {
    valor_pecas: centsToNumber(pecasCents),
    valor_mao_obra: centsToNumber(maoObraCents),
    valor_total: centsToNumber(totalCents),
  };
}

function parseOptionalInt(value, fieldLabel) {
  if (value === undefined || value === null || value === "") return null;
  const parsed = Number(String(value).replace(/\D/g, "") || value);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(`${fieldLabel} inválido.`);
  }
  return parsed;
}

export function normalizePlate(plate) {
  if (!plate || typeof plate !== "string") return "";
  return plate.trim().toUpperCase().replace(/\s+/g, "");
}

export function validateNotaServicoPayload(payload = {}) {
  if (!payload || typeof payload !== "object") {
    throw new Error("Dados da nota de serviço inválidos.");
  }

  const idCliente = payload.id_cliente ? Number(payload.id_cliente) : null;
  if (idCliente !== null && (!Number.isInteger(idCliente) || idCliente <= 0)) {
    throw new Error("Cliente selecionado inválido.");
  }

  const idVeiculo = payload.id_veiculo ? Number(payload.id_veiculo) : null;
  if (idVeiculo !== null && (!Number.isInteger(idVeiculo) || idVeiculo <= 0)) {
    throw new Error("Veículo selecionado inválido.");
  }

  const clienteNome = String(payload.cliente_nome || "").trim();
  if (clienteNome.length < 2) {
    throw new Error("Informe o nome do cliente (mínimo 2 caracteres).");
  }

  const descricaoServico = String(payload.descricao_servico || "").trim();
  if (descricaoServico.length < 3) {
    throw new Error("Informe a descrição dos serviços realizados.");
  }

  const status = payload.status || "Emitida";
  if (!ALLOWED_STATUSES.includes(status)) {
    throw new Error("Status da nota inválido.");
  }

  const dataServico = payload.data_servico
    ? String(payload.data_servico).slice(0, 10)
    : new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataServico)) {
    throw new Error("Data do serviço inválida.");
  }

  const totals = calculateTotals(payload.valor_pecas, payload.valor_mao_obra);

  return {
    id_nota: payload.id_nota ? Number(payload.id_nota) : null,
    id_cliente: idCliente,
    id_veiculo: idVeiculo,
    cliente_nome_snapshot: clienteNome,
    cliente_telefone_snapshot: String(payload.cliente_telefone || "").trim() || null,
    cliente_documento_snapshot: String(payload.cliente_documento || "").trim() || null,
    veiculo_marca_snapshot: String(payload.veiculo_marca || "").trim() || null,
    veiculo_modelo_snapshot: String(payload.veiculo_modelo || "").trim() || null,
    veiculo_placa_snapshot: normalizePlate(payload.veiculo_placa) || null,
    veiculo_cor_snapshot: String(payload.veiculo_cor || "").trim() || null,
    veiculo_ano_fabricacao_snapshot: parseOptionalInt(
      payload.veiculo_ano_fabricacao,
      "Ano de fabricação",
    ),
    veiculo_ano_modelo_snapshot: parseOptionalInt(
      payload.veiculo_ano_modelo,
      "Ano do modelo",
    ),
    veiculo_quilometragem_snapshot: parseOptionalInt(
      payload.veiculo_quilometragem,
      "Quilometragem",
    ),
    data_servico: dataServico,
    descricao_servico: descricaoServico,
    pecas_utilizadas: String(payload.pecas_utilizadas || "").trim() || null,
    observacoes: String(payload.observacoes || "").trim() || null,
    responsavel: String(payload.responsavel || "").trim() || null,
    status,
    ...totals,
  };
}

export function validateGeminiTextInput(payload = {}) {
  const texto = String(payload.texto || "").trim();
  if (texto.length < 5) {
    throw new Error("Descreva o serviço com pelo menos 5 caracteres para análise da IA.");
  }
  if (texto.length > 10000) {
    throw new Error("A descrição excede o limite máximo de 10.000 caracteres.");
  }
  return { texto };
}

export function validateGeminiAudioInput(payload = {}) {
  const base64 = String(payload.audioBase64 || "").trim();
  if (!base64) {
    throw new Error("Nenhum áudio foi enviado.");
  }

  const rawMime = String(payload.mimeType || "audio/webm").toLowerCase();
  const baseMime = rawMime.split(";")[0].trim();
  if (!ALLOWED_AUDIO_MIMES.includes(baseMime)) {
    throw new Error(`Formato de áudio incompatível (${baseMime}). Utilize WebM, OGG, MP3, WAV, MP4 ou AAC.`);
  }

  const cleanBase64 = base64.replace(/^data:audio\/[^;]+;base64,/, "");
  const buffer = Buffer.from(cleanBase64, "base64");
  if (!buffer.length) {
    throw new Error("O arquivo de áudio está vazio ou corrompido.");
  }
  if (buffer.length > 15 * 1024 * 1024) {
    throw new Error("O áudio excede o limite de 15 MB.");
  }

  const normalizedMime =
    baseMime === "audio/mp3"
      ? "audio/mpeg"
      : baseMime === "audio/x-wav" || baseMime === "audio/wave"
        ? "audio/wav"
        : baseMime === "audio/m4a" || baseMime === "audio/x-m4a"
          ? "audio/mp4"
          : baseMime;

  return {
    audioBase64: cleanBase64,
    mimeType: normalizedMime,
    sizeBytes: buffer.length,
  };
}
