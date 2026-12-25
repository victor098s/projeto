import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  FileText,
  Plus,
  Search,
  Eye,
  Pencil,
  Printer,
  FileDown,
  Sparkles,
  Mic,
  Square,
  Upload,
  Trash2,
  ArrowLeft,
  Check,
  AlertTriangle,
  Archive,
  X,
  Filter,
  Copy,
  RefreshCw,
} from "lucide-react";
import { Header, Stat, Modal, Empty } from "./shared.jsx";
import logoOficina from "../assets/logo_oficinajr-certo.png";
import { apiInvoke } from "../api/client.js";

const nativeApi = window.oficina;

const todayStr = () => {
  const d = new Date();
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
};

const brDate = (s) => {
  if (!s) return "—";
  const str = String(s).slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const [y, m, d] = str.split("-");
    return `${d}/${m}/${y}`;
  }
  const dt = new Date(s);
  return Number.isNaN(dt.getTime())
    ? String(s)
    : dt.toLocaleDateString("pt-BR");
};

const brMoney = (v) =>
  Number(v || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

function parseMoneyInputToCents(val) {
  if (val === "" || val === null || val === undefined) return 0;
  if (typeof val === "number")
    return Number.isFinite(val) && val >= 0 ? Math.round(val * 100) : 0;
  const cleaned = String(val).replace(/R\$/gi, "").replace(/\s+/g, "").trim();
  if (!cleaned) return 0;
  const hasComma = cleaned.includes(",");
  const hasDot = cleaned.includes(".");
  let numStr = cleaned;
  if (hasComma && hasDot) {
    numStr =
      cleaned.lastIndexOf(",") > cleaned.lastIndexOf(".")
        ? cleaned.replace(/\./g, "").replace(",", ".")
        : cleaned.replace(/,/g, "");
  } else if (hasComma) {
    numStr = cleaned.replace(",", ".");
  }
  const num = Number(numStr);
  return Number.isFinite(num) && num >= 0 ? Math.round(num * 100) : 0;
}

const emptyNotaForm = () => ({
  id_nota: null,
  id_cliente: "",
  id_veiculo: "",
  cliente_nome: "",
  cliente_telefone: "",
  cliente_documento: "",
  veiculo_marca: "",
  veiculo_modelo: "",
  veiculo_placa: "",
  veiculo_cor: "",
  veiculo_ano_fabricacao: "",
  veiculo_ano_modelo: "",
  veiculo_quilometragem: "",
  data_servico: todayStr(),
  descricao_servico: "",
  pecas_utilizadas: "",
  valor_pecas: "0.00",
  valor_mao_obra: "0.00",
  observacoes: "",
  responsavel: "",
  status: "Emitida",
  status_pagamento: "A pagar",
});

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || "");
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () =>
      reject(new Error("Não foi possível ler o arquivo de áudio."));
    reader.readAsDataURL(blob);
  });
}

function statusTagClass(status) {
  if (status === "Emitida") return "green";
  if (status === "Rascunho") return "amber";
  if (status === "Cancelada") return "red";
  return "";
}

function paymentTagClass(status) {
  return status === "Pago" ? "green" : "amber";
}

