import React, { useEffect, useRef, useState } from "react";
import { Plus, ArrowLeft, Check, X, ClipboardList, Trash2 } from "lucide-react";
const emptyVehicle = () => ({
  marca: "",
  modelo: "",
  ano: "",
  placa: "",
  cor: "",
  quilometragem: "",
  combustivel: "Flex",
});
const today = () => {
  const d = new Date();
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
};
function Header({ title, desc, action, onAction, back }) {
  return (
    <header className="page-head">
      {back && (
        <button className="icon-button" onClick={back}>
          <ArrowLeft size={17} />
        </button>
      )}
      <div>
        <h1>{title}</h1>
        {desc && <p>{desc}</p>}
      </div>
      {action && (
        <button className="primary" onClick={onAction}>
          <Plus size={16} />
          {action}
        </button>
      )}
    </header>
  );
}

function Stat({ label, n, sub, icon: I }) {
  return (
    <section className="panel stat">
      <div className="stat-label">
        {label}
        <I size={17} />
      </div>
      <strong>{n ?? 0}</strong>
      <small>{sub}</small>
    </section>
  );
}

function Info({ label, value }) {
  return (
    <div className="info-line">
      <small>{label}</small>
      <span>{value || "—"}</span>
    </div>
  );
}

function Modal({ title, close, children }) {
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => e.target === e.currentTarget && close()}
    >
      <section className="modal">
        <div className="modal-title">
          <h2>{title}</h2>
          <button className="icon-button" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

