import fs from "node:fs";
import path from "node:path";
import { pool } from "../config/database.js";

const q = (sql, values = []) => pool.query(sql, values);
export async function initialize() {
  const [
    clients,
    vehicles,
    appointments,
    tasks,
    settings,
    revenue,
    activityCounts,
    counts,
    upcoming,
    orders,
    paymentNotes,
  ] = await Promise.all([
    q(
      `SELECT c.*, c.data_cadastro::text AS data_cadastro, (SELECT v.modelo||' '||COALESCE(v.ano_modelo::text,v.ano_fabricacao::text,'') FROM veiculos v WHERE v.cliente_id=c.id ORDER BY v.principal DESC,v.id LIMIT 1) veiculo, (SELECT v.placa FROM veiculos v WHERE v.cliente_id=c.id ORDER BY v.principal DESC,v.id LIMIT 1) placa FROM clientes c WHERE c.ativo=TRUE ORDER BY c.nome`,
    ),
    q(
      "SELECT v.*,c.nome proprietario FROM veiculos v JOIN clientes c ON c.id=v.cliente_id WHERE c.ativo=TRUE ORDER BY v.id DESC",
    ),
    q(
      "SELECT a.*,a.data::text data,c.nome cliente,v.modelo veiculo,v.placa FROM agendamentos a JOIN clientes c ON c.id=a.cliente_id LEFT JOIN veiculos v ON v.id=a.veiculo_id ORDER BY a.data,a.horario",
    ),
    q(
      "SELECT t.*,t.data_prevista::text AS data_prevista,c.nome cliente,v.modelo veiculo FROM tarefas t JOIN clientes c ON c.id=t.cliente_id LEFT JOIN veiculos v ON v.id=t.veiculo_id ORDER BY t.id DESC",
    ),
    q("SELECT chave,valor FROM configuracoes"),
    q(`SELECT d.day::date::text AS data, COALESCE(SUM(n.valor_total), 0)::float8 AS total
       FROM generate_series(CURRENT_DATE - INTERVAL '364 days', CURRENT_DATE, INTERVAL '1 day') AS d(day)
       LEFT JOIN notas_servico n ON n.data_servico = d.day::date AND n.status = 'Emitida'
       GROUP BY d.day ORDER BY d.day`),
    q(
      "SELECT (SELECT count(*) FROM ordens_servico WHERE status <> 'Concluído') active_orders, (SELECT count(*) FROM agendamentos WHERE data = CURRENT_DATE AND status NOT IN ('Cancelado','Concluído')) appointments_today",
    ),
    q(
      "SELECT (SELECT count(*) FROM clientes WHERE ativo) clients,(SELECT count(*) FROM veiculos v JOIN clientes c ON c.id=v.cliente_id WHERE c.ativo) vehicles,(SELECT count(*) FROM agendamentos WHERE data BETWEEN CURRENT_DATE AND CURRENT_DATE+7 AND status NOT IN ('Cancelado','Concluído')) appointments,(SELECT count(*) FROM tarefas WHERE status <> 'Concluído') open_tasks",
    ),
    q(
      "SELECT a.*,a.data::text data,c.nome cliente,v.marca||' '||v.modelo veiculo,v.placa FROM agendamentos a JOIN clientes c ON c.id=a.cliente_id LEFT JOIN veiculos v ON v.id=a.veiculo_id WHERE a.data>=CURRENT_DATE AND a.status NOT IN ('Cancelado','Concluído') ORDER BY a.data,a.horario LIMIT 6",
    ),
    q(
      "SELECT o.*,c.nome cliente,v.marca||' '||v.modelo veiculo,(SELECT count(*) FROM tarefas t WHERE t.veiculo_id=o.veiculo_id AND t.status='Concluído') feitos,(SELECT count(*) FROM tarefas t WHERE t.veiculo_id=o.veiculo_id) total FROM ordens_servico o JOIN clientes c ON c.id=o.cliente_id LEFT JOIN veiculos v ON v.id=o.veiculo_id WHERE o.status <> 'Concluído' ORDER BY o.id DESC LIMIT 4",
    ),
    q(
      "SELECT id_nota, numero_nota, cliente_nome_snapshot AS cliente, valor_total, status_pagamento, data_servico::text AS data_servico FROM notas_servico WHERE status NOT IN ('Cancelada', 'Arquivada') ORDER BY data_servico DESC, id_nota DESC LIMIT 5",
    ),
  ]);
  const clientRows = await Promise.all(
    clients.rows.map(async (c) => {
      const [vs, as, ts, ss, ns] = await Promise.all([
        q(
          "SELECT * FROM veiculos WHERE cliente_id=$1 ORDER BY principal DESC,id",
          [c.id],
        ),
        q(
          "SELECT a.*, a.data::text AS data FROM agendamentos a WHERE a.cliente_id=$1 ORDER BY a.data DESC, a.horario DESC",
          [c.id],
        ),
        q(
          "SELECT t.*, t.data_prevista::text AS data_prevista FROM tarefas t WHERE t.cliente_id=$1 ORDER BY t.id DESC",
          [c.id],
        ),
        q(
          "SELECT a.*, a.data::text AS data FROM atendimentos a WHERE a.cliente_id=$1 ORDER BY a.data DESC, a.id DESC",
          [c.id],
        ),
        q(
          `SELECT n.id_nota, n.numero_nota, n.id_cliente, n.id_veiculo, n.data_servico::text AS data_servico,
                n.valor_total, n.status, n.status_pagamento, n.descricao_servico,
                COALESCE(n.veiculo_marca_snapshot, v.marca, '') AS veiculo_marca,
                COALESCE(n.veiculo_modelo_snapshot, v.modelo, '') AS veiculo_modelo,
                COALESCE(n.veiculo_placa_snapshot, v.placa, '') AS veiculo_placa
         FROM notas_servico n
         LEFT JOIN veiculos v ON v.id = n.id_veiculo
         WHERE (n.id_cliente = $1 OR v.cliente_id = $1) AND n.status <> 'Arquivada'
         ORDER BY n.data_servico DESC, n.id_nota DESC`,
          [c.id],
        ),
      ]);
      const notes = ns.rows.map((row) => ({
        ...row,
        id_nota: Number(row.id_nota),
        id_cliente: row.id_cliente ? Number(row.id_cliente) : null,
        id_veiculo: row.id_veiculo ? Number(row.id_veiculo) : null,
        valor_total: Number(row.valor_total) || 0,
      }));
      return {
        ...c,
        veiculos: vs.rows,
        agendamentos: as.rows,
        tarefas: ts.rows,
        atendimentos: ss.rows,
        notes,
      };
    }),
  );
  return {
    clients: clientRows,
    vehicles: vehicles.rows,
    appointments: appointments.rows,
    tasks: tasks.rows,
    settings: Object.fromEntries(settings.rows.map((x) => [x.chave, x.valor])),
    dashboard: {
      clients: +counts.rows[0].clients,
      vehicles: +counts.rows[0].vehicles,
      appointments: +counts.rows[0].appointments,
      openTasks: +counts.rows[0].open_tasks,
      activeOrders: +activityCounts.rows[0].active_orders,
      appointmentsToday: +activityCounts.rows[0].appointments_today,
      upcoming: upcoming.rows,
      orders: orders.rows,
      paymentNotes: paymentNotes.rows.map((r) => ({
        ...r,
        id_nota: Number(r.id_nota),
        valor_total: Number(r.valor_total) || 0,
      })),
      revenue: revenue.rows.map((r) => ({
        data: r.data,
        total: Number(r.total) || 0,
      })),
    },
  };
}