function GeminiAssistantPanel({ clients, onApply, onClose, flash }) {
  const [tab, setTab] = useState("text");
  const [textInput, setTextInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [geminiStatus, setGeminiStatus] = useState({
    configured: true,
    model: "",
  });
  const [aiResult, setAiResult] = useState(null);
  const [pickedClientId, setPickedClientId] = useState("");
  const [pickedVehicleId, setPickedVehicleId] = useState("");

  // Audio recording state
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [audioBlob, setAudioBlob] = useState(null);
  const [audioUrl, setAudioUrl] = useState("");
  const [audioMime, setAudioMime] = useState("audio/webm");
  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);
  const streamRef = useRef(null);

  useEffect(() => {
    api
      .invoke("gemini.status")
      .then((s) => s && setGeminiStatus(s))
      .catch(() => {});

    return () => {
      clearInterval(timerRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, []);

  function resetAudio() {
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    setAudioBlob(null);
    setAudioUrl("");
    setSeconds(0);
  }

  async function startRecording() {
    setErrorMsg("");
    resetAudio();
    if (
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setErrorMsg("Gravação de áudio não suportada neste ambiente.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const preferredMime = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/ogg;codecs=opus",
        "audio/mp4",
      ].find((m) => MediaRecorder.isTypeSupported(m));
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data?.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const mime = recorder.mimeType || preferredMime || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: mime });
        if (blob.size === 0) {
          setErrorMsg(
            "Nenhum som capturado na gravação. Verifique o microfone.",
          );
        } else {
          setAudioBlob(blob);
          setAudioMime(mime);
          setAudioUrl(URL.createObjectURL(blob));
        }
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      };
      recorder.onerror = () => {
        setErrorMsg("Erro durante a gravação do áudio.");
        setRecording(false);
        clearInterval(timerRef.current);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setSeconds(0);
      timerRef.current = setInterval(() => setSeconds((s) => s + 1), 1000);
    } catch (err) {
      if (
        err?.name === "NotAllowedError" ||
        err?.name === "PermissionDeniedError"
      ) {
        setErrorMsg(
          "Permissão de microfone negada. Autorize o microfone ou envie um arquivo de áudio.",
        );
      } else if (err?.name === "NotFoundError") {
        setErrorMsg("Nenhum microfone conectado foi encontrado.");
      } else {
        setErrorMsg(err?.message || "Não foi possível iniciar a gravação.");
      }
    }
  }

  function stopRecording() {
    clearInterval(timerRef.current);
    setRecording(false);
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== "inactive"
    ) {
      mediaRecorderRef.current.stop();
    }
  }

  function handleAudioUpload(e) {
    setErrorMsg("");
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("audio/")) {
      setErrorMsg(
        "Arquivo incompatível. Selecione um arquivo de áudio (MP3, WAV, OGG, WebM, M4A).",
      );
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setErrorMsg("O arquivo de áudio excede o limite de 15 MB.");
      return;
    }
    resetAudio();
    setAudioBlob(file);
    setAudioMime(file.type);
    setAudioUrl(URL.createObjectURL(file));
  }

  function handleAiResponse(res) {
    setAiResult(res);
    const sugClient = res?.matching?.suggestedClientId
      ? String(res.matching.suggestedClientId)
      : "";
    const sugVehicle = res?.matching?.suggestedVehicleId
      ? String(res.matching.suggestedVehicleId)
      : "";
    setPickedClientId(sugClient);
    setPickedVehicleId(sugVehicle);
  }

  async function analyzeText() {
    setErrorMsg("");
    if (textInput.trim().length < 5) {
      setErrorMsg(
        "Escreva uma descrição do serviço com pelo menos 5 caracteres.",
      );
      return;
    }
    setLoading(true);
    try {
      const res = await apiInvoke("gemini.parseText", { texto: textInput });
      handleAiResponse(res);
      flash("Análise concluída! Confira as sugestões antes de aplicar.");
    } catch (err) {
      setErrorMsg(err.message || "Falha ao consultar o Gemini.");
    } finally {
      setLoading(false);
    }
  }

  async function analyzeAudio() {
    setErrorMsg("");
    if (!audioBlob) {
      setErrorMsg("Grave ou selecione um áudio antes de enviar.");
      return;
    }
    setLoading(true);
    try {
      const audioBase64 = await blobToBase64(audioBlob);
      const res = await apiInvoke("gemini.parseAudio", {
        audioBase64,
        mimeType: audioMime,
      });
      handleAiResponse(res);
      flash("Áudio transcrito e organizado! Revise antes de salvar.");
    } catch (err) {
      setErrorMsg(err.message || "Falha ao processar o áudio com o Gemini.");
    } finally {
      setLoading(false);
    }
  }

  const chosenClientObj = useMemo(
    () => clients.find((c) => String(c.id) === String(pickedClientId)),
    [clients, pickedClientId],
  );

  const availableVehicles = useMemo(() => {
    if (chosenClientObj) return chosenClientObj.veiculos || [];
    return aiResult?.matching?.vehicleCandidates || [];
  }, [chosenClientObj, aiResult]);

  function applyToForm() {
    if (!aiResult?.extracted) return;
    const ext = aiResult.extracted;
    const clientObj =
      clients.find((c) => String(c.id) === String(pickedClientId)) || null;
    const vehicleObj =
      (clientObj?.veiculos || []).find(
        (v) => String(v.id) === String(pickedVehicleId),
      ) ||
      (aiResult.matching?.vehicleCandidates || []).find(
        (v) => String(v.id) === String(pickedVehicleId),
      ) ||
      null;

    onApply({
      extracted: ext,
      clientObj,
      vehicleObj,
    });
  }

  return (
    <section className="panel ai-panel">
      <div className="panel-head">
        <div className="ai-title-row">
          <span className="ai-badge">
            <Sparkles size={15} /> Assistente Gemini
          </span>
          <div>
            <h2>Preenchimento inteligente com IA</h2>
            <small>
              Descreva o serviço por texto ou áudio. A IA estrutura os campos
              sem inventar dados e você revisa tudo antes de salvar.
            </small>
          </div>
        </div>
        <button
          type="button"
          className="icon-button"
          onClick={onClose}
          title="Fechar assistente"
        >
          <X size={16} />
        </button>
      </div>

      {!geminiStatus.configured && (
        <div className="ai-warning">
          <AlertTriangle size={16} />
          <div>
            <b>Variável GEMINI_API_KEY não configurada no backend.</b>
            <small>
              Adicione <code>GEMINI_API_KEY=sua_chave</code> no arquivo{" "}
              <code>backend/.env</code> e reinicie o aplicativo para usar a IA.
              Você ainda pode preencher a nota manualmente normalmente.
            </small>
          </div>
        </div>
      )}

      <div className="ai-mode-tabs">
        <button
          type="button"
          className={tab === "text" ? "on" : ""}
          onClick={() => setTab("text")}
        >
          Descrever por Texto
        </button>
        <button
          type="button"
          className={tab === "audio" ? "on" : ""}
          onClick={() => setTab("audio")}
        >
          <Mic size={14} /> Gravar ou Enviar Áudio
        </button>
      </div>

      {tab === "text" ? (
        <div className="ai-input-box">
          <textarea
            rows={3}
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
            placeholder="Ex.: Foi realizado um serviço no Gol do João, branco, ano 2015, placa ABC1D23. Foram utilizados quatro litros de óleo e um filtro. O valor das peças foi 280 reais e a mão de obra ficou em 150 reais."
          />
          <div className="ai-actions-row">
            <button
              type="button"
              className="secondary"
              onClick={() =>
                setTextInput(
                  "Foi realizado um serviço no Gol do João, branco, ano 2015, placa ABC1D23. Foram utilizados quatro litros de óleo e um filtro. O valor das peças foi 280 reais e a mão de obra ficou em 150 reais.",
                )
              }
            >
              Usar texto de exemplo
            </button>
            <button
              type="button"
              className="ai-primary-btn"
              disabled={loading}
              onClick={analyzeText}
            >
              <Sparkles size={15} />
              {loading ? "Organizando com Gemini..." : "Organizar com IA"}
            </button>
          </div>
        </div>
      ) : (
        <div className="ai-input-box">
          <div className="audio-controls">
            {!recording ? (
              <button
                type="button"
                className="ai-primary-btn"
                onClick={startRecording}
                disabled={loading}
              >
                <Mic size={15} /> Gravar áudio
              </button>
            ) : (
              <button
                type="button"
                className="danger-btn"
                onClick={stopRecording}
              >
                <Square size={14} /> Parar gravação (
                {String(Math.floor(seconds / 60)).padStart(2, "0")}:
                {String(seconds % 60).padStart(2, "0")})
              </button>
            )}

            <label className="secondary upload-label">
              <Upload size={14} /> Enviar arquivo de áudio
              <input
                type="file"
                accept="audio/*"
                hidden
                onChange={handleAudioUpload}
              />
            </label>

            {audioUrl && (
              <button
                type="button"
                className="secondary"
                onClick={resetAudio}
                disabled={loading}
              >
                <Trash2 size={14} /> Cancelar áudio
              </button>
            )}
          </div>

          {recording && (
            <div className="recording-indicator">
              <span className="pulse-dot" /> Gravando áudio do microfone... fale
              naturalmente os detalhes do serviço.
            </div>
          )}

          {audioUrl && (
            <div className="audio-preview-bar">
              <audio controls src={audioUrl} />
              <button
                type="button"
                className="ai-primary-btn"
                onClick={analyzeAudio}
                disabled={loading}
              >
                <Sparkles size={15} />
                {loading ? "Processando áudio..." : "Enviar áudio para IA"}
              </button>
            </div>
          )}
        </div>
      )}

      {errorMsg && (
        <div className="ai-error">
          <AlertTriangle size={15} /> {errorMsg}
        </div>
      )}

      {aiResult && (
        <div className="ai-review-box">
          {aiResult.extracted.transcricao && (
            <div className="ai-transcription">
              <small>Transcrição / resumo interpretado:</small>
              <p>{aiResult.extracted.transcricao}</p>
            </div>
          )}

          {(aiResult.extracted.conflitos?.length > 0 ||
            aiResult.extracted.campos_incertos?.length > 0) && (
            <div className="ai-warning">
              <AlertTriangle size={16} />
              <div>
                <b>Atenção — confirme antes de aplicar:</b>
                {aiResult.extracted.conflitos?.map((c, i) => (
                  <small key={`c-${i}`}>• Conflito: {c}</small>
                ))}
                {aiResult.extracted.campos_incertos?.length > 0 && (
                  <small>
                    • Campos incertos/não informados:{" "}
                    {aiResult.extracted.campos_incertos.join(", ")}
                  </small>
                )}
              </div>
            </div>
          )}

          <div className="ai-matching-grid">
            <div className="inset">
              <b>Correspondência de Cliente no PostgreSQL</b>
              {aiResult.matching.clientAmbiguous && (
                <small className="warn-text">
                  Vários clientes com nome semelhante foram encontrados.
                  Selecione manualmente qual deseja vincular:
                </small>
              )}
              {aiResult.matching.clientCandidates?.length ? (
                <div className="candidate-list">
                  {aiResult.matching.clientCandidates.map((c) => (
                    <label key={c.id} className="candidate-item">
                      <input
                        type="radio"
                        name="ai-client-match"
                        checked={String(pickedClientId) === String(c.id)}
                        onChange={() => {
                          setPickedClientId(String(c.id));
                          if (c.veiculos?.length === 1) {
                            setPickedVehicleId(String(c.veiculos[0].id));
                          } else {
                            setPickedVehicleId("");
                          }
                        }}
                      />
                      <div>
                        <span>{c.nome}</span>
                        <small>
                          {c.whatsapp || c.telefone || "Sem telefone"} ·{" "}
                          {c.reasons?.join(", ")}
                        </small>
                      </div>
                    </label>
                  ))}
                  <label className="candidate-item">
                    <input
                      type="radio"
                      name="ai-client-match"
                      checked={!pickedClientId}
                      onChange={() => {
                        setPickedClientId("");
                        setPickedVehicleId("");
                      }}
                    />
                    <div>
                      <span>Não vincular (preenchimento manual)</span>
                      <small>
                        Usar apenas o nome/telefone extraído no texto
                      </small>
                    </div>
                  </label>
                </div>
              ) : (
                <small>
                  Nenhum cliente cadastrado correspondeu a “
                  {aiResult.extracted.cliente_nome || "não informado"}”. Os
                  dados serão preenchidos manualmente para revisão.
                </small>
              )}
            </div>

            <div className="inset">
              <b>Correspondência de Veículo</b>
              {aiResult.matching.vehicleAmbiguous && (
                <small className="warn-text">
                  Mais de um veículo parecido encontrado. Confirme qual é o
                  veículo:
                </small>
              )}
              {availableVehicles.length ? (
                <div className="candidate-list">
                  {availableVehicles.map((v) => (
                    <label key={v.id} className="candidate-item">
                      <input
                        type="radio"
                        name="ai-vehicle-match"
                        checked={String(pickedVehicleId) === String(v.id)}
                        onChange={() => {
                          setPickedVehicleId(String(v.id));
                          if (!pickedClientId && v.cliente_id) {
                            setPickedClientId(String(v.cliente_id));
                          }
                        }}
                      />
                      <div>
                        <span>
                          {v.marca} {v.modelo} · {v.placa}
                        </span>
                        <small>
                          {v.cor || "Cor N/I"} ·{" "}
                          {v.ano_modelo || v.ano_fabricacao || "Ano N/I"}
                          {v.proprietario ? ` · ${v.proprietario}` : ""}
                        </small>
                      </div>
                    </label>
                  ))}
                  <label className="candidate-item">
                    <input
                      type="radio"
                      name="ai-vehicle-match"
                      checked={!pickedVehicleId}
                      onChange={() => setPickedVehicleId("")}
                    />
                    <div>
                      <span>Usar apenas dados descritos (sem vincular)</span>
                    </div>
                  </label>
                </div>
              ) : (
                <small>
                  Nenhum veículo cadastrado correspondente encontrado.
                  Preenchimento manual disponível.
                </small>
              )}
            </div>
          </div>

          <div className="ai-apply-bar">
            <small>
              Nenhuma nota é salva automaticamente. Revise os campos no
              formulário após aplicar.
            </small>
            <button type="button" className="primary" onClick={applyToForm}>
              <Check size={15} /> Aplicar dados no formulário
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function NotaServicoForm({ initialNota, clients, onCancel, onSaved, flash }) {
  const [form, setForm] = useState(() => {
    if (!initialNota) return emptyNotaForm();
    return {
      ...emptyNotaForm(),
      ...initialNota,
      id_cliente: initialNota.id_cliente ? String(initialNota.id_cliente) : "",
      id_veiculo: initialNota.id_veiculo ? String(initialNota.id_veiculo) : "",
      veiculo_ano_fabricacao: initialNota.veiculo_ano_fabricacao ?? "",
      veiculo_ano_modelo: initialNota.veiculo_ano_modelo ?? "",
      veiculo_quilometragem: initialNota.veiculo_quilometragem ?? "",
      valor_pecas: Number(initialNota.valor_pecas || 0).toFixed(2),
      valor_mao_obra: Number(initialNota.valor_mao_obra || 0).toFixed(2),
    };
  });
  const [showAi, setShowAi] = useState(false);
  const [clientFilter, setClientFilter] = useState("");
  const [saving, setSaving] = useState(false);

  const setField = (k, v) => setForm((prev) => ({ ...prev, [k]: v }));

  const filteredClients = useMemo(() => {
    const q = clientFilter.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter((c) =>
      `${c.nome} ${c.whatsapp || ""} ${c.telefone || ""}`
        .toLowerCase()
        .includes(q),
    );
  }, [clients, clientFilter]);

  const selectedClient = useMemo(
    () => clients.find((c) => String(c.id) === String(form.id_cliente)) || null,
    [clients, form.id_cliente],
  );

  const clientVehicles = selectedClient?.veiculos || [];

  function handleSelectClient(clientId) {
    if (!clientId) {
      setForm((prev) => ({
        ...prev,
        id_cliente: "",
        id_veiculo: "",
      }));
      return;
    }
    const c = clients.find((x) => String(x.id) === String(clientId));
    if (!c) return;
    const firstVehicle = c.veiculos?.[0] || null;
    setForm((prev) => ({
      ...prev,
      id_cliente: String(c.id),
      cliente_nome: c.nome,
      cliente_telefone: c.whatsapp || c.telefone || "",
      cliente_documento: c.documento || "",
      ...(firstVehicle
        ? {
            id_veiculo: String(firstVehicle.id),
            veiculo_marca: firstVehicle.marca || "",
            veiculo_modelo: firstVehicle.modelo || "",
            veiculo_placa: firstVehicle.placa || "",
            veiculo_cor: firstVehicle.cor || "",
            veiculo_ano_fabricacao: firstVehicle.ano_fabricacao ?? "",
            veiculo_ano_modelo: firstVehicle.ano_modelo ?? "",
            veiculo_quilometragem: firstVehicle.quilometragem ?? "",
          }
        : {
            id_veiculo: "",
          }),
    }));
  }

  function handleSelectVehicle(vehicleId) {
    if (!vehicleId) {
      setField("id_veiculo", "");
      return;
    }
    const v = clientVehicles.find((x) => String(x.id) === String(vehicleId));
    if (!v) return;
    setForm((prev) => ({
      ...prev,
      id_veiculo: String(v.id),
      veiculo_marca: v.marca || "",
      veiculo_modelo: v.modelo || "",
      veiculo_placa: v.placa || "",
      veiculo_cor: v.cor || "",
      veiculo_ano_fabricacao: v.ano_fabricacao ?? "",
      veiculo_ano_modelo: v.ano_modelo ?? "",
      veiculo_quilometragem: v.quilometragem ?? "",
    }));
  }

  function handleApplyAi({ extracted, clientObj, vehicleObj }) {
    setForm((prev) => ({
      ...prev,
      id_cliente: clientObj ? String(clientObj.id) : "",
      id_veiculo: vehicleObj ? String(vehicleObj.id) : "",
      cliente_nome:
        clientObj?.nome || extracted.cliente_nome || prev.cliente_nome,
      cliente_telefone:
        clientObj?.whatsapp ||
        clientObj?.telefone ||
        extracted.cliente_telefone ||
        prev.cliente_telefone,
      cliente_documento: clientObj?.documento || prev.cliente_documento,
      veiculo_marca:
        vehicleObj?.marca || extracted.veiculo_marca || prev.veiculo_marca,
      veiculo_modelo:
        vehicleObj?.modelo || extracted.veiculo_modelo || prev.veiculo_modelo,
      veiculo_placa:
        vehicleObj?.placa || extracted.veiculo_placa || prev.veiculo_placa,
      veiculo_cor: vehicleObj?.cor || extracted.veiculo_cor || prev.veiculo_cor,
      veiculo_ano_fabricacao:
        vehicleObj?.ano_fabricacao ??
        extracted.veiculo_ano ??
        prev.veiculo_ano_fabricacao,
      veiculo_ano_modelo:
        vehicleObj?.ano_modelo ??
        extracted.veiculo_ano ??
        prev.veiculo_ano_modelo,
      veiculo_quilometragem:
        extracted.veiculo_quilometragem ??
        vehicleObj?.quilometragem ??
        prev.veiculo_quilometragem,
      data_servico: extracted.data_servico || prev.data_servico,
      descricao_servico: extracted.descricao_servico || prev.descricao_servico,
      pecas_utilizadas: extracted.pecas_utilizadas ?? prev.pecas_utilizadas,
      valor_pecas:
        extracted.valor_pecas !== null && extracted.valor_pecas !== undefined
          ? Number(extracted.valor_pecas).toFixed(2)
          : prev.valor_pecas,
      valor_mao_obra:
        extracted.valor_mao_obra !== null &&
        extracted.valor_mao_obra !== undefined
          ? Number(extracted.valor_mao_obra).toFixed(2)
          : prev.valor_mao_obra,
      observacoes: extracted.observacoes ?? prev.observacoes,
      responsavel: extracted.responsavel || prev.responsavel,
    }));
    setShowAi(false);
    flash(
      "Dados aplicados no formulário. Revise todos os campos antes de salvar.",
    );
  }

  const pecasCents = parseMoneyInputToCents(form.valor_pecas);
  const maoObraCents = parseMoneyInputToCents(form.valor_mao_obra);
  const totalValue = (pecasCents + maoObraCents) / 100;

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const saved = await apiInvoke("nota.save", {
        ...form,
        id_cliente: form.id_cliente ? Number(form.id_cliente) : null,
        id_veiculo: form.id_veiculo ? Number(form.id_veiculo) : null,
        valor_pecas: pecasCents / 100,
        valor_mao_obra: maoObraCents / 100,
      });
      flash(`Nota ${saved.numero_nota} salva com sucesso!`);
      onSaved(saved);
    } catch (err) {
      flash(err.message || "Erro ao salvar a nota de serviço.", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <header className="page-head">
        <button type="button" className="icon-button" onClick={onCancel}>
          <ArrowLeft size={17} />
        </button>
        <div>
          <h1>
            {form.id_nota
              ? `Editar Nota de Serviço · ${form.numero_nota}`
              : "Nova Nota de Serviço"}
          </h1>
          <p>
            Selecione o cliente e veículo cadastrados ou utilize o preenchimento
            inteligente com Gemini.
          </p>
        </div>
        <button
          type="button"
          className="ai-highlight-btn"
          onClick={() => setShowAi((s) => !s)}
        >
          <Sparkles size={16} /> Preencher com IA
        </button>
      </header>

      {showAi && (
        <GeminiAssistantPanel
          clients={clients}
          onApply={handleApplyAi}
          onClose={() => setShowAi(false)}
          flash={flash}
        />
      )}

      <form onSubmit={handleSubmit} className="nota-form-grid">
        {/* 3.1 Dados do cliente */}
        <section className="panel form-section">
          <div className="panel-head">
            <div>
              <h2>3.1 Dados do cliente</h2>
              <small>
                Selecione um cliente existente no PostgreSQL ou pesquise por
                nome/telefone
              </small>
            </div>
            {form.id_cliente && (
              <button
                type="button"
                className="secondary"
                onClick={() => handleSelectClient("")}
              >
                Usar preenchimento manual
              </button>
            )}
          </div>

          <div className="form-two">
            <label>
              Pesquisar cliente (nome ou telefone)
              <input
                value={clientFilter}
                onChange={(e) => setClientFilter(e.target.value)}
                placeholder="Digite nome ou telefone para filtrar..."
              />
            </label>
            <label>
              Selecionar cliente cadastrado
              <select
                value={form.id_cliente}
                onChange={(e) => handleSelectClient(e.target.value)}
              >
                <option value="">
                  {filteredClients.length
                    ? "— Selecione um cliente ou preencha manualmente —"
                    : "Nenhum cliente encontrado na pesquisa"}
                </option>
                {filteredClients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}{" "}
                    {c.whatsapp || c.telefone
                      ? `· ${c.whatsapp || c.telefone}`
                      : ""}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="form-three">
            <label>
              Nome do cliente *
              <input
                required
                value={form.cliente_nome}
                onChange={(e) => setField("cliente_nome", e.target.value)}
                readOnly={Boolean(form.id_cliente)}
                placeholder="Nome completo do cliente"
              />
            </label>
            <label>
              Telefone
              <input
                value={form.cliente_telefone}
                onChange={(e) => setField("cliente_telefone", e.target.value)}
                readOnly={Boolean(form.id_cliente)}
                placeholder="(11) 99999-0000"
              />
            </label>
            <label>
              CPF / Documento (se disponível)
              <input
                value={form.cliente_documento}
                onChange={(e) => setField("cliente_documento", e.target.value)}
                readOnly={Boolean(form.id_cliente)}
                placeholder="Não informado"
              />
            </label>
          </div>
        </section>

        {/* 3.2 Dados do veículo */}
        <section className="panel form-section">
          <div className="panel-head">
            <div>
              <h2>3.2 Dados do veículo</h2>
              <small>
                {selectedClient
                  ? `Veículos vinculados a ${selectedClient.nome}`
                  : "Selecione um cliente acima para carregar seus veículos ou informe manualmente"}
              </small>
            </div>
          </div>

          {selectedClient && (
            <label>
              Veículo vinculado ao cliente
              <select
                value={form.id_veiculo}
                onChange={(e) => handleSelectVehicle(e.target.value)}
              >
                <option value="">
                  — Selecione o veículo ou informe manualmente —
                </option>
                {clientVehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.marca} {v.modelo} · {v.placa} {v.cor ? `(${v.cor})` : ""}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="form-three">
            <label>
              Marca
              <input
                value={form.veiculo_marca}
                onChange={(e) => setField("veiculo_marca", e.target.value)}
                placeholder="Ex: Volkswagen"
              />
            </label>
            <label>
              Modelo
              <input
                value={form.veiculo_modelo}
                onChange={(e) => setField("veiculo_modelo", e.target.value)}
                placeholder="Ex: Gol"
              />
            </label>
            <label>
              Placa
              <input
                value={form.veiculo_placa}
                onChange={(e) =>
                  setField("veiculo_placa", e.target.value.toUpperCase())
                }
                placeholder="ABC1D23"
              />
            </label>
            <label>
              Cor
              <input
                value={form.veiculo_cor}
                onChange={(e) => setField("veiculo_cor", e.target.value)}
                placeholder="Ex: Branco"
              />
            </label>
            <label>
              Ano de fabricação
              <input
                type="number"
                min="1900"
                max="2100"
                value={form.veiculo_ano_fabricacao}
                onChange={(e) =>
                  setField("veiculo_ano_fabricacao", e.target.value)
                }
                placeholder="Ex: 2015"
              />
            </label>
            <label>
              Ano do modelo
              <input
                type="number"
                min="1900"
                max="2100"
                value={form.veiculo_ano_modelo}
                onChange={(e) => setField("veiculo_ano_modelo", e.target.value)}
                placeholder="Ex: 2015"
              />
            </label>
            <label>
              Quilometragem (km)
              <input
                type="number"
                min="0"
                value={form.veiculo_quilometragem}
                onChange={(e) =>
                  setField("veiculo_quilometragem", e.target.value)
                }
                placeholder="Ex: 85000"
              />
            </label>
          </div>
        </section>

        {/* 3.3 Informações do serviço */}
        <section className="panel form-section">
          <div className="panel-head">
            <div>
              <h2>3.3 Informações do serviço</h2>
              <small>
                Detalhe os serviços realizados e todas as peças utilizadas
              </small>
            </div>
          </div>

          <div className="form-three">
            <label>
              Data do serviço *
              <input
                type="date"
                required
                value={form.data_servico}
                onChange={(e) => setField("data_servico", e.target.value)}
              />
            </label>
            <label>
              Responsável pelo serviço
              <input
                value={form.responsavel}
                onChange={(e) => setField("responsavel", e.target.value)}
                placeholder="Ex: Juninho"
              />
            </label>
            <label>
              Status da nota
              <select
                value={form.status}
                onChange={(e) => setField("status", e.target.value)}
              >
                <option value="Emitida">Emitida</option>
                <option value="Rascunho">Rascunho</option>
              </select>
            </label>
            <label>
              Pagamento
              <select
                value={form.status_pagamento || "A pagar"}
                onChange={(e) => setField("status_pagamento", e.target.value)}
              >
                <option value="A pagar">A pagar</option>
                <option value="Pago">Pago</option>
              </select>
            </label>
          </div>

          <label>
            Descrição dos serviços realizados *
            <textarea
              required
              rows={3}
              value={form.descricao_servico}
              onChange={(e) => setField("descricao_servico", e.target.value)}
              placeholder="Descreva os procedimentos realizados no veículo..."
            />
          </label>

          <label>
            Peças utilizadas (itens descritos)
            <textarea
              rows={3}
              value={form.pecas_utilizadas}
              onChange={(e) => setField("pecas_utilizadas", e.target.value)}
              placeholder="Liste as peças utilizadas (ex.: 4 litros de óleo 5W30, 1 filtro de óleo, 1 filtro de ar...)"
            />
          </label>

          <label>
            Observações adicionais
            <textarea
              rows={2}
              value={form.observacoes}
              onChange={(e) => setField("observacoes", e.target.value)}
              placeholder="Garantia, recomendações para próxima revisão, observações técnicas..."
            />
          </label>
        </section>

        {/* 3.4 Valores */}
        <section className="panel form-section">
          <div className="panel-head">
            <div>
              <h2>3.4 Valores</h2>
              <small>
                O relatório apresenta o valor consolidado de peças, mão de obra
                e total
              </small>
            </div>
          </div>

          <div className="form-three values-row">
            <label>
              Valor total das peças (R$)
              <input
                type="number"
                step="0.01"
                min="0"
                value={form.valor_pecas}
                onChange={(e) => setField("valor_pecas", e.target.value)}
              />
            </label>
            <label>
              Valor da mão de obra (R$)
              <input
                type="number"
                step="0.01"
                min="0"
                value={form.valor_mao_obra}
                onChange={(e) => setField("valor_mao_obra", e.target.value)}
              />
            </label>
            <div className="total-display">
              <small>Valor total do serviço</small>
              <strong>{brMoney(totalValue)}</strong>
            </div>
          </div>
        </section>

        <div className="form-actions">
          <button type="button" className="secondary" onClick={onCancel}>
            Cancelar
          </button>
          <button type="submit" className="primary" disabled={saving}>
            <Check size={15} />
            {saving
              ? "Salvando..."
              : form.id_nota
                ? "Atualizar Nota de Serviço"
                : "Salvar Nota de Serviço"}
          </button>
        </div>
      </form>
    </>
  );
}

function PaperReportPreview({ nota, settings, compact = false }) {
  const subtitle = [settings?.cidade, settings?.horario]
    .filter(Boolean)
    .join(" | ");
  const vehicleName =
    [nota.veiculo_marca, nota.veiculo_modelo].filter(Boolean).join(" ") || "—";
  const ano =
    nota.veiculo_ano_fabricacao &&
    nota.veiculo_ano_modelo &&
    nota.veiculo_ano_fabricacao !== nota.veiculo_ano_modelo
      ? `${nota.veiculo_ano_fabricacao}/${nota.veiculo_ano_modelo}`
      : nota.veiculo_ano_modelo || nota.veiculo_ano_fabricacao || "—";

  return (
    <div className={`paper-sheet ${compact ? "compact" : ""}`}>
      <div className="paper-header">
        <div className="paper-brand">
          <img src={logoOficina} alt="Oficina JR" className="paper-logo" />
          <small>{subtitle || "Gestão Automotiva"}</small>
        </div>
        <div className="paper-meta">
          <strong>RELATÓRIO DE SERVIÇO</strong>
          <span>Nota Nº {nota.numero_nota}</span>
          <small>Emissão: {brDate(nota.data_emissao)}</small>
        </div>
      </div>

      <div className={compact ? "paper-two-col" : "paper-stack"}>
        <div className="paper-box">
          <div className="paper-box-title">DADOS DO CLIENTE</div>
          <div className="paper-kv">
            <div>
              <small>Nome</small>
              <span>{nota.cliente_nome || "—"}</span>
            </div>
            <div>
              <small>Telefone</small>
              <span>{nota.cliente_telefone || "—"}</span>
            </div>
            {nota.cliente_documento && (
              <div>
                <small>CPF / Doc</small>
                <span>{nota.cliente_documento}</span>
              </div>
            )}
          </div>
        </div>

        <div className="paper-box">
          <div className="paper-box-title">DADOS DO VEÍCULO</div>
          <div className="paper-kv">
            <div>
              <small>Marca e modelo</small>
              <span>{vehicleName}</span>
            </div>
            <div>
              <small>Placa</small>
              <span>{nota.veiculo_placa || "—"}</span>
            </div>
            <div>
              <small>Cor</small>
              <span>{nota.veiculo_cor || "—"}</span>
            </div>
            <div>
              <small>Ano</small>
              <span>{ano}</span>
            </div>
            <div>
              <small>Quilometragem</small>
              <span>
                {nota.veiculo_quilometragem !== null &&
                nota.veiculo_quilometragem !== undefined
                  ? `${Number(nota.veiculo_quilometragem).toLocaleString("pt-BR")} km`
                  : "—"}
              </span>
            </div>
            <div>
              <small>Data do serviço</small>
              <span>{brDate(nota.data_servico)}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="paper-box">
        <div className="paper-box-title">SERVIÇOS REALIZADOS</div>
        <p>
          <b>Descrição:</b> {nota.descricao_servico || "—"}
        </p>
        <p>
          <b>Peças utilizadas:</b>{" "}
          {nota.pecas_utilizadas || "Nenhuma peça registrada."}
        </p>
        {nota.observacoes && (
          <p>
            <b>Observações:</b> {nota.observacoes}
          </p>
        )}
      </div>

      <div className="paper-fin">
        <div>
          <small>Peças</small>
          <b>{brMoney(nota.valor_pecas)}</b>
        </div>
        <div>
          <small>Mão de obra</small>
          <b>{brMoney(nota.valor_mao_obra)}</b>
        </div>
        <div className="total">
          <small>Total do serviço</small>
          <b>{brMoney(nota.valor_total)}</b>
        </div>
      </div>

      <div className="paper-footer">
        <div className="paper-resp">
          <span>
            <b>Responsável:</b> {nota.responsavel || "Não informado"}
          </span>
          <span>Data: {brDate(nota.data_servico)}</span>
        </div>
        <div className="paper-sigs">
          <span>Assinatura do Responsável</span>
          <span>Assinatura do Cliente</span>
        </div>
      </div>
    </div>
  );
}

function NotaPreviewModal({
  nota,
  allNotes,
  settings,
  initialMode = "a5",
  close,
  flash,
}) {
  const [mode, setMode] = useState(initialMode);
  const [doubleType, setDoubleType] = useState("copy"); // copy | different
  const [secondNoteId, setSecondNoteId] = useState(() => {
    const other = allNotes.find((n) => n.id_nota !== nota.id_nota);
    return other ? String(other.id_nota) : String(nota.id_nota);
  });
  const [printers, setPrinters] = useState([]);
  const [selectedPrinter, setSelectedPrinter] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .getPrinters?.()
      .then((list) => {
        if (Array.isArray(list)) {
          setPrinters(list);
          const def = list.find((p) => p.isDefault);
          if (def) setSelectedPrinter(def.name);
        }
      })
      .catch(() => {});
  }, []);

  const secondNota = useMemo(() => {
    if (doubleType === "copy") return nota;
    return (
      allNotes.find((n) => String(n.id_nota) === String(secondNoteId)) || nota
    );
  }, [doubleType, secondNoteId, allNotes, nota]);

  const ids = useMemo(
    () =>
      mode === "a4-double"
        ? [nota.id_nota, secondNota.id_nota]
        : [nota.id_nota],
    [mode, nota.id_nota, secondNota.id_nota],
  );

  async function handlePreviewPdf() {
    setBusy(true);
    try {
      await nativeApi.previewPdf({ mode, ids });
    } catch (err) {
      flash(err.message || "Erro ao abrir pré-visualização do PDF.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleSavePdf() {
    setBusy(true);
    try {
      const res = await nativeApi.savePdf({ mode, ids });
      if (res?.filePath) flash(`PDF salvo em ${res.filePath}`);
    } catch (err) {
      flash(err.message || "Erro ao salvar PDF.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function handlePrint() {
    setBusy(true);
    try {
      const res = await nativeApi.printNote({
        mode,
        ids,
        deviceName: selectedPrinter || undefined,
      });
      if (res?.success) {
        flash("Documento enviado para a janela de impressão.");
      } else if (res?.failureReason && res.failureReason !== "cancelled") {
        flash(`Impressão não concluída: ${res.failureReason}`, "error");
      }
    } catch (err) {
      flash(err.message || "Erro ao iniciar impressão.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => e.target === e.currentTarget && close()}
    >
      <section className="modal modal-wide">
        <div className="modal-title">
          <h2>Pré-visualização de impressão · {nota.numero_nota}</h2>
          <button type="button" className="icon-button" onClick={close}>
            <X size={16} />
          </button>
        </div>

        <div className="preview-toolbar">
          <div className="toggle">
            <button
              type="button"
              className={mode === "a5" ? "on" : ""}
              onClick={() => setMode("a5")}
            >
              Opção A · Folha A5 (1 nota)
            </button>
            <button
              type="button"
              className={mode === "a4-double" ? "on" : ""}
              onClick={() => setMode("a4-double")}
            >
              <Copy size={13} /> Opção B · 2 notas em Folha A4
            </button>
          </div>

          {mode === "a4-double" && (
            <div className="double-options">
              <select
                value={doubleType}
                onChange={(e) => setDoubleType(e.target.value)}
              >
                <option value="copy">2 cópias da mesma nota</option>
                <option value="different" disabled={allNotes.length < 2}>
                  2 notas diferentes
                </option>
              </select>
              {doubleType === "different" && (
                <select
                  value={secondNoteId}
                  onChange={(e) => setSecondNoteId(e.target.value)}
                >
                  {allNotes.map((n) => (
                    <option key={n.id_nota} value={n.id_nota}>
                      {n.numero_nota} — {n.cliente_nome} (
                      {n.veiculo_placa || "S/ placa"})
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          {printers.length > 0 && (
            <select
              className="printer-select"
              value={selectedPrinter}
              onChange={(e) => setSelectedPrinter(e.target.value)}
              title="Impressora instalada"
            >
              {printers.map((p) => (
                <option key={p.name} value={p.name}>
                  {p.displayName} {p.isDefault ? "(Padrão)" : ""}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="preview-stage">
          {mode === "a5" ? (
            <div className="preview-a5-frame">
              <PaperReportPreview nota={nota} settings={settings} />
            </div>
          ) : (
            <div className="preview-a4-frame">
              <div className="preview-half-slot">
                <PaperReportPreview
                  nota={nota}
                  settings={settings}
                  compact
                />
              </div>
              <div className="preview-cut-line">
                <span>✂ Recortar Aqui</span>
              </div>
              <div className="preview-half-slot">
                <PaperReportPreview
                  nota={secondNota}
                  settings={settings}
                  compact
                />
              </div>
            </div>
          )}
        </div>

        <div className="preview-actions">
          <button type="button" className="secondary" onClick={close}>
            Fechar
          </button>
          <button
            type="button"
            className="secondary"
            onClick={handlePreviewPdf}
            disabled={busy}
          >
            <Eye size={14} /> Visualizar PDF
          </button>
          <button
            type="button"
            className="secondary"
            onClick={handleSavePdf}
            disabled={busy}
          >
            <FileDown size={14} /> Gerar / Salvar PDF
          </button>
          <button
            type="button"
            className="primary"
            onClick={handlePrint}
            disabled={busy}
          >
            <Printer size={14} /> Imprimir (
            {mode === "a5" ? "A5" : "A4 · 2 notas"})
          </button>
        </div>
      </section>
    </div>
  );
}

function ServiceNotesPage({ clients, settings, flash, onDataChanged }) {
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingNote, setEditingNote] = useState(null); // null = list, {} = new, nota = edit
  const [previewState, setPreviewState] = useState(null); // { nota, mode }
  const [pageIdx, setPageIdx] = useState(1);
  const [updatingPaymentIds, setUpdatingPaymentIds] = useState(() => new Set());

  const [filters, setFilters] = useState({
    query: "",
    id_cliente: "",
    veiculo: "",
    placa: "",
    data_inicio: "",
    data_fim: "",
    status: "Todos",
    incluir_arquivadas: false,
  });

  const pageSize = 10;

  async function loadNotes(customFilters = filters) {
    setLoading(true);
    try {
      const res = await apiInvoke("nota.list", customFilters);
      setNotes(res?.items || []);
    } catch (err) {
      flash(
        err.message || "Não foi possível carregar as notas de serviço.",
        "error",
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadNotes(filters);
  }, []);

  function updateFilter(key, value) {
    const next = { ...filters, [key]: value };
    if (key === "status" && value === "Arquivada") {
      next.incluir_arquivadas = true;
    }
    setFilters(next);
    setPageIdx(1);
    loadNotes(next);
  }

  function clearFilters() {
    const clean = {
      query: "",
      id_cliente: "",
      veiculo: "",
      placa: "",
      data_inicio: "",
      data_fim: "",
      status: "Todos",
      incluir_arquivadas: false,
    };
    setFilters(clean);
    setPageIdx(1);
    loadNotes(clean);
  }

  async function handleArchive(nota) {
    if (!confirm(`Arquivar a nota ${nota.numero_nota}? Ela continuará preservada no banco de dados.`)) return;
    try {
      await apiInvoke("nota.status", {
        id_nota: nota.id_nota,
        status: "Arquivada",
      });
      flash(`Nota ${nota.numero_nota} arquivada.`);
      loadNotes(filters);
      onDataChanged?.();
    } catch (err) {
      flash(
        err.message || "Não foi possível arquivar a nota.",
        "error",
      );
    }
  }
  async function handleDelete(nota) {
    if (
      !confirm(
        `Excluir a nota ${nota.numero_nota} permanentemente? Essa ação não pode ser desfeita.`,
      )
    ) return;
    try {
      await apiInvoke("nota.delete", { id_nota: nota.id_nota });
      flash(`Nota ${nota.numero_nota} excluída.`);
      loadNotes(filters);
      onDataChanged?.();
    } catch (err) {
      flash(err.message || "Não foi possível excluir a nota.", "error");
    }
  }

  async function handlePaymentStatusChange(nota, status_pagamento) {
    const previousStatus = nota.status_pagamento || "A pagar";
    setNotes((current) =>
      current.map((item) =>
        item.id_nota === nota.id_nota ? { ...item, status_pagamento } : item,
      ),
    );
    setUpdatingPaymentIds((current) => new Set(current).add(nota.id_nota));
    try {
      const saved = await apiInvoke("nota.paymentStatus", {
        id_nota: nota.id_nota,
        status_pagamento,
      });
      setNotes((current) =>
        current.map((item) =>
          item.id_nota === nota.id_nota ? { ...item, ...saved } : item,
        ),
      );
      await onDataChanged?.();
      flash(`Pagamento da nota ${nota.numero_nota} atualizado.`);
    } catch (err) {
      setNotes((current) =>
        current.map((item) =>
          item.id_nota === nota.id_nota
            ? { ...item, status_pagamento: previousStatus }
            : item,
        ),
      );
      flash(
        err.message || "NÃ£o foi possÃ­vel atualizar o pagamento.",
        "error",
      );
    } finally {
      setUpdatingPaymentIds((current) => {
        const next = new Set(current);
        next.delete(nota.id_nota);
        return next;
      });
    }
  }

  const totalPages = Math.max(1, Math.ceil(notes.length / pageSize));
  const pagedNotes = notes.slice((pageIdx - 1) * pageSize, pageIdx * pageSize);

  const stats = useMemo(() => {
    const emitidas = notes.filter((n) => n.status === "Emitida");
    const rascunhos = notes.filter((n) => n.status === "Rascunho");
    const totalValor = emitidas.reduce(
      (acc, n) => acc + Number(n.valor_total || 0),
      0,
    );
    return {
      total: notes.length,
      emitidas: emitidas.length,
      rascunhos: rascunhos.length,
      totalValor,
    };
  }, [notes]);

  if (editingNote !== null) {
    return (
      <NotaServicoForm
        initialNota={editingNote.id_nota ? editingNote : null}
        clients={clients}
        onCancel={() => setEditingNote(null)}
        onSaved={(saved) => {
          setEditingNote(null);
          loadNotes(filters);
          onDataChanged?.();
          setPreviewState({ nota: saved, mode: "a5" });
        }}
        flash={flash}
      />
    );
  }

  return (
    <>
      <Header
        title="Notas de Serviço"
        desc="Emita, organize com IA (Gemini), gere PDF profissional em A5 ou A4 e imprima relatórios da Oficina JR."
        action="Nova Nota de Serviço"
        onAction={() => setEditingNote({})}
      />

      <div className="stats four">
        <Stat
          label="Notas listadas"
          n={stats.total}
          sub="Histórico filtrado"
          icon={FileText}
        />
        <Stat
          label="Emitidas"
          n={stats.emitidas}
          sub="Notas ativas"
          icon={Check}
        />
        <Stat
          label="Rascunhos"
          n={stats.rascunhos}
          sub="Em revisão"
          icon={Pencil}
        />
        <Stat
          label="Valor emitido"
          n={brMoney(stats.totalValor)}
          sub="Soma das notas emitidas"
          icon={Sparkles}
        />
      </div>

      <section className="panel filters notas-filters">
        <label className="grow">
          Pesquisar
          <input
            value={filters.query}
            onChange={(e) => updateFilter("query", e.target.value)}
            placeholder="Nº da nota, cliente, veículo, placa ou responsável"
          />
        </label>
        <label>
          Cliente
          <select
            value={filters.id_cliente}
            onChange={(e) => updateFilter("id_cliente", e.target.value)}
          >
            <option value="">Todos os clientes</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
        </label>
        <label>
          Veículo
          <input
            value={filters.veiculo}
            onChange={(e) => updateFilter("veiculo", e.target.value)}
            placeholder="Modelo ou marca"
          />
        </label>
        <label>
          Placa
          <input
            value={filters.placa}
            onChange={(e) =>
              updateFilter("placa", e.target.value.toUpperCase())
            }
            placeholder="ABC1D23"
          />
        </label>
        <label>
          De
          <input
            type="date"
            value={filters.data_inicio}
            onChange={(e) => updateFilter("data_inicio", e.target.value)}
          />
        </label>
        <label>
          Até
          <input
            type="date"
            value={filters.data_fim}
            onChange={(e) => updateFilter("data_fim", e.target.value)}
          />
        </label>
        <label>
          Status
          <select
            value={filters.status}
            onChange={(e) => updateFilter("status", e.target.value)}
          >
            <option value="Todos">Ativas (sem arquivadas)</option>
            <option value="Emitida">Emitida</option>
            <option value="Rascunho">Rascunho</option>
            <option value="Cancelada">Cancelada</option>
            <option value="Arquivada">Arquivada</option>
          </select>
        </label>
        <button type="button" className="secondary" onClick={clearFilters}>
          <Filter size={14} /> Limpar
        </button>
      </section>

      <div className="table-caption-bar">
        <span>
          Exibindo {pagedNotes.length} de {notes.length} notas de serviço
        </span>
        <div className="caption-actions">
          {notes.length > 0 && (
            <button
              type="button"
              className="secondary"
              onClick={() =>
                setPreviewState({ nota: notes[0], mode: "a4-double" })
              }
            >
              <Copy size={14} /> Imprimir 2 notas em A4
            </button>
          )}
          <button
            type="button"
            className="secondary"
            onClick={() => loadNotes(filters)}
          >
            <RefreshCw size={14} /> Atualizar
          </button>
        </div>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Nº da nota</th>
              <th>Cliente</th>
              <th>Veículo</th>
              <th>Placa</th>
              <th>Data</th>
              <th>Valor total</th>
              <th>Responsável</th>
              <th>Status</th>
              <th>Pagamento</th>
              <th>Ações</th>
            </tr>
          </thead>
          <tbody>
            {pagedNotes.map((n) => (
              <tr key={n.id_nota}>
                <td>
                  <span className="tag blue">{n.numero_nota}</span>
                </td>
                <td>
                  <b>{n.cliente_nome}</b>
                  {n.cliente_telefone && (
                    <small className="cell-sub">{n.cliente_telefone}</small>
                  )}
                </td>
                <td>
                  {[n.veiculo_marca, n.veiculo_modelo]
                    .filter(Boolean)
                    .join(" ") || "—"}
                </td>
                <td>
                  <span className="tag">{n.veiculo_placa || "—"}</span>
                </td>
                <td>{brDate(n.data_servico)}</td>
                <td>
                  <b>{brMoney(n.valor_total)}</b>
                </td>
                <td>{n.responsavel || "—"}</td>
                <td>
                  <span className={`tag ${statusTagClass(n.status)}`}>
                    {n.status}
                  </span>
                </td>
                <td>
                  <select
                    aria-label={`Pagamento da nota ${n.numero_nota}`}
                    className={`tag payment-status-select ${paymentTagClass(n.status_pagamento)}`}
                    value={n.status_pagamento || "A pagar"}
                    disabled={
                      updatingPaymentIds.has(n.id_nota) ||
                      n.status === "Cancelada" ||
                      n.status === "Arquivada"
                    }
                    onChange={(e) =>
                      handlePaymentStatusChange(n, e.target.value)
                    }
                  >
                    <option value="Pago">Pago</option>
                    <option value="A pagar">A pagar</option>
                  </select>
                </td>
                <td>
                  <div className="actions">
                    <button
                      type="button"
                      title="Visualizar impressão da nota"
                      onClick={() => setPreviewState({ nota: n, mode: "a5" })}
                    >
                      <Eye />
                    </button>
                    {n.status !== "Cancelada" && n.status !== "Arquivada" && (
                      <button
                        type="button"
                        title="Editar nota"
                        onClick={() => setEditingNote(n)}
                      >
                        <Pencil />
                      </button>
                    )}
                    <button
                      type="button"
                      title="Gerar PDF A5"
                      onClick={() =>
                        api
                          .previewPdf({ mode: "a5", ids: [n.id_nota] })
                          .catch((e) => flash(e.message, "error"))
                      }
                    >
                      <FileDown />
                    </button>
                    <button
                      type="button"
                      title="Imprimir (A5 ou 2 em A4)"
                      onClick={() =>
                        setPreviewState({ nota: n, mode: "a4-double" })
                      }
                    >
                      <Printer />
                    </button>
                    {n.status !== "Cancelada" && n.status !== "Arquivada" && (
                      <button
                        type="button"
                        title="Arquivar nota"
                        onClick={() => handleArchive(n)}
                      >
                        <Archive />
                      </button>
                    )}
                    <button
                      type="button"
                      title="Excluir nota"
                      onClick={() => handleDelete(n)}
                    >
                      <Trash2 />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && !notes.length && (
          <Empty text="Nenhuma nota de serviço encontrada. Clique em Nova Nota de Serviço para começar." />
        )}
      </div>

      {totalPages > 1 && (
        <div className="pagination-bar">
          <button
            type="button"
            className="secondary"
            disabled={pageIdx <= 1}
            onClick={() => setPageIdx((p) => Math.max(1, p - 1))}
          >
            Anterior
          </button>
          <span>
            Página {pageIdx} de {totalPages}
          </span>
          <button
            type="button"
            className="secondary"
            disabled={pageIdx >= totalPages}
            onClick={() => setPageIdx((p) => Math.min(totalPages, p + 1))}
          >
            Próxima
          </button>
        </div>
      )}

      {previewState && (
        <NotaPreviewModal
          nota={previewState.nota}
          allNotes={notes}
          settings={settings}
          initialMode={previewState.mode}
          close={() => setPreviewState(null)}
          flash={flash}
        />
      )}
    </>
  );
}

export { ServiceNotesPage };