function Form({ type, value, clients, save, close }) {
  const [form, setForm] = useState(() => JSON.parse(JSON.stringify(value)));
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  useEffect(() => {
    const next = JSON.parse(JSON.stringify(value));
    if (!next.veiculos?.length) next.veiculos = [emptyVehicle()];
    setForm(next);
  }, [value]);
  async function handleSubmit(e) {
    e.preventDefault();
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await save(form);
    } catch (err) {
      console.error("Erro ao salvar formulário:", err);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const setVehicle = (i, k, v) =>
    setForm((f) => ({
      ...f,
      veiculos: f.veiculos.map((x, j) => (j === i ? { ...x, [k]: v } : x)),
    }));
  const chosen = clients.find(
    (c) => String(c.id) === String(form.cliente_id ?? ""),
  );
  return (
    <form
      onSubmit={handleSubmit}
      className="form-body"
      aria-busy={saving}
    >
      {type === "client" ? (
        <>
          <div className="form-section">
            <h3>Dados pessoais</h3>
            <div className="form-two">
              <label>
                Nome completo
                <input
                  required
                  value={form.nome || ""}
                  onChange={(e) => set("nome", e.target.value)}
                  placeholder="Ex: Eduardo Ferreira Lima"
                />
              </label>
              <label>
                Data de cadastro
                <input
                  type="date"
                  value={form.data_cadastro || today()}
                  onChange={(e) => set("data_cadastro", e.target.value)}
                />
              </label>
            </div>
            <div className="form-two">
              <label>
                WhatsApp
                <input
                  value={form.whatsapp || form.telefone || ""}
                  onChange={(e) => set("whatsapp", e.target.value)}
                  placeholder="(11) 99999-0000"
                />
              </label>
              <label>
                E-mail
                <input
                  type="email"
                  value={form.email || ""}
                  onChange={(e) => set("email", e.target.value)}
                />
              </label>
            </div>
            <label>
              Endereço completo
              <input
                value={form.endereco || ""}
                onChange={(e) => set("endereco", e.target.value)}
              />
            </label>
          </div>
          <div className="form-section">
            <div className="panel-head">
              <h3>Dados do veículo</h3>
              <button
                type="button"
                className="secondary"
                onClick={() =>
                  setForm((f) => ({
                    ...f,
                    veiculos: [...(f.veiculos || []), emptyVehicle()],
                  }))
                }
              >
                <Plus size={14} /> Adicionar veículo
              </button>
            </div>
            {(form.veiculos || [emptyVehicle()]).map((v, i) => (
              <div className="vehicle-form" key={i}>
                <b>
                  Veículo {i + 1} {i === 0 ? "(Principal)" : ""}
                </b>
                {i > 0 && (
                  <button
                    type="button"
                    className="vehicle-remove-button"
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        veiculos: f.veiculos.filter((_, index) => index !== i),
                      }))
                    }
                    aria-label={`Excluir veículo ${i + 1}`}
                    title="Excluir veículo"
                  >
                    <Trash2 size={14} /> Excluir veículo
                  </button>
                )}
                <div className="form-three">
                  <label>
                    Marca
                    <input
                      value={v.marca || ""}
                      onChange={(e) => setVehicle(i, "marca", e.target.value)}
                    />
                  </label>
                  <label>
                    Modelo
                    <input
                      value={v.modelo || ""}
                      onChange={(e) => setVehicle(i, "modelo", e.target.value)}
                    />
                  </label>
                  <label>
                    Ano
                    <input
                      value={v.ano || v.ano_modelo || ""}
                      onChange={(e) => setVehicle(i, "ano", e.target.value)}
                    />
                  </label>
                  <label>
                    Placa
                    <input
                      value={v.placa || ""}
                      onChange={(e) =>
                        setVehicle(i, "placa", e.target.value.toUpperCase())
                      }
                    />
                  </label>
                  <label>
                    Cor
                    <input
                      value={v.cor || ""}
                      onChange={(e) => setVehicle(i, "cor", e.target.value)}
                    />
                  </label>
                  <label>
                    Quilometragem (km)
                    <input
                      type="number"
                      value={v.quilometragem || ""}
                      onChange={(e) =>
                        setVehicle(i, "quilometragem", e.target.value)
                      }
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>
          <div className="form-section">
            <h3>Observações</h3>
            <textarea
              value={form.observacoes || ""}
              onChange={(e) => set("observacoes", e.target.value)}
              rows="3"
              placeholder="Preferências de contato, problemas relatados, observações técnicas…"
            />
          </div>
        </>
      ) : (
        <>
          <label>
            Cliente
            <select
              required
              value={form.cliente_id || ""}
              onChange={(e) => {
                const id = +e.target.value;
                set("cliente_id", id);
                set(
                  "veiculo_id",
                clients.find((c) => String(c.id) === String(id))?.veiculos?.[0]
                  ?.id || "",
                );
              }}
            >
              <option value="">Selecione o cliente</option>
              {clients.map((c) => (
                <option value={c.id}>{c.nome}</option>
              ))}
            </select>
          </label>
          <label>
            Veículo
            <select
              value={form.veiculo_id || ""}
              onChange={(e) => set("veiculo_id", +e.target.value || "")}
            >
              <option value="">Selecione o veículo</option>
              {chosen?.veiculos?.map((v) => (
                <option value={v.id}>
                  {v.marca} {v.modelo} · {v.placa}
                </option>
              ))}
            </select>
          </label>
          {type === "appointment" ? (
            <>
              <label>
                Serviço solicitado
                <input
                  required
                  value={form.servico_solicitado || ""}
                  onChange={(e) => set("servico_solicitado", e.target.value)}
                />
              </label>
              <div className="form-three">
                <label>
                  Data
                  <input
                    type="date"
                    required
                    value={form.data || today()}
                    onChange={(e) => set("data", e.target.value)}
                  />
                </label>
                <label>
                  Horário
                  <input
                    type="time"
                    required
                    value={form.horario || "09:00"}
                    onChange={(e) => set("horario", e.target.value)}
                  />
                </label>
                <label>
                  Duração (min)
                  <input
                    type="number"
                    value={form.duracao || 60}
                    onChange={(e) => set("duracao", e.target.value)}
                  />
                </label>
              </div>
              <label>
                Status
                <select
                  value={form.status || "Agendado"}
                  onChange={(e) => set("status", e.target.value)}
                >
                  {[
                    "Agendado",
                    "Confirmado",
                    "Em atendimento",
                    "Concluído",
                    "Cancelado",
                    "Não compareceu",
                  ].map((s) => (
                    <option>{s}</option>
                  ))}
                </select>
              </label>
            </>
          ) : type === "task" ? (
            <>
              <label>
                Nome do serviço
                <input
                  required
                  value={form.nome || ""}
                  onChange={(e) => set("nome", e.target.value)}
                />
              </label>
              <label>
                Descrição
                <input
                  value={form.descricao || ""}
                  onChange={(e) => set("descricao", e.target.value)}
                />
              </label>
              <div className="form-three">
                <label>
                  Prioridade
                  <select
                    value={form.prioridade || "Média"}
                    onChange={(e) => set("prioridade", e.target.value)}
                  >
                    {["Baixa", "Média", "Alta"].map((x) => (
                      <option>{x}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Status
                  <select
                    value={form.status || "A fazer"}
                    onChange={(e) => set("status", e.target.value)}
                  >
                    {["A fazer", "Em andamento", "Concluído"].map((x) => (
                      <option>{x}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Data prevista
                  <input
                    type="date"
                    value={form.data_prevista || ""}
                    onChange={(e) => set("data_prevista", e.target.value)}
                  />
                </label>
              </div>
              <label>
                Responsável
                <input
                  value={form.responsavel || ""}
                  onChange={(e) => set("responsavel", e.target.value)}
                />
              </label>
            </>
          ) : (
            <>
              <label>
                Descrição do atendimento
                <input
                  required
                  value={form.descricao || ""}
                  onChange={(e) => set("descricao", e.target.value)}
                />
              </label>
              <label>
                Observações
                <textarea
                  value={form.observacoes || ""}
                  onChange={(e) => set("observacoes", e.target.value)}
                />
              </label>
            </>
          )}
        </>
      )}
      <div className="form-actions">
        <button
          type="button"
          className="secondary"
          onClick={close}
          disabled={saving}
        >
          Cancelar
        </button>
        <button
          type="submit"
          className="primary"
          disabled={saving}
          aria-busy={saving}
        >
          {saving ? (
            <>
              <span className="btn-spinner" aria-hidden="true" />
              Salvando...
            </>
          ) : (
            <>
              <Check size={15} />{" "}
              {type === "client" ? "Salvar cliente" : "Salvar"}
            </>
          )}
        </button>
      </div>
    </form>
  );
}

function Progress({ value }) {
  return (
    <div className="progress">
      <span style={{ width: `${value}%` }} />
    </div>
  );
}

function Empty({ text }) {
  return (
    <div className="empty">
      <ClipboardList size={23} />
      {text}
    </div>
  );
}
export { Header, Stat, Info, Modal, Form, Progress, Empty };