export async function completedServices(monthValue) {
  const month = /^\d{4}-\d{2}$/.test(String(monthValue || ""))
    ? `${monthValue}-01`
    : new Date().toISOString().slice(0, 7) + "-01";
  const result = await q(
    `
    WITH selected AS (SELECT $1::date AS month_start),
    weeks AS (
      SELECT gs.week_number,
        (s.month_start + ((gs.week_number - 1) * 7))::date AS starts_on,
        CASE WHEN gs.week_number = 4
          THEN (s.month_start + INTERVAL '1 month - 1 day')::date
          ELSE (s.month_start + (gs.week_number * 7 - 1))::date
        END AS ends_on
      FROM selected s CROSS JOIN generate_series(1, 4) AS gs(week_number)
      WHERE s.month_start + ((gs.week_number - 1) * 7) < s.month_start + INTERVAL '1 month'
    ),
    monthly AS (
      SELECT COUNT(*) FILTER (WHERE n.data_servico >= s.month_start
        AND n.data_servico < s.month_start + INTERVAL '1 month') AS current_total,
        COUNT(*) FILTER (WHERE n.data_servico >= s.month_start - INTERVAL '1 month'
        AND n.data_servico < s.month_start) AS previous_total
      FROM selected s LEFT JOIN notas_servico n ON n.status = 'Emitida'
        AND n.data_servico >= s.month_start - INTERVAL '1 month'
        AND n.data_servico < s.month_start + INTERVAL '1 month'
    )
    SELECT m.current_total::int AS current_total, m.previous_total::int AS previous_total,
      COALESCE((SELECT json_agg(json_build_object(
        'week', w.week_number, 'total', COALESCE(x.total, 0)
      ) ORDER BY w.week_number) FROM weeks w LEFT JOIN LATERAL (
        SELECT COUNT(*)::int AS total FROM notas_servico n
        WHERE n.status = 'Emitida'
          AND n.data_servico >= w.starts_on
          AND n.data_servico < w.ends_on + 1
      ) x ON TRUE), '[]'::json) AS weeks
    FROM monthly m`,
    [month],
  );
  return { month, ...result.rows[0], weeks: result.rows[0].weeks || [] };
}

