import fs from "node:fs";
import path from "node:path";
import { db, pool } from "../config/database.js";

const q = (sql, values = []) => pool.query(sql, values);

export async function initialize() {
  const clients = (await q("SELECT * FROM clientes WHERE ativo = 1 ORDER BY nome")).rows;
  const vehicles = (await q(
    "SELECT v.*, c.nome AS proprietario FROM veiculos v JOIN clientes c ON c.id = v.cliente_id WHERE c.ativo = 1 ORDER BY v.id DESC",
  )).rows;
  const appointments = (await q(
    "SELECT a.*, c.nome AS cliente, v.modelo AS veiculo, v.placa FROM agendamentos a JOIN clientes c ON c.id = a.cliente_id LEFT JOIN veiculos v ON v.id = a.veiculo_id ORDER BY a.data, a.horario",
  )).rows;
  const tasks = (await q(
    "SELECT t.*, c.nome AS cliente, v.modelo AS veiculo FROM tarefas t JOIN clientes c ON c.id = t.cliente_id LEFT JOIN veiculos v ON v.id = t.veiculo_id ORDER BY t.id DESC",
  )).rows;
  const settingsRows = (await q("SELECT chave, valor FROM configuracoes")).rows;

  const clientRows = await Promise.all(clients.map(async (client) => {
    const [vehicleRows, appointmentRows, taskRows, attendanceRows, noteRows] = await Promise.all([
      q("SELECT * FROM veiculos WHERE cliente_id = ? ORDER BY principal DESC, id", [client.id]),
      q("SELECT * FROM agendamentos WHERE cliente_id = ? ORDER BY data DESC, horario DESC", [client.id]),
      q("SELECT * FROM tarefas WHERE cliente_id = ? ORDER BY id DESC", [client.id]),
      q("SELECT * FROM atendimentos WHERE cliente_id = ? ORDER BY data DESC, id DESC", [client.id]),
      q(
        `SELECT n.id_nota, n.numero_nota, n.id_cliente, n.id_veiculo,
               n.data_servico, n.data_emissao,
                n.valor_total, n.status, n.status_pagamento, n.descricao_servico,
                COALESCE(n.veiculo_marca_snapshot, v.marca, '') AS veiculo_marca,
                COALESCE(n.veiculo_modelo_snapshot, v.modelo, '') AS veiculo_modelo,
                COALESCE(n.veiculo_placa_snapshot, v.placa, '') AS veiculo_placa
         FROM notas_servico n
         LEFT JOIN veiculos v ON v.id = n.id_veiculo
         WHERE (n.id_cliente = ? OR v.cliente_id = ?) AND n.status <> 'Arquivada'
         ORDER BY n.data_servico DESC, n.id_nota DESC`,
        [client.id, client.id],
      ),
    ]);

    const mainVehicle = vehicleRows.rows[0];
    return {
      ...client,
      veiculo: mainVehicle ? `${mainVehicle.modelo} ${mainVehicle.ano_modelo || mainVehicle.ano_fabricacao || ""}`.trim() : "",
      placa: mainVehicle?.placa || "",
      veiculos: vehicleRows.rows,
      agendamentos: appointmentRows.rows,
      tarefas: taskRows.rows,
      atendimentos: attendanceRows.rows,
      notes: noteRows.rows.map((row) => ({
        ...row,
        id_nota: Number(row.id_nota),
        id_cliente: row.id_cliente ? Number(row.id_cliente) : null,
        id_veiculo: row.id_veiculo ? Number(row.id_veiculo) : null,
        valor_total: Number(row.valor_total) || 0,
      })),
    };
  }));

  const revenueRows = (await q(
    `WITH RECURSIVE days(date) AS (
       VALUES(date('now', '-364 days'))
       UNION ALL
       SELECT date(date, '+1 day') FROM days WHERE date < date('now')
     )
     SELECT d.date AS data, COALESCE(SUM(n.valor_total), 0) AS total
     FROM days d
     LEFT JOIN notas_servico n ON n.data_servico = d.date AND n.status = 'Emitida'
     GROUP BY d.date ORDER BY d.date`,
  )).rows;

  const counts = (await q(
    `SELECT
       (SELECT COUNT(*) FROM clientes WHERE ativo = 1) AS clients,
       (SELECT COUNT(*) FROM veiculos v JOIN clientes c ON c.id = v.cliente_id WHERE c.ativo = 1) AS vehicles,
       (SELECT COUNT(*) FROM agendamentos WHERE data BETWEEN date('now') AND date('now', '+7 days') AND status NOT IN ('Cancelado','Concluído')) AS appointments,
       (SELECT COUNT(*) FROM tarefas WHERE status <> 'Concluído') AS open_tasks`,
  )).rows[0];
  const activity = (await q(
    `SELECT
       (SELECT COUNT(*) FROM ordens_servico WHERE status <> 'Concluído') AS active_orders,
       (SELECT COUNT(*) FROM agendamentos WHERE data = date('now') AND status NOT IN ('Cancelado','Concluído')) AS appointments_today`,
  )).rows[0];
  const upcoming = (await q(
    `SELECT a.*, c.nome AS cliente, COALESCE(v.marca || ' ' || v.modelo, '') AS veiculo, v.placa
     FROM agendamentos a
     JOIN clientes c ON c.id = a.cliente_id
     LEFT JOIN veiculos v ON v.id = a.veiculo_id
     WHERE a.data >= date('now') AND a.status NOT IN ('Cancelado','Concluído')
     ORDER BY a.data, a.horario LIMIT 6`,
  )).rows;
  const orders = (await q(
    `SELECT o.*, c.nome AS cliente, COALESCE(v.marca || ' ' || v.modelo, '') AS veiculo,
            (SELECT COUNT(*) FROM tarefas t WHERE t.veiculo_id = o.veiculo_id AND t.status = 'Concluído') AS feitos,
            (SELECT COUNT(*) FROM tarefas t WHERE t.veiculo_id = o.veiculo_id) AS total
     FROM ordens_servico o
     JOIN clientes c ON c.id = o.cliente_id
     LEFT JOIN veiculos v ON v.id = o.veiculo_id
     WHERE o.status <> 'Concluído' ORDER BY o.id DESC LIMIT 4`,
  )).rows;
  const paymentNotes = (await q(
    `SELECT id_nota, numero_nota, cliente_nome_snapshot AS cliente, valor_total,
            status_pagamento, data_servico
     FROM notas_servico
     WHERE status NOT IN ('Cancelada','Arquivada')
     ORDER BY data_servico DESC, id_nota DESC LIMIT 5`,
  )).rows;

  return {
    clients: clientRows,
    vehicles,
    appointments,
    tasks,
    settings: Object.fromEntries(settingsRows.map((row) => [row.chave, row.valor])),
    dashboard: {
      clients: Number(counts.clients),
      vehicles: Number(counts.vehicles),
      appointments: Number(counts.appointments),
      openTasks: Number(counts.open_tasks),
      activeOrders: Number(activity.active_orders),
      appointmentsToday: Number(activity.appointments_today),
      upcoming,
      orders,
      paymentNotes: paymentNotes.map((row) => ({
        ...row,
        id_nota: Number(row.id_nota),
        valor_total: Number(row.valor_total) || 0,
      })),
      revenue: revenueRows.map((row) => ({
        data: row.data,
        total: Number(row.total) || 0,
      })),
    },
  };
}

