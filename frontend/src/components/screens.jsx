import React, { useEffect, useRef, useState } from "react";
import {
  Users,
  Car,
  Wrench,
  CalendarDays,
  Plus,
  Search,
  Eye,
  Pencil,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Moon,
  Sun,
  ArrowLeft,
  ImagePlus,
  Download,
  ClipboardList,
  Filter,
  UserRound,
  CircleCheck,
} from "lucide-react";
import { Header, Stat, Info, Progress, Empty } from "./shared.jsx";
import { apiInvoke } from "../api/client.js";
const today = () => {
  const d = new Date();
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
};
const dateKey = (value) => {
  if (!value) return "";
  if (value instanceof Date) {
    return [
      value.getFullYear(),
      String(value.getMonth() + 1).padStart(2, "0"),
      String(value.getDate()).padStart(2, "0"),
    ].join("-");
  }
  return String(value).slice(0, 10);
};
const brDate = (s) => {
  if (!s) return "—";
  const key = dateKey(s);
  if (!key) return "—";
  const value = new Date(`${key}T12:00:00`);
  return Number.isNaN(value.getTime())
    ? "Data inválida"
    : value.toLocaleDateString("pt-BR");
};
const CLOSED_APPOINTMENT_STATUSES = [
  "Cancelado",
  "Concluído",
  "Não compareceu",
];
const nextAppointment = (client) =>
  (client?.agendamentos || [])
    .filter(
      (a) =>
        dateKey(a.data) >= today() &&
        !CLOSED_APPOINTMENT_STATUSES.includes(a.status),
    )
    .slice()
    .sort(
      (a, b) =>
        dateKey(a.data).localeCompare(dateKey(b.data)) ||
        String(a.horario || "").localeCompare(String(b.horario || "")),
    )[0] || null;