export async function saveClient(d) {
  const cx = await pool.connect();
  try {
    await cx.query("BEGIN");
    const vals = [
      d.nome.trim(),
      d.whatsapp || null,
      d.email || null,
      d.endereco || null,
      d.observacoes || null,
    ];
    let id;
    if (d.id) {
      id = d.id;
      await cx.query(
        "UPDATE clientes SET nome=$1,whatsapp=$2,email=$3,endereco=$4,observacoes=$5,updated_at=CURRENT_TIMESTAMP WHERE id=$6",
        [...vals, id],
      );
    } else {
      const r = await cx.query(
        "INSERT INTO clientes(nome,whatsapp,email,endereco,observacoes,data_cadastro) VALUES($1,$2,$3,$4,$5,COALESCE($6::date,CURRENT_DATE)) RETURNING id",
        [...vals, d.data_cadastro || null],
      );
      id = r.rows[0].id;
    }
    for (const v of d.veiculos || []) {
      if (!v.marca && !v.modelo) continue;
      const toYear = (value) => {
        const n = Number(value);
        return Number.isInteger(n) && n > 0 ? n : null;
      };
      const values = [
        v.marca,
        v.modelo,
        toYear(v.ano_fabricacao),
        toYear(v.ano ?? v.ano_modelo),
        v.placa?.toUpperCase(),
        v.cor || null,
        +v.quilometragem || 0,
        v.combustivel || null,
      ];
      if (v.id)
        await cx.query(
          "UPDATE veiculos SET marca=$1,modelo=$2,ano_fabricacao=$3,ano_modelo=$4,placa=$5,cor=$6,quilometragem=$7,combustivel=$8,updated_at=CURRENT_TIMESTAMP WHERE id=$9 AND cliente_id=$10",
          [...values, v.id, id],
        );
      else
        await cx.query(
          "INSERT INTO veiculos(cliente_id,marca,modelo,ano_fabricacao,ano_modelo,placa,cor,quilometragem,combustivel,principal) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
          [id, ...values, !!v.principal],
        );
    }
    await cx.query("COMMIT");
    return id;
  } catch (e) {
    await cx.query("ROLLBACK");
    throw e;
  } finally {
    cx.release();
  }
}

