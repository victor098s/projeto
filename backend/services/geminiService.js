import { Type } from "@google/genai";
import {
  createGeminiClient,
  FALLBACK_GEMINI_MODELS,
  getGeminiConfig,
} from "../config/gemini.js";
import { notaServicoModel } from "../models/notaServicoModel.js";
import {
  calculateTotals,
  normalizePlate,
  validateGeminiAudioInput,
  validateGeminiTextInput,
} from "../validators/notaServicoValidator.js";

const EXTRACTION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    transcricao: {
      type: Type.STRING,
      nullable: true,
      description:
        "Transcrição fiel do áudio quando a entrada for áudio, ou resumo fiel do texto original.",
    },
    cliente_nome: {
      type: Type.STRING,
      nullable: true,
      description: "Nome do cliente exatamente como mencionado, ou null se não informado.",
    },
    veiculo_marca: {
      type: Type.STRING,
      nullable: true,
      description:
        "Marca do veículo se mencionada ou inequivocamente identificada pelo modelo informado (ex.: Gol -> Volkswagen). Null se incerto.",
    },
    veiculo_modelo: {
      type: Type.STRING,
      nullable: true,
      description: "Modelo do veículo se mencionado, ou null.",
    },
    veiculo_placa: {
      type: Type.STRING,
      nullable: true,
      description: "Placa do veículo exatamente como informada, sem completar dígitos. Null se não mencionada.",
    },
    veiculo_cor: {
      type: Type.STRING,
      nullable: true,
      description: "Cor do veículo se mencionada, ou null.",
    },
    veiculo_ano: {
      type: Type.INTEGER,
      nullable: true,
      description: "Ano do veículo se mencionado explicitamente, ou null.",
    },
    veiculo_quilometragem: {
      type: Type.INTEGER,
      nullable: true,
      description: "Quilometragem em km se mencionada, ou null.",
    },
    data_servico: {
      type: Type.STRING,
      nullable: true,
      description: "Data no formato YYYY-MM-DD somente se informada explicitamente, ou null.",
    },
    descricao_servico: {
      type: Type.STRING,
      nullable: true,
      description: "Descrição clara e fiel dos serviços realizados mencionados.",
    },
    pecas_utilizadas: {
      type: Type.STRING,
      nullable: true,
      description: "Lista ou descrição consolidada das peças mencionadas, ou null se nenhuma peça foi citada.",
    },
    valor_pecas: {
      type: Type.NUMBER,
      nullable: true,
      description: "Valor monetário total das peças em reais se mencionado, ou null.",
    },
    valor_mao_obra: {
      type: Type.NUMBER,
      nullable: true,
      description: "Valor monetário da mão de obra em reais se mencionado, ou null.",
    },
    observacoes: {
      type: Type.STRING,
      nullable: true,
      description: "Observações adicionais mencionadas, ou null.",
    },
    responsavel: {
      type: Type.STRING,
      nullable: true,
      description: "Nome do mecânico/responsável pelo serviço se citado, ou null.",
    },
    conflitos: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        "Lista de contradições ou ambiguidades detectadas na descrição (ex.: dois valores diferentes para o mesmo item).",
    },
    campos_incertos: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: "Lista de campos com informação incompleta ou pouco clara.",
    },
  },
  required: ["conflitos", "campos_incertos"],
};

const SYSTEM_INSTRUCTION = `Você é um assistente de extração de dados para a oficina mecânica Oficina JR.
Sua tarefa é organizar descrições (texto ou áudio) de serviços automotivos em JSON estruturado.

REGRAS OBRIGATÓRIAS:
1. NUNCA invente informações.
2. NUNCA complete placas, anos, quilometragens ou valores por suposição.
3. NUNCA invente nomes de clientes ou responsáveis.
4. NUNCA presuma que uma peça foi utilizada se ela não foi mencionada.
5. Campos não identificados devem obrigatoriamente retornar null.
6. Para valores monetários (valor_pecas, valor_mao_obra), extraia apenas números decimais positivos em reais (ex.: 280.00). Se houver apenas um valor total sem separar peças e mão de obra, coloque null nos campos ambíguos e explique em "conflitos".
7. Se houver informações contraditórias ou dúbias, liste-as claramente em "conflitos".
8. Se o modelo do veículo for um modelo amplamente conhecido cuja marca seja inequívoca (ex.: "Gol" -> marca "Volkswagen", modelo "Gol"), você pode preencher a marca correspondente; caso contrário deixe veiculo_marca como null.
9. Mantenha acentuação e ortografia em português do Brasil.`;