const serviceTime = (value) => {
  const timestamp = Date.parse(String(value || "").replace(" ", "T"));
  return Number.isNaN(timestamp) ? 0 : timestamp;
};
const serviceRecords = (client) => {
  const atendimentos = (client?.atendimentos || []).map((a) => ({
    key: `at-${a.id}`,
    kind: "Atendimento",
    origem: "Atendimento",
    data: dateKey(a.data),
    momento: serviceTime(a.data),
    descricao: a.descricao || "Atendimento",
    observacoes: a.observacoes || "",
  }));
  const notes = (client?.notes || [])
    .filter((n) => !["Cancelada", "Arquivada"].includes(n.status))
    .map((n) => ({
      key: `nt-${n.id_nota}`,
      kind: "Nota de serviço",
      origem: "Nota de serviço",
      data: dateKey(n.data_servico),
      momento: serviceTime(n.data_emissao || n.created_at),
      descricao: n.descricao_servico || "Nota de serviço",
      observacoes: [n.numero_nota, n.status]
        .filter(Boolean)
        .join(" · "),
      valor_total: Number(n.valor_total) || 0,
    }));
  return [...atendimentos, ...notes]
    .filter((r) => r.data)
    .sort(
      (a, b) =>
        b.data.localeCompare(a.data) ||
        b.momento - a.momento ||
        b.key.localeCompare(a.key),
    );
};
const normalizePlate = (plate) =>
  String(plate || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
const CLIENT_AVATAR_COLORS = [
  { background: "#2563eb", borderColor: "#60a5fa", color: "#ffffff" },
  { background: "#059669", borderColor: "#34d399", color: "#ffffff" },
  { background: "#7c3aed", borderColor: "#a78bfa", color: "#ffffff" },
  { background: "#ea580c", borderColor: "#fb923c", color: "#ffffff" },
  { background: "#e11d48", borderColor: "#fb7185", color: "#ffffff" },
  { background: "#0891b2", borderColor: "#22d3ee", color: "#ffffff" },
  { background: "#4f46e5", borderColor: "#818cf8", color: "#ffffff" },
  { background: "#0d9488", borderColor: "#2dd4bf", color: "#ffffff" },
  { background: "#c026d3", borderColor: "#e879f9", color: "#ffffff" },
  { background: "#d97706", borderColor: "#fbbf24", color: "#ffffff" },
  { background: "#65a30d", borderColor: "#a3e635", color: "#ffffff" },
  { background: "#dc2626", borderColor: "#f87171", color: "#ffffff" },
  { background: "#0284c7", borderColor: "#38bdf8", color: "#ffffff" },
  { background: "#db2777", borderColor: "#f472b6", color: "#ffffff" },
];
function getClientAvatarStyle(client, fallbackIndex = 0) {
  const numericId = Number(client?.id);
  const seed =
    Number.isFinite(numericId) && numericId > 0
      ? numericId - 1
      : Array.from(client?.nome || "").reduce(
          (acc, ch) => acc * 31 + ch.charCodeAt(0),
          fallbackIndex,
        );
  return CLIENT_AVATAR_COLORS[Math.abs(seed) % CLIENT_AVATAR_COLORS.length];
}
function getInitials(name = "") {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((x) => x[0])
      .join("")
      .toUpperCase() || "CL"
  );
}
function Clients({ rows, query, setQuery, create, edit, open, remove }) {
  const [vehicleFilter, setVehicleFilter] = useState("");
  useEffect(() => {
    setVehicleFilter("");
  }, [query]);
  const vehicles = rows.flatMap((client) =>
    (client.veiculos || []).map((vehicle) => ({
      ...vehicle,
      cliente: client.nome,
    })),
  );
  const vehicleSearch = vehicleFilter.trim().toLowerCase();
  const visibleRows = rows.filter(
    (client) =>
      !vehicleSearch ||
      (client.veiculos || []).some((vehicle) =>
        `${vehicle.marca} ${vehicle.modelo} ${vehicle.placa}`
          .toLowerCase()
          .includes(vehicleSearch),
      ),
  );
  return (
    <>
      <Header
        title="Clientes"
        desc="Gerencie os clientes, veículos e histórico de serviços da Oficina JR."
        action="Novo cliente"
        onAction={create}
      />
      <div className="stats four">
        <Stat
          label="Total de clientes"
          n={visibleRows.length}
          sub="Base ativa cadastrada"
          icon={Users}
        />
        <Stat
          label="Cadastros recentes"
          n={
            visibleRows.filter(
              (x) =>
                x.data_cadastro >=
                new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10),
            ).length
          }
          sub="Nos últimos 30 dias"
          icon={UserRound}
        />
        <Stat
          label="Veículos cadastrados"
          n={visibleRows.reduce((a, x) => a + x.veiculos.length, 0)}
          sub="Veículos vinculados"
          icon={Car}
        />
        <Stat
          label="Agendamentos próximos"
          n={visibleRows.reduce(
            (a, x) =>
              a +
              x.agendamentos.filter(
                (z) =>
                  dateKey(z.data) >= today() &&
                  !CLOSED_APPOINTMENT_STATUSES.includes(z.status),
              ).length,
            0,
          )}
          sub="Para os próximos dias"
          icon={CalendarDays}
        />
      </div>
      <section className="panel filters">
        <label className="grow">
          Buscar cliente
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Nome, WhatsApp, veículo ou placa (ex: ABC-1234)"
          />
        </label>
        <label>
          Veículo
          <input
            aria-label="Filtrar por veículo"
            list="client-vehicle-options"
            value={vehicleFilter}
            onChange={(e) => setVehicleFilter(e.target.value)}
            placeholder="Digite ou selecione"
          />
          <datalist id="client-vehicle-options">
            {vehicles.map((vehicle) => (
              <option
                key={vehicle.id}
                value={`${vehicle.marca} ${vehicle.modelo} ${vehicle.placa}`}
                label={`Cliente: ${vehicle.cliente}`}
              />
            ))}
          </datalist>
        </label>
        <label>
          Data de cadastro
          <select>
            <option>Qualquer data</option>
            <option>Últimos 30 dias</option>
          </select>
        </label>
        <button
          className="secondary"
          onClick={() => {
            setQuery("");
            setVehicleFilter("");
          }}
        >
          <Filter size={15} /> Limpar filtros
        </button>
      </section>
      <div className="table-caption">
        Exibindo {visibleRows.length} clientes
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Cliente</th>
              <th>WhatsApp</th>
              <th>Veículo principal</th>
              <th>Placa</th>
              <th>Último atendimento</th>
              <th>Próximo agendamento</th>
              <th>Ações</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((c, index) => {
              const latestService = serviceRecords(c)[0] || null;
              return (
                <tr key={c.id}>
                  <td>
                    <div className="client-cell">
                      <span
                        className="avatar"
                        style={getClientAvatarStyle(c, index)}
                      >
                        {getInitials(c.nome)}
                      </span>
                      <div>
                        <b>{c.nome}</b>
                        <small>{c.email || "—"}</small>
                      </div>
                    </div>
                  </td>
                  <td>{c.whatsapp || c.telefone || "—"}</td>
                  <td>{c.veiculo || "—"}</td>
                  <td>
                    <span className="tag blue">{c.placa || "—"}</span>
                  </td>
                  <td
                    title={[
                      latestService?.origem,
                      latestService?.observacoes,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  >
                    {brDate(latestService?.data)}
                  </td>
                  <td>{brDate(nextAppointment(c)?.data)}</td>
                  <td>
                    <div className="actions">
                      <button title="Visualizar" onClick={() => open(c)}>
                        <Eye />
                      </button>
                      <button title="Editar" onClick={() => edit(c)}>
                        <Pencil />
                      </button>
                      <button title="Excluir" onClick={() => remove(c)}>
                        <Trash2 />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!visibleRows.length && (
          <Empty
            text={
              query || vehicleFilter
                ? "Nenhum cliente encontrado para os filtros informados."
                : "Nenhum cliente cadastrado. Use Novo cliente para começar."
            }
          />
        )}
      </div>
    </>
  );
}

function Dashboard({ data, goto, open }) {
  const d = data.dashboard || {};
  const [now, setNow] = useState(() => new Date());
  const [revenueRange, setRevenueRange] = useState("1a");
  const [servicesMonth, setServicesMonth] = useState(() => {
    const date = new Date();
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
  });
  const [services, setServices] = useState({
    current_total: 0,
    previous_total: 0,
    weeks: [],
  });
  const [servicesError, setServicesError] = useState("");
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    let active = true;
    apiInvoke("dashboard.services", { month: servicesMonth })
      .then((result) => {
        if (active) {
          setServices(result);
          setServicesError("");
        }
      })
      .catch((error) => {
        if (active) setServicesError(error.message);
      });
    return () => {
      active = false;
    };
  }, [servicesMonth, data]);
  const greeting =
    now.getHours() < 12
      ? "Bom dia"
      : now.getHours() < 18
        ? "Boa tarde"
        : "Boa noite";
  const revenuePoints = buildRevenuePoints(d.revenue || [], revenueRange, now);
  const completedChange = services.previous_total
    ? Math.round(
        ((services.current_total - services.previous_total) /
          services.previous_total) *
          100,
      )
    : services.current_total
      ? 100
      : 0;
  const servicesMax = Math.max(
    1,
    ...(services.weeks || []).map((week) => Number(week.total) || 0),
  );
  return (
    <>
      <Header
        title="Dashboard"
        desc="Acompanhe a agenda, os cadastros e o andamento dos serviços da Oficina JR."
        action="Novo cliente"
        onAction={() => goto("Clientes")}
      />
      <div className="stats four">
        <Stat
          label="Clientes ativos"
          n={d.clients}
          sub="Base cadastrada"
          icon={Users}
        />
        <Stat
          label="Veículos cadastrados"
          n={d.vehicles}
          sub="Atendidos pela oficina"
          icon={Car}
        />
        <Stat
          label="Agendamentos próximos"
          n={d.appointments}
          sub="Nos próximos sete dias"
          icon={CalendarDays}
        />
        <Stat
          label="Serviços em aberto"
          n={d.openTasks}
          sub="A fazer ou em execução"
          icon={Wrench}
        />
      </div>
      <section className="dashboard-greeting">
        <div className="greeting-pattern" aria-hidden="true" />
        <div className="greeting-copy">
          <h2>{greeting}, Juninho 👋</h2>
          <p>Você tem {d.appointmentsToday || 0} agendamentos hoje.</p>
        </div>
        <button type="button" onClick={() => goto("Agendamentos")}>
          Ver agenda do dia <span aria-hidden="true">→</span>
        </button>
      </section>
      <RevenueChart
        points={revenuePoints}
        range={revenueRange}
        setRange={setRevenueRange}
      />
      <div className="dash-grid">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Próximos atendimentos</h2>
              <small>Horários confirmados e agendados</small>
            </div>
            <button className="secondary" onClick={() => goto("Agendamentos")}>
              <CalendarDays size={14} /> Abrir calendário
            </button>
          </div>
          {d.upcoming?.length ? (
            d.upcoming.map((a) => (
              <div className="appointment-row" key={a.id}>
                <span className="tag blue">
                  {brDate(a.data)} · {a.horario}
                </span>
                <div>
                  <b>{a.cliente}</b>
                  <small>
                    {a.servico_solicitado} ·{" "}
                    {a.veiculo || "Veículo não informado"}
                  </small>
                </div>
                <span className="tag green">{a.status}</span>
              </div>
            ))
          ) : (
            <Empty text="Não há atendimentos próximos." />
          )}
        </section>
        <section className="panel services-dashboard-panel">
          <div className="panel-head">
            <h2>Servi&#231;os realizados</h2>
            <label className="services-month-picker">
              <CalendarDays size={14} />
              <input
                type="month"
                value={servicesMonth}
                onChange={(e) => setServicesMonth(e.target.value)}
              />
            </label>
          </div>
          <div className="services-summary">
            <strong>{services.current_total || 0}</strong>
            <span>Notas emitidas neste m&#234;s</span>
            <small
              className={
                completedChange >= 0 ? "services-positive" : "services-negative"
              }
            >
              {services.previous_total
                ? `${completedChange > 0 ? "+" : ""}${completedChange}%`
                : "Novo"}{" "}
              em rela&#231;&#227;o ao m&#234;s anterior
            </small>
            {servicesError && (
              <small className="services-error" role="alert">
                N&#227;o foi poss&#237;vel carregar os servi&#231;os: {servicesError}
              </small>
            )}
          </div>
          <div className="services-weekly">
            <h3>Quantidade por semana</h3>
            <div className="services-bars">
              {(services.weeks || []).map((week) => (
                <div className="services-week" key={week.week}>
                  <span>{week.total}</span>
                  <div className="services-bar-track">
                    <i
                      style={{
                        height:
                          Math.max(
                            4,
                            (Number(week.total) / servicesMax) * 100,
                          ) + "%",
                      }}
                    />
                  </div>
                  <small>{week.week}&#170; sem.</small>
                </div>
              ))}
            </div>
          </div>
          <div className="services-previous">
            <span>M&#234;s anterior</span>
            <b>{services.previous_total || 0} notas</b>
          </div>
        </section>
      </div>
      <section className="panel payment-dashboard-panel">
        <div className="panel-head">
          <div>
            <h2>Status de pagamento</h2>
            <small>Notas de serviço recentes</small>
          </div>
          <button
            className="secondary"
            onClick={() => goto("Notas de Serviço")}
          >
            Ver notas
          </button>
        </div>
        {d.paymentNotes?.length ? (
          <div className="payment-dashboard-list">
            {d.paymentNotes.map((note) => (
              <div className="payment-dashboard-row" key={note.id_nota}>
                <div>
                  <b>
                    {note.numero_nota} · {note.cliente}
                  </b>
                  <small>
                    {brDate(note.data_servico)} ·{" "}
                    {new Intl.NumberFormat("pt-BR", {
                      style: "currency",
                      currency: "BRL",
                    }).format(note.valor_total)}
                  </small>
                </div>
                <span
                  className={`tag ${note.status_pagamento === "Pago" ? "green" : "amber"}`}
                >
                  {note.status_pagamento || "A pagar"}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <Empty text="Nenhuma nota de serviço cadastrada." />
        )}
      </section>
    </>
  );
}

function buildRevenuePoints(rows, range, now) {
  const days =
    range === "30d" ? 30 : range === "3m" ? 90 : range === "6m" ? 180 : 365;
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const start = new Date(end);
  start.setDate(start.getDate() - days + 1);
  const values = new Map(
    rows.map((row) => [String(row.data).slice(0, 10), Number(row.total) || 0]),
  );
  if (range === "30d") {
    return Array.from({ length: days }, (_, i) => {
      const date = new Date(start);
      date.setDate(start.getDate() + i);
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
      return {
        key,
        label:
          date.getDate() === 1 || i % 5 === 0
            ? String(date.getDate()).padStart(2, "0")
            : "",
        total: values.get(key) || 0,
      };
    });
  }
  const points = [];
  const months = range === "3m" ? 3 : range === "6m" ? 6 : 12;
  for (let offset = months - 1; offset >= 0; offset--) {
    const month = new Date(end.getFullYear(), end.getMonth() - offset, 1);
    const key = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`;
    let total = 0;
    for (const [day, amount] of values)
      if (day.startsWith(key)) total += amount;
    points.push({
      key,
      label: month
        .toLocaleDateString("pt-BR", { month: "short" })
        .replace(".", ""),
      total,
    });
  }
  return points;
}

function RevenueChart({ points, range, setRange }) {
  const [hoveredIndex, setHoveredIndex] = useState(null);
  const width = 760,
    height = 260,
    left = 48,
    right = 12,
    top = 28,
    bottom = 34;
  const plotWidth = width - left - right,
    plotHeight = height - top - bottom;
  const maxValue = Math.max(1, ...points.map((point) => point.total));
  const scale = Math.pow(10, Math.floor(Math.log10(maxValue)));
  const axisMax = Math.ceil(maxValue / scale) * scale || 1;
  const slot = plotWidth / points.length,
    barWidth = Math.max(3, Math.min(18, slot * 0.58));
  const hovered = hoveredIndex === null ? null : points[hoveredIndex];
  const hoveredX = left + hoveredIndex * slot + slot / 2;
  const hoveredY = top + plotHeight * (1 - (hovered?.total || 0) / axisMax);
  const money = (value) =>
    new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL",
      maximumFractionDigits: 0,
    }).format(value);
  const compact = (value) =>
    value === 0
      ? "0"
      : new Intl.NumberFormat("pt-BR", {
          notation: "compact",
          maximumFractionDigits: 0,
        }).format(value);
  const tooltipX = hovered
    ? Math.max(left, Math.min(width - 112, hoveredX - 52))
    : 0;
  const tooltipY = hovered ? Math.max(1, hoveredY - 40) : 0;
  return (
    <section className="panel revenue-panel">
      <div className="revenue-head">
        <div className="revenue-tabs">
          <span>FATURAMENTO</span>
        </div>
        <div className="revenue-ranges">
          {[
            ["30d", "30d"],
            ["3m", "3M"],
            ["6m", "6M"],
            ["1a", "1A"],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={range === value ? "active" : ""}
              onClick={() => setRange(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="revenue-chart-wrap">
        <svg
          className="revenue-chart"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Faturamento por período com base nas notas emitidas"
        >
          {[0, 0.25, 0.5, 0.75, 1].map((fraction) => {
            const y = top + plotHeight * fraction;
            return (
              <g key={fraction}>
                <line x1={left} y1={y} x2={width - right} y2={y} />
                <text x={left - 10} y={y + 3} textAnchor="end">
                  {compact(axisMax * (1 - fraction))}
                </text>
              </g>
            );
          })}
          {points.map((point, index) => {
            const barHeight = Math.max(
              point.total > 0 ? 2 : 0,
              (plotHeight * point.total) / axisMax,
            );
            const x = left + index * slot + (slot - barWidth) / 2;
            const y = top + plotHeight - barHeight;
            return (
              <g key={point.key}>
                <rect
                  className={
                    index === hoveredIndex && point.total > 0
                      ? "revenue-bar hovered"
                      : "revenue-bar"
                  }
                  x={x}
                  y={y}
                  width={barWidth}
                  height={barHeight}
                  rx="3"
                  onMouseEnter={() => setHoveredIndex(index)}
                  onMouseLeave={() => setHoveredIndex(null)}
                  onFocus={() => setHoveredIndex(index)}
                  onBlur={() => setHoveredIndex(null)}
                  tabIndex="0"
                  aria-label={`${point.key}: ${money(point.total)}`}
                />
                <text
                  className="revenue-x-label"
                  x={left + index * slot + slot / 2}
                  y={height - 8}
                  textAnchor="middle"
                >
                  {point.label}
                </text>
              </g>
            );
          })}
          {hovered && (
            <g
              className="revenue-tooltip"
              style={{
                transformBox: "fill-box",
                transformOrigin: "center",
                animation: "revenue-tooltip-in 140ms ease-out both",
              }}
            >
              <rect x={tooltipX} y={tooltipY} width="104" height="33" rx="7" />
              <text x={tooltipX + 52} y={tooltipY + 13} textAnchor="middle">
                {money(hovered.total)}
              </text>
              <text
                className="revenue-tooltip-date"
                x={tooltipX + 52}
                y={tooltipY + 26}
                textAnchor="middle"
              >
                {hovered.label || hovered.key}
              </text>
            </g>
          )}
        </svg>
        {!points.some((point) => point.total > 0) && (
          <div className="revenue-empty">
            Ainda não há notas emitidas neste período.
          </div>
        )}
      </div>
    </section>
  );
}

function Vehicles({ rows, query, setQuery, open, photo }) {
  return (
    <>
      <Header
        title="Veículos"
        desc="Consulte a frota cadastrada e abra os veículos vinculados a cada cliente."
      />
      <section className="panel fleet-head">
        <b>Frota cadastrada</b>
        <small>{rows.length} veículos registrados</small>
        <label className="search">
          <Search size={15} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por modelo, placa ou proprietário"
          />
        </label>
      </section>
      <div className="vehicle-grid">
        {rows.map((v) => (
          <VehicleCard
            key={v.id}
            v={v}
            open={() => open(v)}
            photo={() => photo(v)}
          />
        ))}
      </div>
      {!rows.length && <Empty text="Nenhum veículo encontrado." />}
    </>
  );
}

function VehicleCard({ v, open, photo }) {
  return (
    <section className="panel vehicle-card">
      <Photo v={v} change={photo} />
      <div className="vehicle-meta">
        <small>{v.marca}</small>
        <span className="tag blue">{v.placa}</span>
      </div>
      <h3>{v.modelo}</h3>
      <div className="specs">
        <span>
          <small>Ano</small>
          {v.ano_modelo || v.ano_fabricacao || "—"}
        </span>
        <span>
          <small>Quilometragem</small>
          {Number(v.quilometragem || 0).toLocaleString("pt-BR")} km
        </span>
      </div>
      <div className="owner">
        <small>Proprietário</small>
        {v.proprietario}
      </div>
      <button className="link-button" onClick={open}>
        Ver detalhes <ChevronRight size={15} />
      </button>
    </section>
  );
}

function Photo({ v, change }) {
  return (
    <div className="car-photo">
      {v.photo ? (
        <img src={v.photo} alt={`${v.marca} ${v.modelo}`} />
      ) : (
        <Car size={48} />
      )}
      <button className="photo-btn" onClick={change}>
        <ImagePlus size={14} /> Alterar foto
      </button>
    </div>
  );
}

function VehicleDetail({
  vehicle: v,
  owner,
  back,
  openOwner,
  openClients,
  photo,
  newService,
}) {
  const vehicleAtendimentos = (owner?.atendimentos || []).filter(
    (a) => String(a.veiculo_id) === String(v.id),
  );
  const vehicleNotes = (owner?.notes || []).filter((n) => {
    if (["Cancelada", "Arquivada"].includes(n.status)) return false;
    if (n.id_veiculo != null && String(n.id_veiculo) !== "")
      return String(n.id_veiculo) === String(v.id);
    const notePlate = normalizePlate(n.veiculo_placa);
    return Boolean(notePlate) && notePlate === normalizePlate(v.placa);
  });
  const vehicleTarefas = (owner?.tarefas || []).filter(
    (t) => String(t.veiculo_id) === String(v.id),
  );
  const vehicleHistory = [
    ...vehicleNotes.map((n) => ({
      key: `nt-${n.id_nota}`,
      kind: "Nota de serviço",
      data: dateKey(n.data_servico),
      titulo: n.descricao_servico || "Nota de serviço",
      detalhe: [
        n.numero_nota,
        n.status,
        Number(n.valor_total)
          ? `R$ ${Number(n.valor_total).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`
          : "",
      ]
        .filter(Boolean)
        .join(" · "),
      tag: n.status === "Cancelada" ? "red" : "green",
    })),
    ...vehicleAtendimentos.map((a) => ({
      key: `at-${a.id}`,
      kind: "Atendimento",
      data: dateKey(a.data),
      titulo: a.descricao || "Atendimento",
      detalhe: a.observacoes || "",
      tag: "green",
    })),
  ]
    .filter((r) => r.data)
    .sort((a, b) => b.data.localeCompare(a.data));
  const latestAtendimento = vehicleHistory[0] || null;
  const pendingTasks = vehicleTarefas.filter((t) => t.status !== "Concluído");
  const activeTask = pendingTasks[0] || vehicleTarefas[0] || null;

  return (
    <>
      <Header
        title={`${v.marca} ${v.modelo}`}
        desc={`Veículo principal de ${v.proprietario}.`}
        back={back}
        action="Novo atendimento"
        onAction={newService}
      />
      <div className="detail-grid">
        <section className="panel detail-photo">
          <Photo v={v} change={photo} />
        </section>
        <section className="panel">
          <div className="panel-head">
            <h2>Identificação do veículo</h2>
            <span className="tag blue">{v.placa}</span>
          </div>
          <div className="spec-grid">
            <span>
              <small>Placa</small>
              {v.placa}
            </span>
            <span>
              <small>Ano / combustível</small>
              {v.ano_modelo || v.ano_fabricacao || "—"} · {v.combustivel || "—"}
            </span>
            <span>
              <small>Cor</small>
              {v.cor || "—"}
            </span>
            <span>
              <small>Quilometragem</small>
              {Number(v.quilometragem || 0).toLocaleString("pt-BR")} km
            </span>
          </div>
          <div className="quick-link">
            Proprietário vinculado{" "}
            <button className="text-link" onClick={openOwner}>
              {v.proprietario} <ChevronRight size={14} />
            </button>
          </div>
        </section>
      </div>
      <section className="panel history">
        <div className="panel-head">
          <div>
            <h2>Histórico da oficina</h2>
            <small>
              Registros recentes de manutenção e atalho para o cliente
            </small>
          </div>
          <div className="panel-head-actions">
            <button className="secondary" onClick={openClients}>
              <Users size={14} /> Aba Clientes
            </button>
            <button className="secondary" onClick={openOwner}>
              <UserRound size={14} /> Ver cliente ({v.proprietario})
            </button>
            <button
              className="primary"
              onClick={() =>
                window.dispatchEvent(new CustomEvent("go-services"))
              }
            >
              <Wrench size={14} /> Abrir serviços do veículo
            </button>
          </div>
        </div>
        <div className="history-grid">
          <div className="inset">
            <small>Último atendimento</small>
            <b>
              {latestAtendimento
                ? latestAtendimento.titulo
                : "Nenhum atendimento registrado"}
            </b>
            <span>
              {latestAtendimento
                ? `${brDate(latestAtendimento.data)}${latestAtendimento.detalhe ? ` · ${latestAtendimento.detalhe}` : ""}`
                : "Os novos atendimentos serão exibidos aqui e no perfil do cliente."}
            </span>
            <button className="text-link" onClick={openOwner}>
              Ver histórico completo do cliente <ChevronRight size={14} />
            </button>
          </div>
          <div className="inset">
            <small>Serviços vinculados ao veículo</small>
            <b>
              {activeTask
                ? `${activeTask.nome} (${activeTask.status})`
                : "Nenhum serviço cadastrado"}
            </b>
            <span>
              {vehicleTarefas.length
                ? `${pendingTasks.length} pendente(s) de ${vehicleTarefas.length} serviço(s) registrado(s).`
                : "As ordens e tarefas poderão ser acompanhadas em Serviços."}
            </span>
          </div>
        </div>
        {(vehicleHistory.length > 0 || vehicleTarefas.length > 0) && (
          <div className="vehicle-history-list">
            {vehicleHistory.slice(0, 6).map((h) => (
              <div className="task-line" key={h.key}>
                <div>
                  <b>
                    {h.kind}: {h.titulo}
                  </b>
                  <small>
                    {brDate(h.data)}
                    {h.detalhe ? ` · ${h.detalhe}` : ""}
                  </small>
                </div>
                <span className={`tag ${h.tag}`}>{h.kind}</span>
              </div>
            ))}
            {vehicleTarefas.slice(0, 4).map((t) => (
              <div className="task-line" key={`tk-${t.id}`}>
                <div>
                  <b>{t.nome}</b>
                  <small>
                    {t.descricao || "Sem descrição"} · Responsável:{" "}
                    {t.responsavel || "—"}
                  </small>
                </div>
                <span className="tag blue">{t.status}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}

function ClientProfile({
  client: c,
  setPage,
  edit,
  photo,
  newService,
  appointment,
  task,
}) {
  const [tab, setTab] = useState("Visão geral");
  const v = c.veiculos?.[0];
  const latestService = serviceRecords(c)[0] || null;
  const next = nextAppointment(c);
  return (
    <>
      <div className="client-profile-head">
        <button className="icon-button" onClick={() => setPage("Clientes")}>
          <ArrowLeft size={17} />
        </button>
        <span className="avatar big" style={getClientAvatarStyle(c)}>
          {getInitials(c.nome)}
        </span>
        <div className="profile-heading">
          <h1>
            {c.nome} {v && <span className="tag blue">{v.placa}</span>}
          </h1>
          <p>
            {c.whatsapp || c.telefone || "Sem telefone"} · Veículo principal:{" "}
            {v ? `${v.marca} ${v.modelo}` : "Não cadastrado"}
          </p>
        </div>
        <button className="secondary" onClick={() => edit(c)}>
          <Pencil size={14} /> Editar cadastro
        </button>
        <button className="primary" onClick={() => newService(c)}>
          <Plus size={14} /> Novo atendimento
        </button>
      </div>
      <div className="tabs">
        {[
          "Visão geral",
          `Veículos (${c.veiculos?.length || 0})`,
          "Serviços",
          "Agendamentos",
          "Observações",
        ].map((t) => (
          <button
            className={tab === t ? "selected" : ""}
            onClick={() => setTab(t)}
            key={t}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === "Visão geral" && (
        <>
          <section className="panel overview-vehicle">
            <div className="large-car">
              {v?.photo ? <img src={v.photo} /> : <Car size={76} />}
            </div>
            <div className="vehicle-overview">
              <small>Veículo principal vinculado</small>
              <h2>
                {v ? `${v.marca} ${v.modelo}` : "Nenhum veículo cadastrado"}
              </h2>
              {v && (
                <div className="spec-grid">
                  <span>
                    <small>Marca</small>
                    {v.marca}
                  </span>
                  <span>
                    <small>Ano</small>
                    {v.ano_modelo || v.ano_fabricacao || "—"}
                  </span>
                  <span>
                    <small>Quilometragem</small>
                    {Number(v.quilometragem || 0).toLocaleString("pt-BR")} km
                  </span>
                  <span>
                    <small>Cor</small>
                    {v.cor || "—"}
                  </span>
                  <span>
                    <small>Combustível</small>
                    {v.combustivel || "—"}
                  </span>
                  <span>
                    <small>Placa</small>
                    {v.placa}
                  </span>
                </div>
              )}
            </div>
          </section>
          <div className="profile-grid">
            <section className="panel">
              <div className="panel-head">
                <h2>Dados pessoais</h2>
                <UserRound size={16} />
              </div>
              <Info label="WhatsApp" value={c.whatsapp || c.telefone} />
              <Info label="Cliente desde" value={brDate(c.data_cadastro)} />
              <Info label="E-mail" value={c.email} />
              <Info label="Endereço" value={c.endereco} />
            </section>
            <div>
              <div className="mini-grid">
                <section className="panel">
                  <small>Último serviço realizado</small>
                  <h3>{latestService?.descricao || "Nenhum atendimento"}</h3>
                  <small>
                    {latestService
                      ? `${brDate(latestService.data)} · ${[latestService.origem, latestService.observacoes].filter(Boolean).join(" · ")}`
                      : "Registre o primeiro atendimento"}
                  </small>
                </section>
                <section className="panel">
                  <small>Próximo agendamento</small>
                  <h3>{brDate(next?.data)}</h3>
                  <small>{next?.servico_solicitado || "Sem agendamento"}</small>
                </section>
              </div>
              <section className="panel pending">
                <div className="panel-head">
                  <div>
                    <h2>
                      Serviços pendentes (
                      {c.tarefas?.filter((t) => t.status !== "Concluído")
                        .length || 0}
                      )
                    </h2>
                    <small>
                      {v ? `${v.marca} ${v.modelo} · ${v.placa}` : ""}
                    </small>
                  </div>
                  <button
                    className="text-link"
                    onClick={() => setTab("Serviços")}
                  >
                    Abrir lista completa →
                  </button>
                </div>
                {c.tarefas
                  ?.filter((t) => t.status !== "Concluído")
                  .slice(0, 3)
                  .map((t) => (
                    <div className="task-line" key={t.id}>
                      <div>
                        <b>{t.nome}</b>
                        <small>
                          Previsão: {brDate(t.data_prevista)} · Mecânico:{" "}
                          {t.responsavel || "—"}
                        </small>
                      </div>
                      <span
                        className={`tag ${t.prioridade === "Alta" ? "red" : "amber"}`}
                      >
                        {t.prioridade}
                      </span>
                    </div>
                  ))}
                {!c.tarefas?.filter((t) => t.status !== "Concluído").length && (
                  <Empty text="Sem serviços pendentes." />
                )}
              </section>
            </div>
          </div>
        </>
      )}
      {tab.startsWith("Veículos") && (
        <div className="vehicle-grid">
          {c.veiculos?.map((v) => (
            <VehicleCard
              key={v.id}
              v={{ ...v, proprietario: c.nome }}
              open={() => setTab("Visão geral")}
              photo={() => photo?.(v)}
            />
          ))}
        </div>
      )}
      {tab === "Serviços" && (
        <section className="panel">
          <div className="panel-head">
            <h2>Serviços do cliente</h2>
            <button
              className="primary"
              onClick={() =>
                task({
                  cliente_id: c.id,
                  veiculo_id: v?.id,
                  status: "A fazer",
                  prioridade: "Média",
                })
              }
            >
              <Plus size={14} /> Novo serviço
            </button>
          </div>
          {c.tarefas?.map((t) => (
            <div className="task-line">
              <div>
                <b>{t.nome}</b>
                <small>
                  {t.descricao || t.status} ·{" "}
                  {t.responsavel || "Sem responsável"}
                </small>
              </div>
              <span className="tag blue">{t.status}</span>
            </div>
          ))}
          {!c.tarefas?.length && <Empty text="Nenhum serviço cadastrado." />}
        </section>
      )}
      {tab === "Agendamentos" && (
        <section className="panel">
          {c.agendamentos?.map((a) => (
            <div className="task-line">
              <div>
                <b>{a.servico_solicitado}</b>
                <small>
                  {brDate(a.data)} · {a.horario}
                </small>
              </div>
              <span className="tag blue">{a.status}</span>
            </div>
          ))}
          {!c.agendamentos?.length && (
            <Empty text="Nenhum agendamento cadastrado." />
          )}
        </section>
      )}
      {tab === "Observações" && (
        <section className="panel">
          <h2>Observações</h2>
          <p>{c.observacoes || "Nenhuma observação registrada."}</p>
        </section>
      )}
    </>
  );
}

function Tasks({
  tasks,
  clients,
  kanban,
  setKanban,
  add,
  edit,
  change,
  remove,
}) {
  const [selectedServiceScope, setSelectedServiceScope] = useState("all");
  const groups = ["A fazer", "Em andamento", "Concluído"];
  const filteredTasks = tasks.filter((task) => {
    if (selectedServiceScope === "all") return true;
    const [scope, id] = selectedServiceScope.split(":");
    if (scope === "client") return String(task.cliente_id) === id;
    if (scope === "vehicle") return String(task.veiculo_id) === id;
    return true;
  });
  const done = filteredTasks.filter((t) => t.status === "Concluído").length;
  return (
    <>
      <Header
        title="Serviços do veículo"
        desc="Organize e acompanhe a execução técnica das ordens de serviço vinculadas a cada veículo."
        action="Novo serviço"
        onAction={add}
      />
      <section className="panel task-toolbar">
        <label>
          Cliente e veículo selecionado
          <select
            value={selectedServiceScope}
            onChange={(event) => setSelectedServiceScope(event.target.value)}
          >
            <option value="all">Todos os clientes e veículos</option>
            {clients.map((client) => (
              <optgroup key={client.id} label={client.nome}>
                <option value={`client:${client.id}`}>
                  Todos os veículos deste cliente
                </option>
                {(client.veiculos || []).map((vehicle) => (
                  <option key={vehicle.id} value={`vehicle:${vehicle.id}`}>
                    {[vehicle.marca, vehicle.modelo]
                      .filter(Boolean)
                      .join(" ") || "Veículo"}
                    {vehicle.placa ? ` · ${vehicle.placa}` : ""}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <div className="toggle">
          <button
            className={!kanban ? "on" : ""}
            onClick={() => setKanban(false)}
          >
            ☷ Lista
          </button>
          <button
            className={kanban ? "on" : ""}
            onClick={() => setKanban(true)}
          >
            ▦ Kanban
          </button>
        </div>
        <div className="progress-caption">
          {done} de {filteredTasks.length} serviços concluídos{" "}
          <span>
            {filteredTasks.length
              ? Math.round((done / filteredTasks.length) * 100)
              : 0}
            %
          </span>
        </div>
        <Progress
          value={
            filteredTasks.length
              ? Math.round((done / filteredTasks.length) * 100)
              : 0
          }
        />
      </section>
      <div className={kanban ? "kanban" : "task-groups"}>
        {groups.map((g, i) => {
          const rows = filteredTasks.filter((t) => t.status === g);
          return (
            <section className={`task-group group-${i}`} key={g}>
              <h3>
                <i /> {g} <span>{rows.length}</span>
              </h3>
              {rows.map((t) => (
                <div className="task-item" key={t.id}>
                  <input
                    type="checkbox"
                    checked={g === "Concluído"}
                    onChange={() =>
                      change(t.id, g === "Concluído" ? "A fazer" : "Concluído")
                    }
                  />
                  <div className="task-copy">
                    <b>{t.nome}</b>
                    <small>{t.descricao || t.veiculo || t.cliente}</small>
                  </div>
                  <span
                    className={`tag ${t.prioridade === "Alta" ? "red" : t.prioridade === "Baixa" ? "blue" : "amber"}`}
                  >
                    {t.prioridade}
                  </span>
                  <select
                    className="compact"
                    value={t.status}
                    onChange={(e) => change(t.id, e.target.value)}
                  >
                    {groups.map((s) => (
                      <option>{s}</option>
                    ))}
                  </select>
                  <button className="icon-button small" onClick={() => edit(t)}>
                    <Pencil size={14} />
                  </button>
                  <button
                    className="icon-button small"
                    onClick={() => remove(t.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                  <span className="date-small">
                    {brDate(t.data_prevista)}
                    <small>{t.responsavel || ""}</small>
                  </span>
                </div>
              ))}
              {!rows.length && (
                <p className="empty-small">Nenhuma tarefa nesta etapa.</p>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}

function CalendarPage({
  data,
  date,
  setDate,
  view,
  setView,
  add,
  edit,
  change,
}) {
  const weekStart = new Date(date);
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
  const monthStart = new Date(date.getFullYear(), date.getMonth(), 1);
  const monthOffset = (monthStart.getDay() + 6) % 7;
  const firstMonthCell = new Date(
    date.getFullYear(),
    date.getMonth(),
    1 - monthOffset,
  );
  const days =
    view === "Dia"
      ? [new Date(date)]
      : view === "Mês"
        ? Array.from({ length: 42 }, (_, i) => {
            const d = new Date(firstMonthCell);
            d.setDate(d.getDate() + i);
            return d;
          })
        : Array.from({ length: 7 }, (_, i) => {
            const d = new Date(weekStart);
            d.setDate(d.getDate() + i);
            return d;
          });
  const dateKey = (d) =>
    [
      d.getFullYear(),
      String(d.getMonth() + 1).padStart(2, "0"),
      String(d.getDate()).padStart(2, "0"),
    ].join("-");
  const dayLabel = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"];
  const upcoming = data.appointments
    .filter((a) => a.data >= today() && a.status !== "Cancelado")
    .slice(0, 5);
  const move = (step) => {
    const next = new Date(date);
    if (view === "Dia") next.setDate(next.getDate() + step);
    else if (view === "Mês") next.setMonth(next.getMonth() + step);
    else next.setDate(next.getDate() + 7 * step);
    setDate(next);
  };
  const heading =
    view === "Mês"
      ? date.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })
      : view === "Dia"
        ? date.toLocaleDateString("pt-BR", {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
          })
        : `${days[0].toLocaleDateString("pt-BR", { day: "numeric", month: "long" })} – ${days[6].toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" })}`;
  return (
    <>
      <Header
        title="Agendamentos"
        desc="Controle os horários marcados de entrada de veículos, boxes de atendimento e confirmações."
        action="Novo agendamento"
        onAction={add}
      />
      <div className="calendar-tools">
        <div className="cal-nav">
          <button className="icon-button" onClick={() => move(-1)}>
            <ChevronLeft />
          </button>
          <button className="icon-button" onClick={() => setDate(new Date())}>
            Hoje
          </button>
          <button className="icon-button" onClick={() => move(1)}>
            <ChevronRight />
          </button>
          <b>{heading}</b>
        </div>
        <div className="toggle">
          {["Dia", "Semana", "Mês"].map((x) => (
            <button
              className={view === x ? "on" : ""}
              onClick={() => setView(x)}
            >
              {x}
            </button>
          ))}
        </div>
      </div>
      <div className="calendar-layout">
        {view === "Mês" ? (
          <section className="month-grid panel">
            {["SEG", "TER", "QUA", "QUI", "SEX", "SÁB", "DOM"].map((d) => (
              <div className="month-weekday">{d}</div>
            ))}
            {days.map((day) => (
              <button
                className={`month-cell ${day.getMonth() !== date.getMonth() ? "outside" : ""}`}
                onClick={() => {
                  setDate(day);
                  setView("Dia");
                }}
              >
                <b>{day.getDate()}</b>
                {data.appointments
                  .filter((a) => a.data === dateKey(day))
                  .slice(0, 2)
                  .map((a) => (
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        edit(a);
                      }}
                    >
                      {a.horario} · {a.cliente}
                    </span>
                  ))}
              </button>
            ))}
          </section>
        ) : (
          <section
            className="calendar-grid panel"
            style={{
              gridTemplateColumns: `43px repeat(${days.length},minmax(58px,1fr))`,
            }}
          >
            <div className="time-col">
              BRT
              {Array.from({ length: 10 }, (_, i) => (
                <span>{`${String(i + 8).padStart(2, "0")}:00`}</span>
              ))}
            </div>
            {days.map((day) => (
              <div className="day-col" key={dateKey(day)}>
                <div className="day-head">
                  <small>{dayLabel[day.getDay()]}</small>
                  <b>{String(day.getDate()).padStart(2, "0")}</b>
                </div>
                {Array.from({ length: 10 }, (_, i) => (
                  <div className="hour-cell" key={i} />
                ))}
                {data.appointments
                  .filter((a) => a.data === dateKey(day))
                  .map((a) => (
                    <button
                      key={a.id}
                      className={`calendar-event ${a.status === "Concluído" ? "green-event" : a.status === "Cancelado" ? "red-event" : "blue-event"}`}
                      style={{
                        top: `${57 + (parseInt(a.horario?.slice(0, 2) || 8) - 8) * 75 + (parseInt(a.horario?.slice(3) || 0) / 60) * 75}px`,
                      }}
                      onClick={() => edit(a)}
                    >
                      <b>
                        {a.horario} · {a.veiculo || a.servico_solicitado}
                      </b>
                      <span>{a.cliente}</span>
                    </button>
                  ))}
              </div>
            ))}
          </section>
        )}
        <section className="panel upcoming">
          <h2>Próximos agendamentos</h2>
          <small>Compromissos desta semana</small>
          {upcoming.map((a) => (
            <button
              className="upcoming-card"
              key={a.id}
              onClick={() => edit(a)}
            >
              <span>
                {brDate(a.data)} · {a.horario}
              </span>
              <b>{a.cliente}</b>
              <small>
                {a.veiculo || "Veículo"} · {a.placa || ""}
              </small>
              <small>{a.servico_solicitado}</small>
              <i>{a.status}</i>
            </button>
          ))}
          {!upcoming.length && <Empty text="Sem compromissos próximos." />}
        </section>
      </div>
    </>
  );
}
function SettingsPage({
  settings,
  save,
  backup,
  restore,
  remoteApi,
  backupInProgress = false,
}) {
  const [officeProfile, setOfficeProfile] = useState({
    nome_oficina: settings.nome_oficina || "Oficina JR",
    cidade: settings.cidade || "São Paulo, SP",
    horario: settings.horario || "Segunda a sexta · 08:00 – 17:00",
    fuso_horario: settings.fuso_horario || "Horário de Brasília · UTC−3",
    endereco_oficina: settings.endereco_oficina || "",
    whatsapp_oficina: settings.whatsapp_oficina || "",
    instagram_oficina: settings.instagram_oficina || "",
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const savingProfileRef = useRef(false);
  useEffect(() => {
    setOfficeProfile({
      nome_oficina: settings.nome_oficina || "Oficina JR",
      cidade: settings.cidade || "São Paulo, SP",
      horario: settings.horario || "Segunda a sexta · 08:00 – 17:00",
      fuso_horario: settings.fuso_horario || "Horário de Brasília · UTC−3",
      endereco_oficina: settings.endereco_oficina || "",
      whatsapp_oficina: settings.whatsapp_oficina || "",
      instagram_oficina: settings.instagram_oficina || "",
    });
  }, [
    settings.nome_oficina,
    settings.cidade,
    settings.horario,
    settings.fuso_horario,
    settings.endereco_oficina,
    settings.whatsapp_oficina,
    settings.instagram_oficina,
  ]);
  async function saveOfficeProfile() {
    if (savingProfileRef.current) return;
    savingProfileRef.current = true;
    setSavingProfile(true);
    try {
      await save(officeProfile);
    } finally {
      savingProfileRef.current = false;
      setSavingProfile(false);
    }
  }
  function setProfileField(key, value) {
    setOfficeProfile((current) => ({ ...current, [key]: value }));
  }

  return (
    <>
      <Header
        title="Configurações"
        desc="Consulte os dados da oficina e personalize a aparência do sistema."
        action="Voltar ao dashboard"
        onAction={() => window.dispatchEvent(new CustomEvent("go-dashboard"))}
      />
      <div className="settings-grid">
        <section className="panel">
          <h2>Perfil da oficina</h2>
          <small>Dados exibidos no ambiente de gestão</small>
          <div className="settings-contact-fields">
            <label>
              Nome comercial
              <input
                value={officeProfile.nome_oficina}
                onChange={(e) =>
                  setProfileField("nome_oficina", e.target.value)
                }
                placeholder="Nome da oficina"
              />
            </label>
            <label>
              Cidade
              <input
                value={officeProfile.cidade}
                onChange={(e) => setProfileField("cidade", e.target.value)}
                placeholder="Cidade e estado"
              />
            </label>
            <label>
              Horário de atendimento
              <input
                value={officeProfile.horario}
                onChange={(e) => setProfileField("horario", e.target.value)}
                placeholder="Dias e horários"
              />
            </label>
            <label>
              Fuso horário
              <input
                value={officeProfile.fuso_horario}
                onChange={(e) =>
                  setProfileField("fuso_horario", e.target.value)
                }
                placeholder="Ex.: Horário de Brasília · UTC−3"
              />
            </label>
            <label>
              Endereço
              <input
                value={officeProfile.endereco_oficina}
                onChange={(e) =>
                  setProfileField("endereco_oficina", e.target.value)
                }
                placeholder="Endereço da oficina"
              />
            </label>
            <label>
              WhatsApp da oficina
              <input
                type="tel"
                value={officeProfile.whatsapp_oficina}
                onChange={(e) =>
                  setProfileField("whatsapp_oficina", e.target.value)
                }
                placeholder="Número de celular"
              />
            </label>
            <label>
              Instagram
              <input
                value={officeProfile.instagram_oficina}
                onChange={(e) =>
                  setProfileField("instagram_oficina", e.target.value)
                }
                placeholder="@perfil ou link"
              />
            </label>
            <button
              className="primary settings-save-button"
              onClick={saveOfficeProfile}
              disabled={savingProfile}
              aria-busy={savingProfile}
            >
              {savingProfile ? (
                <>
                  <span className="btn-spinner" aria-hidden="true" />
                  Salvando...
                </>
              ) : (
                "Salvar dados da oficina"
              )}
            </button>
          </div>
        </section>
        <section className="panel">
          <h2>Conta em uso</h2>
          <small>Informações de acesso ao espaço de trabalho</small>
          <Info label="Usuário" value="Júnior Almeida" />
          <Info label="Permissão" value="Gerente Técnico / Administrador" />
          <Info label="Idioma" value="Português (Brasil)" />
        </section>
      </div>
      <section className="panel appearance">
        <div className="panel-head">
          <div>
            <h2>Aparência do sistema</h2>
            <small>
              Escolha o tema visual exibido nas estações de trabalho da oficina
            </small>
          </div>
          <span className="tag blue">
            Tema {settings.theme === "light" ? "claro" : "escuro"} ativo
          </span>
        </div>
        <div className="theme-options">
          {[
            [
              "dark",
              "Tema escuro",
              "Superfícies em grafite para uso prolongado",
              Moon,
            ],
            [
              "light",
              "Tema claro",
              "Fundo claro de alto contraste para ambientes iluminados",
              Sun,
            ],
          ].map(([t, n, d, I]) => (
            <button
              className={
                (!settings.theme && t === "dark") || settings.theme === t
                  ? "chosen"
                  : ""
              }
              onClick={() => save({ theme: t })}
            >
              <I />
              <div>
                <b>{n}</b>
                <small>{d}</small>
              </div>
              <span>
                {(!settings.theme && t === "dark") || settings.theme === t
                  ? "✓"
                  : "○"}
              </span>
            </button>
          ))}
        </div>
      </section>
      <div className="settings-backup-actions">
        <button
          className="secondary"
          onClick={backup}
          disabled={backupInProgress}
        >
          <Download size={15} />
          {backupInProgress ? "Gerando e salvando..." : "Criar backup"}
        </button>
        {!remoteApi && (
          <button className="secondary" onClick={restore}>
            Restaurar backup
          </button>
        )}
      </div>
    </>
  );
}

export {
  Clients,
  Dashboard,
  Vehicles,
  VehicleCard,
  Photo,
  VehicleDetail,
  ClientProfile,
  Tasks,
  CalendarPage,
  SettingsPage,
};
