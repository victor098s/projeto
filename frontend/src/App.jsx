import React, { useEffect, useMemo, useState } from "react";
import {
  LayoutDashboard,
  Users,
  Car,
  Wrench,
  CalendarDays,
  Settings,
  Plus,
  Search,
  Eye,
  Pencil,
  Trash2,
  X,
  ChevronLeft,
  ChevronRight,
  Moon,
  Sun,
  ArrowLeft,
  Check,
  ImagePlus,
  Download,
  ClipboardList,
  Filter,
  Clock,
  UserRound,
  CircleCheck,
  AlertCircle,
  FileText,
} from "lucide-react";
import { ServiceNotesPage } from "./components/ServiceNotes.jsx";
import { apiInvoke, isRemoteApi } from "./api/client.js";
import {
  Clients,
  Dashboard,
  Vehicles,
  VehicleDetail,
  ClientProfile,
  Tasks,
  CalendarPage,
  SettingsPage,
} from "./components/screens.jsx";
import { Form, Modal } from "./components/shared.jsx";
import logoOficina from "./assets/logo_oficinajr-certo.png";
const api = window.oficina;
const today = () => {
  const d = new Date();
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
};
const brDate = (s) =>
  s ? new Date(`${s}T12:00:00`).toLocaleDateString("pt-BR") : "—";