async function deleteClient(id) {
  const cx = await pool.connect();
  try {
    await cx.query("BEGIN");
    const client = await cx.query(
      "SELECT id FROM clientes WHERE id = $1 FOR UPDATE",
      [Number(id)],
    );
    if (!client.rowCount) throw new Error("Cliente não encontrado.");
    const vehicles = await cx.query(
      "SELECT id FROM veiculos WHERE cliente_id = $1",
      [Number(id)],
    );
    const vehicleIds = vehicles.rows.map((row) => row.id);
    const notes = await cx.query(
      "SELECT id_nota FROM notas_servico WHERE id_cliente = $1 OR id_veiculo = ANY($2::bigint[])",
      [Number(id), vehicleIds],
    );
    const noteIds = notes.rows.map((row) => row.id_nota);
    await cx.query(
      "DELETE FROM historico_alteracoes WHERE (entidade = 'clientes' AND entidade_id = $1) OR (entidade = 'veiculos' AND entidade_id = ANY($2::bigint[])) OR (entidade = 'notas_servico' AND entidade_id = ANY($3::bigint[]))",
      [Number(id), vehicleIds, noteIds],
    );
    await cx.query(
      "DELETE FROM notas_servico WHERE id_cliente = $1 OR id_veiculo = ANY($2::bigint[])",
      [Number(id), vehicleIds],
    );
    await cx.query("DELETE FROM agendamentos WHERE cliente_id = $1", [
      Number(id),
    ]);
    await cx.query("DELETE FROM tarefas WHERE cliente_id = $1", [Number(id)]);
    await cx.query("DELETE FROM atendimentos WHERE cliente_id = $1", [
      Number(id),
    ]);
    await cx.query("DELETE FROM ordens_servico WHERE cliente_id = $1", [
      Number(id),
    ]);
    if (vehicleIds.length)
      await cx.query("DELETE FROM veiculos WHERE id = ANY($1::bigint[])", [
        vehicleIds,
      ]);
    await cx.query("DELETE FROM clientes WHERE id = $1", [Number(id)]);
    await cx.query("COMMIT");
  } catch (error) {
    await cx.query("ROLLBACK");
    throw error;
  } finally {
    cx.release();
  }
}

export async function execute(action, p = {}) {
  switch (action) {
    case "init":
      return initialize();
    case "dashboard.services":
      return completedServices(p.month);
    case "client.save":
      return { id: await saveClient(p), ...(await initialize()) };
    case "client.delete":
      await deleteClient(p.id);
      return { clients: (await initialize()).clients };
    case "appointment.save": {
      const conflict = await q(
        `SELECT id FROM agendamentos WHERE data=$1 AND status!='Cancelado' AND id<>$2 AND horario < ($3::time + duracao * interval '1 minute') AND (horario + duracao * interval '1 minute') > $3::time`,
        [p.data, p.id || 0, p.horario],
      );
      if (conflict.rowCount)
        throw Error("Já existe um compromisso nesse horário.");
      const v = [
        p.cliente_id,
        p.veiculo_id || null,
        p.servico_solicitado,
        p.data,
        p.horario,
        +p.duracao || 60,
        p.observacoes || null,
        p.status || "Agendado",
      ];
      if (p.id)
        await q(
          "UPDATE agendamentos SET cliente_id=$1,veiculo_id=$2,servico_solicitado=$3,data=$4,horario=$5,duracao=$6,observacoes=$7,status=$8,updated_at=CURRENT_TIMESTAMP WHERE id=$9",
          [...v, p.id],
        );
      else
        await q(
          "INSERT INTO agendamentos(cliente_id,veiculo_id,servico_solicitado,data,horario,duracao,observacoes,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
          v,
        );
      return initialize();
    }
    case "appointment.status":
      await q(
        "UPDATE agendamentos SET status=$1,updated_at=CURRENT_TIMESTAMP WHERE id=$2",
        [p.status, p.id],
      );
      return initialize();
    case "appointment.delete":
      await q("DELETE FROM agendamentos WHERE id=$1", [Number(p.id)]);
      return initialize();
    case "task.save":
      if (p.id)
        await q(
          "UPDATE tarefas SET nome=$1,descricao=$2,prioridade=$3,status=$4,data_prevista=$5,responsavel=$6,updated_at=CURRENT_TIMESTAMP WHERE id=$7",
          [
            p.nome,
            p.descricao || null,
            p.prioridade || "Média",
            p.status || "A fazer",
            p.data_prevista || null,
            p.responsavel || null,
            p.id,
          ],
        );
      else
        await q(
          "INSERT INTO tarefas(cliente_id,veiculo_id,nome,descricao,prioridade,status,data_prevista,responsavel) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
          [
            p.cliente_id,
            p.veiculo_id || null,
            p.nome,
            p.descricao || null,
            p.prioridade || "Média",
            p.status || "A fazer",
            p.data_prevista || null,
            p.responsavel || null,
          ],
        );
      return initialize();
    case "task.status":
      await q(
        "UPDATE tarefas SET status=$1,updated_at=CURRENT_TIMESTAMP WHERE id=$2",
        [p.status, p.id],
      );
      return initialize();
    case "task.delete":
      await q("DELETE FROM tarefas WHERE id=$1", [p.id]);
      return initialize();
    case "service.add":
      await q(
        "INSERT INTO atendimentos(cliente_id,veiculo_id,descricao,observacoes) VALUES($1,$2,$3,$4)",
        [
          p.cliente_id,
          p.veiculo_id || null,
          p.descricao,
          p.observacoes || null,
        ],
      );
      return initialize();
    case "settings.save": {
      const cx = await pool.connect();
      try {
        await cx.query("BEGIN");
        for (const [k, v] of Object.entries(p))
          await cx.query(
            "INSERT INTO configuracoes(chave,valor) VALUES($1,$2) ON CONFLICT(chave) DO UPDATE SET valor=EXCLUDED.valor",
            [k, String(v)],
          );
        await cx.query("COMMIT");
      } catch (e) {
        await cx.query("ROLLBACK");
        throw e;
      } finally {
        cx.release();
      }
      return p;
    }
    default:
      throw Error("Operação não reconhecida.");
  }
}
export async function vehicleExists(id) {
  return (await q("SELECT id FROM veiculos WHERE id=$1", [id])).rowCount > 0;
}