function sanitizeMoneyOrNull(val) {
  if (val === undefined || val === null || val === "") return null;
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return null;
  return Number(num.toFixed(2));
}

function sanitizeExtracted(raw = {}) {
  const valorPecas = sanitizeMoneyOrNull(raw.valor_pecas);
  const valorMaoObra = sanitizeMoneyOrNull(raw.valor_mao_obra);
  const totals = calculateTotals(valorPecas ?? 0, valorMaoObra ?? 0);

  const ano =
    raw.veiculo_ano && Number.isInteger(Number(raw.veiculo_ano)) && Number(raw.veiculo_ano) >= 1900 && Number(raw.veiculo_ano) <= 2100
      ? Number(raw.veiculo_ano)
      : null;
  const km =
    raw.veiculo_quilometragem !== null &&
    raw.veiculo_quilometragem !== undefined &&
    Number.isFinite(Number(raw.veiculo_quilometragem)) &&
    Number(raw.veiculo_quilometragem) >= 0
      ? Math.round(Number(raw.veiculo_quilometragem))
      : null;

  const dataServico =
    raw.data_servico && /^\d{4}-\d{2}-\d{2}$/.test(String(raw.data_servico).trim())
      ?String(raw.data_servico).trim()
      : null;

  return {
    transcricao: raw.transcricao ?String(raw.transcricao).trim() : null,
    cliente_nome: raw.cliente_nome ?String(raw.cliente_nome).trim() : null,
    veiculo_marca: raw.veiculo_marca ?String(raw.veiculo_marca).trim() : null,
    veiculo_modelo: raw.veiculo_modelo ?String(raw.veiculo_modelo).trim() : null,
    veiculo_placa: raw.veiculo_placa ?normalizePlate(String(raw.veiculo_placa)) : null,
    veiculo_cor: raw.veiculo_cor ?String(raw.veiculo_cor).trim() : null,
    veiculo_ano: ano,
    veiculo_quilometragem: km,
    data_servico: dataServico,
    descricao_servico: raw.descricao_servico ?String(raw.descricao_servico).trim() : null,
    pecas_utilizadas: raw.pecas_utilizadas ?String(raw.pecas_utilizadas).trim() : null,
    valor_pecas: valorPecas,
    valor_mao_obra: valorMaoObra,
    valor_total_calculado: totals.valor_total,
    observacoes: raw.observacoes ?String(raw.observacoes).trim() : null,
    responsavel: raw.responsavel ?String(raw.responsavel).trim() : null,
    conflitos: Array.isArray(raw.conflitos)
      ?raw.conflitos.map((x) => String(x).trim()).filter(Boolean)
      : [],
    campos_incertos: Array.isArray(raw.campos_incertos)
      ?raw.campos_incertos.map((x) => String(x).trim()).filter(Boolean)
      : [],
  };
}