export async function completedServices(monthValue) {
  const now = new Date();
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const month = /^\d{4}-\d{2}$/.test(String(monthValue || ""))
    ? `${monthValue}-01`
    : `${currentMonth}-01`;
  const monthDate = new Date(`${month}T12:00:00`);
  if (Number.isNaN(monthDate.getTime())) throw new Error("Mês inválido.");
  const formatLocalDate = (date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const monthStart = month;
  const previousStart = new Date(monthDate);
  previousStart.setMonth(previousStart.getMonth() - 1);
  const previous = formatLocalDate(previousStart);
  const next = new Date(monthDate);
  next.setMonth(next.getMonth() + 1);
  const monthEnd = formatLocalDate(next);

  const totals = db.prepare(
    `SELECT
       (SELECT COUNT(*) FROM notas_servico WHERE status='Emitida' AND data_servico>=? AND data_servico<?) AS current_total,
       (SELECT COUNT(*) FROM notas_servico WHERE status='Emitida' AND data_servico>=? AND data_servico<?) AS previous_total`,
  ).get(monthStart, monthEnd, previous, monthStart);

  const weeks = [];
  const daysInMonth = new Date(
    monthDate.getFullYear(),
    monthDate.getMonth() + 1,
    0,
  ).getDate();
  for (let index = 1; index <= Math.ceil(daysInMonth / 7); index += 1) {
    const start = new Date(monthDate);
    start.setDate(1 + (index - 1) * 7);
    const end = new Date(start);
    end.setDate(start.getDate() + 7);
    const total = db.prepare(
      `SELECT COUNT(*) AS total FROM notas_servico
       WHERE status='Emitida' AND data_servico>=? AND data_servico<?`,
    ).get(formatLocalDate(start), formatLocalDate(end)).total;
    weeks.push({ week: index, total: Number(total) });
  }
  return {
    month,
    current_total: Number(totals.current_total),
    previous_total: Number(totals.previous_total),
    weeks,
  };
}

export async function saveClient(data) {
  const values = [
    String(data.nome || "").trim(),
    data.whatsapp || null,
    data.email || null,
    data.endereco || null,
    data.observacoes || null,
  ];

  return db.transaction(() => {
    let id = Number(data.id) || null;
    if (id) {
      db.prepare(
        `UPDATE clientes SET nome=?, whatsapp=?, email=?, endereco=?, observacoes=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`,
      ).run(...values, id);
    } else {
      id = db.prepare(
        `INSERT INTO clientes(nome,whatsapp,email,endereco,observacoes,data_cadastro)
         VALUES(?,?,?,?,?,COALESCE(?,date('now')))`,
      ).run(...values, data.data_cadastro || null).lastInsertRowid;
    }

    const vehicles = Array.isArray(data.veiculos) ? data.veiculos : null;
    const retainedIds = new Set(
      (vehicles || [])
        .filter((vehicle) => vehicle.id)
        .map((vehicle) => Number(vehicle.id)),
    );
    for (const vehicle of vehicles || []) {
      if (!vehicle.marca && !vehicle.modelo) continue;
      const toYear = (value) => {
        const number = Number(value);
        return Number.isInteger(number) && number > 0 ? number : null;
      };
      const vehicleValues = [
        vehicle.marca,
        vehicle.modelo,
        toYear(vehicle.ano_fabricacao),
        toYear(vehicle.ano ?? vehicle.ano_modelo),
        String(vehicle.placa || "").toUpperCase(),
        vehicle.cor || null,
        Number(vehicle.quilometragem) || 0,
        vehicle.combustivel || null,
      ];
      if (vehicle.id) {
        db.prepare(
          `UPDATE veiculos SET marca=?,modelo=?,ano_fabricacao=?,ano_modelo=?,placa=?,cor=?,quilometragem=?,combustivel=?,updated_at=CURRENT_TIMESTAMP
           WHERE id=? AND cliente_id=?`,
        ).run(...vehicleValues, vehicle.id, id);
      } else {
        const inserted = db.prepare(
          `INSERT INTO veiculos(cliente_id,marca,modelo,ano_fabricacao,ano_modelo,placa,cor,quilometragem,combustivel,principal)
           VALUES(?,?,?,?,?,?,?,?,?,?)`,
        ).run(id, ...vehicleValues, vehicle.principal ? 1 : 0);
        retainedIds.add(Number(inserted.lastInsertRowid));
      }
    }
    if (vehicles) {
      const existingVehicles = db
        .prepare("SELECT id FROM veiculos WHERE cliente_id=?")
        .all(id);
      for (const vehicle of existingVehicles) {
        if (retainedIds.has(Number(vehicle.id))) continue;
        db.prepare("UPDATE notas_servico SET id_veiculo=NULL WHERE id_veiculo=?").run(
          vehicle.id,
        );
        db.prepare("DELETE FROM veiculos WHERE id=? AND cliente_id=?").run(
          vehicle.id,
          id,
        );
      }
    }
    return Number(id);
  })();
}

async function deleteClient(id) {
  const clientId = Number(id);
  db.transaction(() => {
    const client = db.prepare("SELECT id FROM clientes WHERE id=?").get(clientId);
    if (!client) throw new Error("Cliente não encontrado.");
    db.prepare(
      `DELETE FROM historico_alteracoes
       WHERE (entidade='clientes' AND entidade_id=?)
          OR (entidade='veiculos' AND entidade_id IN (SELECT id FROM veiculos WHERE cliente_id=?))
          OR (entidade='notas_servico' AND entidade_id IN (
            SELECT id_nota FROM notas_servico
            WHERE id_cliente=? OR id_veiculo IN (SELECT id FROM veiculos WHERE cliente_id=?)
          ))`,
    ).run(clientId, clientId, clientId, clientId);
    db.prepare(
      `DELETE FROM notas_servico
       WHERE id_cliente=? OR id_veiculo IN (SELECT id FROM veiculos WHERE cliente_id=?)`,
    ).run(clientId, clientId);
    db.prepare("DELETE FROM agendamentos WHERE cliente_id=?").run(clientId);
    db.prepare("DELETE FROM tarefas WHERE cliente_id=?").run(clientId);
    db.prepare("DELETE FROM atendimentos WHERE cliente_id=?").run(clientId);
    db.prepare("DELETE FROM ordens_servico WHERE cliente_id=?").run(clientId);
    db.prepare("DELETE FROM veiculos WHERE cliente_id=?").run(clientId);
    db.prepare("DELETE FROM clientes WHERE id=?").run(clientId);
  })();
}

function minutes(value) {
  const match = /^(\d{1,2}):(\d{2})/.exec(String(value));
  return match ? Number(match[1]) * 60 + Number(match[2]) : 0;
}

export async function execute(action, payload = {}) {
  switch (action) {
    case "init": return initialize();
    case "dashboard.services": return completedServices(payload.month);
    case "client.save": return { id: await saveClient(payload), ...(await initialize()) };
    case "client.delete":
      await deleteClient(payload.id);
      return { clients: (await initialize()).clients };
    case "appointment.save": {
      const proposedStart = minutes(payload.horario);
      const proposedDuration = Number(payload.duracao) || 60;
      const proposedEnd = proposedStart + proposedDuration;
      const rows = db.prepare(
        "SELECT id, horario, duracao FROM agendamentos WHERE data=? AND status<>? AND id<>?",
      ).all(payload.data, "Cancelado", payload.id || 0);
      const conflict = rows.find((row) => {
        const start = minutes(row.horario);
        const end = start + (Number(row.duracao) || 60);
        return proposedStart < end && start < proposedEnd;
      });
      if (conflict) throw Error("Já existe um compromisso nesse horário.");
      const values = [
        payload.cliente_id,
        payload.veiculo_id || null,
        payload.servico_solicitado,
        payload.data,
        payload.horario,
        proposedDuration,
        payload.observacoes || null,
        payload.status || "Agendado",
      ];
      if (payload.id) {
        db.prepare(
          `UPDATE agendamentos SET cliente_id=?,veiculo_id=?,servico_solicitado=?,data=?,horario=?,duracao=?,observacoes=?,status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?`,
        ).run(...values, payload.id);
      } else {
        db.prepare(
          `INSERT INTO agendamentos(cliente_id,veiculo_id,servico_solicitado,data,horario,duracao,observacoes,status)
           VALUES(?,?,?,?,?,?,?,?)`,
        ).run(...values);
      }
      return initialize();
    }
    case "appointment.status":
      db.prepare("UPDATE agendamentos SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").run(payload.status, payload.id);
      return initialize();
    case "appointment.delete":
      db.prepare("DELETE FROM agendamentos WHERE id=?").run(payload.id);
      return initialize();
    case "task.save":
      if (payload.id) {
        db.prepare(
          `UPDATE tarefas SET nome=?,descricao=?,prioridade=?,status=?,data_prevista=?,responsavel=?,observacoes=?,updated_at=CURRENT_TIMESTAMP WHERE id=?`,
        ).run(payload.nome, payload.descricao || null, payload.prioridade || "Média", payload.status || "A fazer", payload.data_prevista || null, payload.responsavel || null, payload.observacoes || null, payload.id);
      } else {
        db.prepare(
          `INSERT INTO tarefas(cliente_id,veiculo_id,nome,descricao,prioridade,status,data_prevista,responsavel,observacoes)
           VALUES(?,?,?,?,?,?,?,?,?)`,
        ).run(payload.cliente_id, payload.veiculo_id || null, payload.nome, payload.descricao || null, payload.prioridade || "Média", payload.status || "A fazer", payload.data_prevista || null, payload.responsavel || null, payload.observacoes || null);
      }
      return initialize();
    case "task.status":
      db.prepare("UPDATE tarefas SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").run(payload.status, payload.id);
      return initialize();
    case "task.delete":
      db.prepare("DELETE FROM tarefas WHERE id=?").run(payload.id);
      return initialize();
    case "service.add":
      db.prepare(
        "INSERT INTO atendimentos(cliente_id,veiculo_id,descricao,observacoes) VALUES(?,?,?,?)",
      ).run(payload.cliente_id, payload.veiculo_id || null, payload.descricao, payload.observacoes || null);
      return initialize();
    case "settings.save":
      db.transaction(() => {
        const statement = db.prepare(
          "INSERT INTO configuracoes(chave,valor) VALUES(?,?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor",
        );
        for (const [key, value] of Object.entries(payload)) {
          if (!String(key).trim()) continue;
          statement.run(String(key).trim(), String(value ?? "").trim());
        }
      })();
      return initialize();
    default: throw Error("Operação não reconhecida.");
  }
}

export async function vehicleExists(id) {
  return Boolean(db.prepare("SELECT id FROM veiculos WHERE id=?").get(Number(id)));
}

export async function updateVehiclePhoto(id, photo) {
  const buffer = photo?.buffer;
  const mimeType = String(photo?.mimeType || "image/jpeg").trim().toLowerCase();
  if (!buffer?.length) throw new Error("Imagem inválida.");
  if (buffer.length > 12 * 1024 * 1024) throw new Error("A imagem deve ter até 12 MB.");
  const result = db.prepare(
    `UPDATE veiculos SET imagem_dados=?,imagem_mime=?,imagem_path=NULL,imagem_origem='personalizada',updated_at=CURRENT_TIMESTAMP WHERE id=?`,
  ).run(buffer, mimeType, Number(id));
  if (!result.changes) throw new Error("Veículo não encontrado.");
  return result.changes;
}

export async function migrateVehiclePhotosFromDisk(root = "") {
  const rows = db.prepare(
    "SELECT id, imagem_path FROM veiculos WHERE imagem_dados IS NULL AND imagem_path IS NOT NULL",
  ).all();
  let migrated = 0;
  for (const row of rows) {
    const stored = String(row.imagem_path || "").trim();
    if (!stored) continue;
    const candidates = path.isAbsolute(stored)
      ? [stored]
      : [stored, path.resolve(stored), root ? path.join(root, stored) : ""].filter(Boolean);
    const file = candidates.find((candidate) => {
      try { return fs.statSync(candidate).isFile(); } catch { return false; }
    });
    if (!file) continue;
    try {
      const buffer = fs.readFileSync(file);
      if (!buffer.length) continue;
      const mimeType = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" }[
        path.extname(file).toLowerCase()
      ] || "image/jpeg";
      await updateVehiclePhoto(row.id, { buffer, mimeType });
      migrated += 1;
    } catch (error) {
      console.warn(`Não foi possível migrar a foto do veículo ${row.id}: ${error.message}`);
    }
  }
  if (migrated > 0) console.log(`${migrated} foto(s) de veículo armazenada(s) no SQLite.`);
  return migrated;
}