export async function updateVehiclePhoto(id, photo) {
  const buffer = photo?.buffer;
  const mimeType = String(photo?.mimeType || "image/jpeg")
    .trim()
    .toLowerCase();
  if (!buffer?.length) throw new Error("Imagem inválida.");
  if (buffer.length > 12 * 1024 * 1024)
    throw new Error("A imagem deve ter até 12 MB.");
  const result = await q(
    "UPDATE veiculos SET imagem_dados=$1,imagem_mime=$2,imagem_path=NULL,imagem_origem='personalizada',updated_at=CURRENT_TIMESTAMP WHERE id=$3",
    [buffer, mimeType, id],
  );
  if (!result.rowCount) throw new Error("Veículo não encontrado.");
  return result.rowCount;
}

const PHOTO_MIME_BY_EXT = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

export async function migrateVehiclePhotosFromDisk(root = "") {
  const result = await q(
    "SELECT id, imagem_path FROM veiculos WHERE imagem_dados IS NULL AND imagem_path IS NOT NULL",
  );
  let migrated = 0;
  for (const row of result.rows) {
    const stored = String(row.imagem_path || "").trim();
    if (!stored) continue;
    const candidates = path.isAbsolute(stored)
      ? [stored]
      : [
          stored,
          path.resolve(stored),
          root ? path.join(root, stored) : "",
        ].filter(Boolean);
    const file = candidates.find((candidate) => {
      try {
        return fs.statSync(candidate).isFile();
      } catch {
        return false;
      }
    });
    if (!file) continue;
    try {
      const buffer = fs.readFileSync(file);
      if (!buffer.length) continue;
      const mimeType =
        PHOTO_MIME_BY_EXT[path.extname(file).toLowerCase()] || "image/jpeg";
      await updateVehiclePhoto(row.id, { buffer, mimeType });
      migrated += 1;
    } catch (error) {
      console.warn(
        `Não foi possível migrar a foto do veículo ${row.id} para o banco:`,
        error.message,
      );
    }
  }
  if (migrated > 0)
    console.log(`${migrated} foto(s) de veículo migrada(s) para o PostgreSQL.`);
  return migrated;
}