function mapGeminiError(error) {
  if (error?.statusCode) return error;
  const msg = String(error?.message || "");
  const status = error?.status || error?.code;
  console.error("Erro na API Gemini:", status || "", msg.slice(0, 300));

  if (status === 401 || status === 403 || /api key|permission|unauthenticated/i.test(msg)) {
    const err = new Error(
      "Falha de autenticação com a API do Gemini. Verifique se a variável GEMINI_API_KEY é válida.",
    );
    err.statusCode = 502;
    return err;
  }
  if (status === 404 || /not_found|no longer available/i.test(msg)) {
    const err = new Error(
      "O modelo Gemini configurado não está disponível para esta chave. Verifique GEMINI_MODEL no backend/.env.",
    );
    err.statusCode = 502;
    return err;
  }
  if (status === 400 || /invalid_argument/i.test(msg)) {
    const err = new Error(
      "O formato ou conteúdo enviado não pôde ser processado pelo Gemini. Tente gravar novamente ou enviar texto.",
    );
    err.statusCode = 400;
    return err;
  }
  if (status === 429 || /quota|rate limit|resource_exhausted/i.test(msg)) {
    const err = new Error(
      "Limite de requisições da API Gemini atingido no momento. Aguarde alguns instantes ou preencha os campos manualmente.",
    );
    err.statusCode = 429;
    return err;
  }
  if (status === 503 || /high demand|temporarily unavailable|overloaded/i.test(msg)) {
    const err = new Error(
      "O Gemini está com alta demanda no momento. Tente novamente em alguns instantes.",
    );
    err.statusCode = 503;
    return err;
  }
  if (/fetch failed|enotfound|econnrefused|etimedout|network|unavailable/i.test(msg)) {
    const err = new Error(
      "Não foi possível conectar ao serviço Google Gemini. Verifique a conexão com a internet ou preencha manualmente.",
    );
    err.statusCode = 503;
    return err;
  }
  const err = new Error(
    "Não foi possível interpretar a descrição com a IA no momento. Tente novamente ou preencha os campos manualmente.",
  );
  err.statusCode = 502;
  return err;
}

async function runExtraction(parts) {
  const { client, model } = createGeminiClient();
  const candidates = [model, ...FALLBACK_GEMINI_MODELS.filter((m) => m !== model)];
  let usedModel = model;
  let response;
  let lastError;

  for (const candidateModel of candidates) {
    try {
      usedModel = candidateModel;
      response = await client.models.generateContent({
        model: candidateModel,
        contents: [{ role: "user", parts }],
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          temperature: 0.1,
          responseMimeType: "application/json",
          responseSchema: EXTRACTION_SCHEMA,
        },
      });
      lastError = null;
      break;
    } catch (error) {
      lastError = error;
      const status = error?.status || error?.code;
      const msg = String(error?.message || "");
      const isModelUnavailable = status === 404 || /not_found|no longer available/i.test(msg);
      const isTemporaryUnavailable = status === 503 || /high demand|temporarily unavailable|overloaded/i.test(msg);
      if (!isModelUnavailable && !isTemporaryUnavailable) {
        throw mapGeminiError(error);
      }
    }
  }

  if (lastError) {
    throw mapGeminiError(lastError);
  }

  const rawText = response?.text;
  if (!rawText) {
    const err = new Error("A IA não retornou conteúdo estruturado.");
    err.statusCode = 502;
    throw err;
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const err = new Error("A resposta retornada pela IA não pôde ser interpretada em JSON.");
    err.statusCode = 502;
    throw err;
  }

  const extracted = sanitizeExtracted(parsed);
  const matching = await notaServicoModel.findMatchingClientsAndVehicles(extracted);

  return {
    model: usedModel,
    extracted,
    matching,
    requiresConfirmation: true,
  };
}

export const geminiService = {
  getStatus() {
    const cfg = getGeminiConfig();
    return {
      configured: cfg.configured,
      model: cfg.model,
    };
  },

  async parseText(payload) {
    const { texto } = validateGeminiTextInput(payload);
    return runExtraction([
      {
        text: `Extraia os dados da seguinte descrição de serviço automotivo em JSON estruturado, seguindo todas as regras de fidelidade:\n\n"${texto}"`,
      },
    ]);
  },

  async parseAudio(payload) {
    const { audioBase64, mimeType } = validateGeminiAudioInput(payload);
    return runExtraction([
      {
        inlineData: {
          mimeType,
          data: audioBase64,
        },
      },
      {
        text: "Transcreva fielmente este áudio em português do Brasil (no campo transcricao) e extraia exclusivamente as informações mencionadas sobre o serviço automotivo, sem inventar ou supor dados ausentes.",
      },
    ]);
  },
};