const emptyVehicle = () => ({
  marca: "",
  modelo: "",
  ano: "",
  placa: "",
  cor: "",
  quilometragem: "",
  combustivel: "Flex",
});
function App() {
  const [data, setData] = useState({
    clients: [],
    vehicles: [],
    appointments: [],
    tasks: [],
    dashboard: {},
    settings: {},
  });
  const [page, setPage] = useState("Dashboard"),
    [selected, setSelected] = useState(null),
    [query, setQuery] = useState(""),
    [modal, setModal] = useState(null),
    [editing, setEditing] = useState(null),
    [notice, setNotice] = useState(""),
    [noticeType, setNoticeType] = useState("success"),
    [backupInProgress, setBackupInProgress] = useState(false),
    [kanban, setKanban] = useState(false),
    [calendarDate, setCalendarDate] = useState(new Date()),
    [view, setView] = useState("Semana");
  async function refresh() {
    try {
      const d = await apiInvoke("init");
      setData(d);
    } catch (e) {
      flash(e.message, "error");
    }
  }
  useEffect(() => {
    refresh();
  }, [page]);
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, 10000);
    const refreshOnFocus = () => refresh();
    window.addEventListener("focus", refreshOnFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refreshOnFocus);
    };
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = data.settings?.theme || "dark";
  }, [data.settings]);
  function flash(m, type = "success") {
    setNotice(m);
    setNoticeType(type);
    setTimeout(() => setNotice(""), 3500);
  }
  const call = async (action, p) => {
    try {
      const v = await apiInvoke(action, p);
      await refresh();
      setModal(null);
      setEditing(null);
      flash("Alterações salvas.");
      return v;
    } catch (e) {
      flash(e.message || "Não foi possível concluir.", "error");
      return null;
    }
  };
  const menu = [
    ["Dashboard", LayoutDashboard],
    ["Clientes", Users],
    ["Veículos", Car],
    ["Serviços", Wrench],
    ["Notas de Serviço", FileText],
    ["Agendamentos", CalendarDays],
    ["Configurações", Settings],
  ];
  function openClient(c) {
    setSelected(c);
    setPage("Perfil");
  }
  function editClient(c) {
    setEditing(c || { data_cadastro: today(), veiculos: [emptyVehicle()] });
    setModal("client");
  }
  async function changeVehiclePhoto(v) {
    try {
      const p = await api.pickPhoto(v.id);
      if (p) {
        await refresh();
        flash("Fotografia atualizada.");
      }
    } catch (e) {
      flash(
        e.message || "Não foi possível atualizar a fotografia.",
        "error",
      );
    }
  }
  const filteredClients = useMemo(
    () => {
      const search = query.toLowerCase();
      return data.clients.filter((c) => {
        const vehicles = (c.veiculos || [])
          .map((vehicle) => `${vehicle.marca} ${vehicle.modelo} ${vehicle.placa}`)
          .join(" ");
        return `${c.nome} ${c.whatsapp} ${c.veiculo} ${c.placa} ${vehicles}`
          .toLowerCase()
          .includes(search);
      });
    },
    [data.clients, query],
  );
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <img
            src={logoOficina}
            alt="Oficina JR"
            className="brand-logo"
          />
          <small>Gestão Automotiva</small>
        </div>
        <nav>
          {menu.map(([n, I]) => (
            <button
              key={n}
              className={
                page === n ||
                (page === "Perfil" && n === "Clientes") ||
                (page === "Detalhe" && n === "Veículos")
                  ? "active"
                  : ""
              }
              onClick={() => setPage(n)}
            >
              <I size={17} />
              {n}
            </button>
          ))}
        </nav>
        <div className="profile">
          <span className="avatar">JA</span>
          <div>
            <b>Sergio Pistor Junior</b>
            <small>Gerente Técnico</small>
          </div>
        </div>
      </aside>
      <main className="main">
        {page === "Clientes" ? (
          <Clients
            rows={filteredClients}
            query={query}
            setQuery={setQuery}
            edit={editClient}
            open={openClient}
            remove={(c) => {
              if (confirm(`Excluir permanentemente ${c.nome} e os dados vinculados? Essa ação não poderá ser desfeita.`))
                call("client.delete", { id: c.id });
            }}
            create={() => editClient()}
          />
        ) : page === "Perfil" && selected ? (
          <ClientProfile
            client={
              data.clients.find(
                (x) => String(x.id) === String(selected.id),
              ) || selected
            }
            setPage={setPage}
            edit={editClient}
            photo={changeVehiclePhoto}
            newService={(client) => {
              const currentClient =
                client ||
                data.clients.find((x) => String(x.id) === String(selected.id)) ||
                selected;
              setEditing({
                cliente_id: currentClient.id,
                veiculo_id: currentClient.veiculos?.[0]?.id || "",
                descricao: "",
              });
              setModal("service");
            }}
            task={(t) => {
              setEditing(t);
              setModal("task");
            }}
            appointment={() => {
              setEditing({
                cliente_id: selected.id,
                data: today(),
                horario: "09:00",
                duracao: 60,
                status: "Agendado",
              });
              setModal("appointment");
            }}
          />
        ) : page === "Veículos" ? (
          <Vehicles
            rows={data.vehicles.filter((v) =>
              `${v.marca} ${v.modelo} ${v.placa} ${v.proprietario}`
                .toLowerCase()
                .includes(query.toLowerCase()),
            )}
            query={query}
            setQuery={setQuery}
            open={(v) => {
              setSelected(v);
              setPage("Detalhe");
            }}
            photo={changeVehiclePhoto}
          />
        ) : page === "Detalhe" && selected ? (
          (() => {
            const currentVehicle =
              data.vehicles.find((v) => String(v.id) === String(selected.id)) ||
              selected;
            const ownerClient = data.clients.find(
              (c) => String(c.id) === String(currentVehicle.cliente_id),
            );
            return (
              <VehicleDetail
                vehicle={currentVehicle}
                owner={ownerClient}
                back={() => setPage("Veículos")}
                openOwner={() => {
                  if (ownerClient) openClient(ownerClient);
                  else setPage("Clientes");
                }}
                openClients={() => setPage("Clientes")}
                photo={changeVehiclePhoto}
                newService={() => {
                  setEditing({
                    cliente_id: currentVehicle.cliente_id,
                    veiculo_id: currentVehicle.id,
                    descricao: "",
                  });
                  setModal("service");
                }}
              />
            );
          })()
        ) : page === "Serviços" ? (
          <Tasks
            tasks={data.tasks}
            clients={data.clients}
            kanban={kanban}
            setKanban={setKanban}
            add={() => {
              setEditing({
                cliente_id: data.clients[0]?.id,
                status: "A fazer",
                prioridade: "Média",
              });
              setModal("task");
            }}
            edit={(t) => {
              setEditing(t);
              setModal("task");
            }}
            change={(id, status) => call("task.status", { id, status })}
            remove={(id) => call("task.delete", { id })}
          />
        ) : page === "Notas de Serviço" ? (
          <ServiceNotesPage
            clients={data.clients}
            settings={data.settings}
            flash={flash}
            onDataChanged={refresh}
          />
        ) : page === "Agendamentos" ? (
          <CalendarPage
            data={data}
            date={calendarDate}
            setDate={setCalendarDate}
            view={view}
            setView={setView}
            add={() => {
              setEditing({
                data: today(),
                horario: "09:00",
                duracao: 60,
                status: "Agendado",
              });
              setModal("appointment");
            }}
            edit={(a) => {
              setEditing(a);
              setModal("appointment");
            }}
            change={(id, status) => call("appointment.status", { id, status })}
          />
        ) : page === "Configurações" ? (
          <SettingsPage
            settings={data.settings}
            remoteApi={isRemoteApi()}
            save={(p) => call("settings.save", p)}
            backup={async () => {
              setBackupInProgress(true);
              flash("Gerando e salvando backup...");
              try {
                const result = await api.backup();
                if (!result) {
                  setNotice("");
                  return;
                }
                const filePath =
                  typeof result === "string" ? result : result.filePath;
                const size =
                  typeof result === "string"
                    ? ""
                    : ` (${(result.size / (1024 * 1024)).toFixed(2)} MB)`;
                flash(`Backup concluído: ${filePath}${size}`);
              } catch (e) {
                flash(
                  e.message || "Falha ao gerar backup.",
                  "error",
                );
              } finally {
                setBackupInProgress(false);
              }
            }}
            restore={async () => {
              if (
                !confirm(
                  "A restauração substituirá os dados atuais pelo conteúdo do arquivo selecionado. Continuar?",
                )
              )
                return;
              try {
                const v = await api.restore();
                if (v) {
                  await refresh();
                  flash(v.message);
                }
              } catch (e) {
                flash(e.message || "Não foi possível restaurar o backup.", "error");
              }
            }}
            backupInProgress={backupInProgress}
          />
        ) : (
          <Dashboard
            data={data}
            goto={setPage}
            open={(id) => {
              const c = data.clients.find((c) => c.id === id);
              if (c) openClient(c);
            }}
          />
        )}
      </main>
      {notice && (
        <div className={`toast ${noticeType}`}>
          {noticeType === "error" ? <AlertCircle size={17} /> : <CircleCheck size={17} />}
          {notice}
        </div>
      )}
      {modal && (
        <Modal
          title={
            modal === "client"
              ? editing?.id
                ? "Editar cliente"
                : "Cadastro de novo cliente"
              : modal === "appointment"
                ? "Novo agendamento"
                : modal === "task"
                  ? "Novo serviço"
                  : "Novo atendimento"
          }
          close={() => {
            setModal(null);
            setEditing(null);
          }}
        >
          <Form
            type={modal}
            value={editing || {}}
            clients={data.clients}
            close={() => {
              setModal(null);
              setEditing(null);
            }}
            save={async (v) => {
              if (modal === "client") {
                await call("client.save", v);
                if (v.id) openClient({ ...editing, ...v });
              } else
                await call(
                  modal === "appointment"
                    ? "appointment.save"
                    : modal === "task"
                      ? "task.save"
                      : "service.add",
                  v,
                );
            }}
          />
        </Modal>
      )}
    </div>
  );
}
window.addEventListener("go-services", () =>
  document.querySelector("aside nav button:nth-child(4)")?.click(),
);
window.addEventListener("go-dashboard", () =>
  document.querySelector("aside nav button")?.click(),
);
export default App;
