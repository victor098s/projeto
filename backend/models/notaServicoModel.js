import { pool } from "../config/database.js";

const q = (sql, values = []) => pool.query(sql, values);

function normalizeDigits(text = "") {
  return String(text).replace(/\D/g, "");
}

function normalizeSearch(text = "") {
  return String(text)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function normalizePlateKey(plate = "") {
  return String(plate).toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function formatNotaRow(row) {
  if (!row) return null;
  return {
    ...row,
    id_nota: Number(row.id_nota),
    id_cliente: row.id_cliente ? Number(row.id_cliente) : null,
    id_veiculo: row.id_veiculo ? Number(row.id_veiculo) : null,
    valor_pecas: Number(row.valor_pecas || 0),
    valor_mao_obra: Number(row.valor_mao_obra || 0),
    valor_total: Number(row.valor_total || 0),
    data_servico:
      row.data_servico instanceof Date
        ? row.data_servico.toISOString().slice(0, 10)
        : String(row.data_servico || "").slice(0, 10),
    data_emissao:
      row.data_emissao instanceof Date
        ? row.data_emissao.toISOString()
        : row.data_emissao,
    cliente_nome: row.cliente_nome_snapshot,
    cliente_telefone:
      row.cliente_telefone_snapshot || row.cliente_telefone || "",
    veiculo_marca: row.veiculo_marca_snapshot,
    veiculo_modelo: row.veiculo_modelo_snapshot,
    veiculo_placa: row.veiculo_placa_snapshot,
    veiculo_cor: row.veiculo_cor_snapshot,
    veiculo_ano_fabricacao: row.veiculo_ano_fabricacao_snapshot,
    veiculo_ano_modelo: row.veiculo_ano_modelo_snapshot,
    veiculo_quilometragem: row.veiculo_quilometragem_snapshot,
  };
}

export const notaServicoModel = {
  async list(filters = {}) {
    const conditions = [];
    const values = [];

    if (filters.query) {
      values.push(`%${String(filters.query).trim()}%`);
      const idx = values.length;
      conditions.push(`(
        n.numero_nota ILIKE $${idx}
        OR n.cliente_nome_snapshot ILIKE $${idx}
        OR COALESCE(n.veiculo_marca_snapshot, '') ILIKE $${idx}
        OR COALESCE(n.veiculo_modelo_snapshot, '') ILIKE $${idx}
        OR COALESCE(n.veiculo_placa_snapshot, '') ILIKE $${idx}
        OR COALESCE(n.responsavel, '') ILIKE $${idx}
        OR n.descricao_servico ILIKE $${idx}
      )`);
    }

    if (filters.id_cliente) {
      values.push(Number(filters.id_cliente));
      conditions.push(
        `(n.id_cliente = $${values.length}
          OR n.id_veiculo IN (
            SELECT id FROM veiculos WHERE cliente_id = $${values.length}
          ))`,
      );
    }

    if (filters.veiculo) {
      values.push(`%${String(filters.veiculo).trim()}%`);
      const idx = values.length;
      conditions.push(
        `(COALESCE(n.veiculo_marca_snapshot, '') || ' ' || COALESCE(n.veiculo_modelo_snapshot, '')) ILIKE $${idx}`,
      );
    }

    if (filters.placa) {
      values.push(`%${String(filters.placa).trim()}%`);
      conditions.push(`COALESCE(n.veiculo_placa_snapshot, '') ILIKE $${values.length}`);
    }

    if (filters.data_inicio) {
      values.push(filters.data_inicio);
      conditions.push(`n.data_servico >= $${values.length}::date`);
    }

    if (filters.data_fim) {
      values.push(filters.data_fim);
      conditions.push(`n.data_servico <= $${values.length}::date`);
    }

    if (filters.status && filters.status !== "Todos") {
      values.push(filters.status);
      conditions.push(`n.status = $${values.length}`);
    } else if (!filters.incluir_arquivadas) {
      conditions.push(`n.status <> 'Arquivada'`);
    }

    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const limit = Math.min(Math.max(Number(filters.limit) || 100, 1), 500);
    const offset = Math.max(Number(filters.offset) || 0, 0);

    values.push(limit, offset);
    const [rowsRes, countRes] = await Promise.all([
      q(
        `SELECT n.*, c.ativo AS cliente_ativo_atual,
                c.whatsapp AS cliente_telefone
         FROM notas_servico n
         LEFT JOIN clientes c ON c.id = n.id_cliente
         ${where}
         ORDER BY n.data_servico DESC, n.id_nota DESC
         LIMIT $${values.length - 1} OFFSET $${values.length}`,
        values,
      ),
      q(
        `SELECT count(*)::int AS total
         FROM notas_servico n
         ${where}`,
        values.slice(0, values.length - 2),
      ),
    ]);

    return {
      items: rowsRes.rows.map(formatNotaRow),
      total: countRes.rows[0]?.total || 0,
    };
  },

  async getById(idNota) {
    const res = await q(
      `SELECT n.*, c.ativo AS cliente_ativo_atual,
              c.whatsapp AS cliente_telefone
       FROM notas_servico n
       LEFT JOIN clientes c ON c.id = n.id_cliente
       WHERE n.id_nota = $1`,
      [Number(idNota)],
    );
    return formatNotaRow(res.rows[0]);
  },

  async getByIds(ids = []) {
    const cleanIds = ids.map(Number).filter((n) => Number.isInteger(n) && n > 0);
    if (!cleanIds.length) return [];
    const placeholders = cleanIds.map(() => "?").join(",");
    const res = await q(
      `SELECT n.*, c.whatsapp AS cliente_telefone
       FROM notas_servico n
       LEFT JOIN clientes c ON c.id = n.id_cliente
       WHERE n.id_nota IN (${placeholders})`,
      cleanIds,
    );
    const map = new Map(res.rows.map((r) => [Number(r.id_nota), formatNotaRow(r)]));
    return cleanIds.map((id) => map.get(id)).filter(Boolean);
  },

  async getOficinaSettings() {
    const res = await q(`SELECT chave, valor FROM configuracoes`);
    return Object.fromEntries(res.rows.map((r) => [r.chave, r.valor]));
  },

  async create(data) {
    const cx = await pool.connect();
    try {
      await cx.query("BEGIN");

      let snapshot = { ...data };
      if (data.id_cliente) {
        const cRes = await cx.query(
          `SELECT id, nome, whatsapp FROM clientes WHERE id = $1 AND ativo = TRUE`,
          [data.id_cliente],
        );
        if (!cRes.rowCount) {
          throw new Error("O cliente selecionado não existe ou está inativo.");
        }
        const c = cRes.rows[0];
        snapshot.cliente_nome_snapshot = snapshot.cliente_nome_snapshot || c.nome;
      }

      if (data.id_veiculo) {
        const vRes = await cx.query(
          `SELECT id, cliente_id, marca, modelo, placa, cor, ano_fabricacao, ano_modelo, quilometragem
           FROM veiculos WHERE id = $1`,
          [data.id_veiculo],
        );
        if (!vRes.rowCount) {
          throw new Error("O veículo selecionado não foi encontrado.");
        }
        const v = vRes.rows[0];
        if (data.id_cliente && Number(v.cliente_id) !== Number(data.id_cliente)) {
          throw new Error("O veículo selecionado não pertence ao cliente informado.");
        }
        snapshot.veiculo_marca_snapshot = snapshot.veiculo_marca_snapshot || v.marca;
        snapshot.veiculo_modelo_snapshot = snapshot.veiculo_modelo_snapshot || v.modelo;
        snapshot.veiculo_placa_snapshot = snapshot.veiculo_placa_snapshot || v.placa;
        snapshot.veiculo_cor_snapshot = snapshot.veiculo_cor_snapshot || v.cor || null;
        snapshot.veiculo_ano_fabricacao_snapshot =
          snapshot.veiculo_ano_fabricacao_snapshot ?? v.ano_fabricacao ?? null;
        snapshot.veiculo_ano_modelo_snapshot =
          snapshot.veiculo_ano_modelo_snapshot ?? v.ano_modelo ?? null;
        snapshot.veiculo_quilometragem_snapshot =
          snapshot.veiculo_quilometragem_snapshot ?? v.quilometragem ?? null;
      }

      const seqRes = await cx.query(
        `SELECT next_value FROM app_sequences WHERE name = ?`,
        ["notas_servico"],
      );
      const seq = Number(seqRes.rows[0].next_value);
      await cx.query(
        `UPDATE app_sequences SET next_value = next_value + 1 WHERE name = ?`,
        ["notas_servico"],
      );
      const year = new Date().getFullYear();
      const numeroNota = `NS-${year}-${String(seq).padStart(4, "0")}`;

      const insertRes = await cx.query(
        `INSERT INTO notas_servico (
          numero_nota, id_cliente, id_veiculo,
          cliente_nome_snapshot,
          veiculo_marca_snapshot, veiculo_modelo_snapshot, veiculo_placa_snapshot,
          veiculo_cor_snapshot, veiculo_ano_fabricacao_snapshot, veiculo_ano_modelo_snapshot,
          veiculo_quilometragem_snapshot,
          data_servico, descricao_servico, pecas_utilizadas,
          valor_pecas, valor_mao_obra, valor_total,
          observacoes, responsavel, status, status_pagamento,
          cliente_telefone_snapshot
        ) VALUES (
          $1, $2, $3,
          $4,
          $5, $6, $7,
          $8, $9, $10,
          $11,
          $12::date, $13, $14,
          $15, $16, $17,
          $18, $19, $20, $21, $22
        ) RETURNING *`,
        [
          numeroNota,
          snapshot.id_cliente,
          snapshot.id_veiculo,
          snapshot.cliente_nome_snapshot,
          snapshot.veiculo_marca_snapshot,
          snapshot.veiculo_modelo_snapshot,
          snapshot.veiculo_placa_snapshot,
          snapshot.veiculo_cor_snapshot,
          snapshot.veiculo_ano_fabricacao_snapshot,
          snapshot.veiculo_ano_modelo_snapshot,
          snapshot.veiculo_quilometragem_snapshot,
          snapshot.data_servico,
          snapshot.descricao_servico,
          snapshot.pecas_utilizadas,
          snapshot.valor_pecas,
          snapshot.valor_mao_obra,
          snapshot.valor_total,
          snapshot.observacoes,
          snapshot.responsavel,
          snapshot.status,
          snapshot.status_pagamento || "A pagar",
          snapshot.cliente_telefone_snapshot,
        ],
      );

      const created = insertRes.rows[0];
      await cx.query(
        `INSERT INTO historico_alteracoes (entidade, entidade_id, acao, descricao)
         VALUES ('notas_servico', $1, 'criacao', $2)`,
        [
          created.id_nota,
          `Nota ${created.numero_nota} emitida para ${created.cliente_nome_snapshot} (${created.status}).`,
        ],
      );

      await cx.query("COMMIT");
      return formatNotaRow(created);
    } catch (error) {
      await cx.query("ROLLBACK");
      throw error;
    } finally {
      cx.release();
    }
  },

  async update(idNota, data) {
    const cx = await pool.connect();
    try {
      await cx.query("BEGIN");

      const existingRes = await cx.query(
        `SELECT * FROM notas_servico WHERE id_nota = $1 FOR UPDATE`,
        [Number(idNota)],
      );
      if (!existingRes.rowCount) {
        throw new Error("Nota de serviço não encontrada.");
      }
      const existing = existingRes.rows[0];
      if (existing.status === "Cancelada" || existing.status === "Arquivada") {
        throw new Error(
          `Notas com status "${existing.status}" não podem ser editadas para preservar o histórico.`,
        );
      }

      if (data.id_cliente) {
        const cRes = await cx.query(
          `SELECT id FROM clientes WHERE id = $1`,
          [data.id_cliente],
        );
        if (!cRes.rowCount) {
          throw new Error("Cliente informado não encontrado.");
        }
      }
      if (data.id_veiculo) {
        const vRes = await cx.query(
          `SELECT id, cliente_id FROM veiculos WHERE id = $1`,
          [data.id_veiculo],
        );
        if (!vRes.rowCount) {
          throw new Error("Veículo informado não encontrado.");
        }
        if (
          data.id_cliente &&
          Number(vRes.rows[0].cliente_id) !== Number(data.id_cliente)
        ) {
          throw new Error("O veículo selecionado não pertence ao cliente informado.");
        }
      }

      const updRes = await cx.query(
        `UPDATE notas_servico SET
          id_cliente = $1,
          id_veiculo = $2,
          cliente_nome_snapshot = $3,
          veiculo_marca_snapshot = $4,
          veiculo_modelo_snapshot = $5,
          veiculo_placa_snapshot = $6,
          veiculo_cor_snapshot = $7,
          veiculo_ano_fabricacao_snapshot = $8,
          veiculo_ano_modelo_snapshot = $9,
          veiculo_quilometragem_snapshot = $10,
          data_servico = $11::date,
          descricao_servico = $12,
          pecas_utilizadas = $13,
          valor_pecas = $14,
          valor_mao_obra = $15,
          valor_total = $16,
          observacoes = $17,
          responsavel = $18,
          status = $19,
          status_pagamento = $20,
          cliente_telefone_snapshot = $21,
          updated_at = CURRENT_TIMESTAMP
        WHERE id_nota = $22
        RETURNING *`,
        [
          data.id_cliente,
          data.id_veiculo,
          data.cliente_nome_snapshot,
          data.veiculo_marca_snapshot,
          data.veiculo_modelo_snapshot,
          data.veiculo_placa_snapshot,
          data.veiculo_cor_snapshot,
          data.veiculo_ano_fabricacao_snapshot,
          data.veiculo_ano_modelo_snapshot,
          data.veiculo_quilometragem_snapshot,
          data.data_servico,
          data.descricao_servico,
          data.pecas_utilizadas,
          data.valor_pecas,
          data.valor_mao_obra,
          data.valor_total,
          data.observacoes,
          data.responsavel,
          data.status,
          data.status_pagamento || "A pagar",
          data.cliente_telefone_snapshot,
          Number(idNota),
        ],
      );

      await cx.query(
        `INSERT INTO historico_alteracoes (entidade, entidade_id, acao, descricao)
         VALUES ('notas_servico', $1, 'edicao', $2)`,
        [
          Number(idNota),
          `Nota ${existing.numero_nota} atualizada (total anterior R$ ${Number(existing.valor_total).toFixed(2)} -> R$ ${data.valor_total.toFixed(2)}).`,
        ],
      );

      await cx.query("COMMIT");
      return formatNotaRow(updRes.rows[0]);
    } catch (error) {
      await cx.query("ROLLBACK");
      throw error;
    } finally {
      cx.release();
    }
  },

  async changeStatus(idNota, status, motivo = null) {
    if (!["Cancelada", "Arquivada", "Emitida"].includes(status)) {
      throw new Error("Status de transição inválido.");
    }
    const cx = await pool.connect();
    try {
      await cx.query("BEGIN");
      const existingRes = await cx.query(
        `SELECT id_nota, numero_nota, status FROM notas_servico WHERE id_nota = $1 FOR UPDATE`,
        [Number(idNota)],
      );
      if (!existingRes.rowCount) {
        throw new Error("Nota de serviço não encontrada.");
      }
      const prev = existingRes.rows[0];
      const updRes = await cx.query(
        `UPDATE notas_servico
         SET status = $1,
             motivo_cancelamento = COALESCE($2, motivo_cancelamento),
             updated_at = CURRENT_TIMESTAMP
         WHERE id_nota = $3
         RETURNING *`,
        [status, motivo || null, Number(idNota)],
      );
      await cx.query(
        `INSERT INTO historico_alteracoes (entidade, entidade_id, acao, descricao)
         VALUES ('notas_servico', $1, 'status', $2)`,
        [
          Number(idNota),
          `Nota ${prev.numero_nota}: status alterado de ${prev.status} para ${status}${motivo ? ` (${motivo})` : ""}.`,
        ],
      );
      await cx.query("COMMIT");
      return formatNotaRow(updRes.rows[0]);
    } catch (error) {
      await cx.query("ROLLBACK");
      throw error;
    } finally {
      cx.release();
    }
  },

  async changePaymentStatus(idNota, status) {
    if (!["Pago", "A pagar"].includes(status)) {
      throw new Error("Status de pagamento inválido.");
    }
    const cx = await pool.connect();
    try {
      await cx.query("BEGIN");
      const existingRes = await cx.query(
        `SELECT id_nota, numero_nota, status, status_pagamento FROM notas_servico WHERE id_nota = $1 FOR UPDATE`,
        [Number(idNota)],
      );
      if (!existingRes.rowCount) {
        throw new Error("Nota de serviço não encontrada.");
      }
      const prev = existingRes.rows[0];
      if (prev.status === "Cancelada" || prev.status === "Arquivada") {
        throw new Error("Não é possível alterar o pagamento de uma nota cancelada ou arquivada.");
      }
      const updRes = await cx.query(
        `UPDATE notas_servico
         SET status_pagamento = $1, updated_at = CURRENT_TIMESTAMP
         WHERE id_nota = $2
         RETURNING *`,
        [status, Number(idNota)],
      );
      await cx.query(
        `INSERT INTO historico_alteracoes (entidade, entidade_id, acao, descricao)
         VALUES ('notas_servico', $1, 'pagamento', $2)`,
        [
          Number(idNota),
          `Nota ${prev.numero_nota}: pagamento alterado de ${prev.status_pagamento || "A pagar"} para ${status}.`,
        ],
      );
      await cx.query("COMMIT");
      return formatNotaRow(updRes.rows[0]);
    } catch (error) {
      await cx.query("ROLLBACK");
      throw error;
    } finally {
      cx.release();
    }
  },

  async delete(idNota) {
    const cx = await pool.connect();
    try {
      await cx.query("BEGIN");
      const existingRes = await cx.query(
        `SELECT id_nota, numero_nota FROM notas_servico WHERE id_nota = $1 FOR UPDATE`,
        [Number(idNota)],
      );
      if (!existingRes.rowCount) {
        const err = new Error("Nota de serviço não encontrada.");
        err.statusCode = 404;
        throw err;
      }
      const prev = existingRes.rows[0];
      await cx.query(`DELETE FROM notas_servico WHERE id_nota = $1`, [Number(idNota)]);
      await cx.query(
        `INSERT INTO historico_alteracoes (entidade, entidade_id, acao, descricao)
         VALUES ('notas_servico', $1, 'exclusao', $2)`,
        [Number(idNota), `Nota ${prev.numero_nota} excluída permanentemente.`],
      );
      await cx.query("COMMIT");
      return { deleted: true, id_nota: Number(idNota) };
    } catch (error) {
      await cx.query("ROLLBACK");
      throw error;
    } finally {
      cx.release();
    }
  },

  async logPdfGeneration(idNota, formato) {
    await q(
      `INSERT INTO historico_alteracoes (entidade, entidade_id, acao, descricao)
       VALUES ('notas_servico', $1, 'pdf', $2)`,
      [Number(idNota), `PDF gerado no formato ${formato}.`],
    );
  },

  async findMatchingClientsAndVehicles(extracted = {}) {
    const [clientsRes, vehiclesRes] = await Promise.all([
      q(
        `SELECT id, nome, whatsapp, email
         FROM clientes
         WHERE ativo = TRUE
         ORDER BY nome`,
      ),
      q(
        `SELECT v.*, c.nome AS proprietario
         FROM veiculos v
         JOIN clientes c ON c.id = v.cliente_id
         WHERE c.ativo = TRUE
         ORDER BY v.principal DESC, v.id`,
      ),
    ]);

    const clients = clientsRes.rows;
    const vehicles = vehiclesRes.rows.map(
      ({ imagem_dados, imagem_mime, ...vehicle }) => vehicle,
    );

    const vehiclesByClient = new Map();
    for (const v of vehicles) {
      const cid = Number(v.cliente_id);
      if (!vehiclesByClient.has(cid)) vehiclesByClient.set(cid, []);
      vehiclesByClient.get(cid).push(v);
    }

    const nameTarget = normalizeSearch(extracted.cliente_nome || "");
    const plateTarget = normalizePlateKey(extracted.veiculo_placa || "");
    const modelTarget = normalizeSearch(extracted.veiculo_modelo || "");
    const brandTarget = normalizeSearch(extracted.veiculo_marca || "");

    // Score clients based on name and vehicle plate/model ownership
    const clientCandidates = [];
    for (const c of clients) {
      const cid = Number(c.id);
      const clientVehicles = vehiclesByClient.get(cid) || [];
      const cName = normalizeSearch(c.nome);

      let score = 0;
      const reasons = [];

      if (nameTarget) {
        if (cName === nameTarget) {
          score += 100;
          reasons.push("Nome idêntico");
        } else {
          const targetTokens = nameTarget.split(/\s+/).filter((t) => t.length >= 2);
          const nameTokens = cName.split(/\s+/);
          const exactTokenHits = targetTokens.filter((t) => nameTokens.includes(t));
          const partialHits = targetTokens.filter((t) =>
            nameTokens.some((nt) => nt.startsWith(t) || nt.includes(t)),
          );
          if (exactTokenHits.length) {
            score += 45 + exactTokenHits.length * 15;
            reasons.push("Nome correspondente");
          } else if (partialHits.length) {
            score += 25 + partialHits.length * 10;
            reasons.push("Nome semelhante");
          }
        }
      }

      if (plateTarget) {
        const matchedByPlate = clientVehicles.find(
          (v) => normalizePlateKey(v.placa) === plateTarget,
        );
        if (matchedByPlate) {
          score += 90;
          reasons.push(`Placa ${matchedByPlate.placa}`);
        }
      }

      if (modelTarget && score > 0) {
        const hasModel = clientVehicles.some(
          (v) =>
            normalizeSearch(v.modelo).includes(modelTarget) ||
            modelTarget.includes(normalizeSearch(v.modelo)),
        );
        if (hasModel) {
          score += 20;
          reasons.push("Veículo compatível");
        }
      }

      if (score > 0) {
        clientCandidates.push({
          ...c,
          id: cid,
          veiculos: clientVehicles,
          score,
          reasons,
        });
      }
    }

    clientCandidates.sort((a, b) => b.score - a.score);

    // Score vehicles independently (helpful when plate/model matched even if client name missing/ambiguous)
    const vehicleCandidates = [];
    for (const v of vehicles) {
      let score = 0;
      const reasons = [];
      const vPlate = normalizePlateKey(v.placa);
      const vModel = normalizeSearch(v.modelo);
      const vBrand = normalizeSearch(v.marca);

      if (plateTarget && vPlate) {
        if (vPlate === plateTarget) {
          score += 100;
          reasons.push("Placa idêntica");
        } else if (vPlate.includes(plateTarget) || plateTarget.includes(vPlate)) {
          score += 50;
          reasons.push("Placa semelhante");
        }
      }
      if (modelTarget && vModel) {
        if (vModel === modelTarget) {
          score += 55;
          reasons.push("Modelo idêntico");
        } else if (vModel.includes(modelTarget) || modelTarget.includes(vModel)) {
          score += 35;
          reasons.push("Modelo compatível");
        }
      }
      if (brandTarget && vBrand && (vBrand.includes(brandTarget) || brandTarget.includes(vBrand))) {
        score += 15;
        reasons.push("Marca compatível");
      }

      if (score > 0) {
        vehicleCandidates.push({
          ...v,
          id: Number(v.id),
          cliente_id: Number(v.cliente_id),
          score,
          reasons,
        });
      }
    }
    vehicleCandidates.sort((a, b) => b.score - a.score);

    // Ambiguity check: never auto-select if multiple clients/vehicles are close or ambiguous
    const topClient = clientCandidates[0] || null;
    const secondClient = clientCandidates[1] || null;
    const clientAmbiguous =
      clientCandidates.length > 1 &&
      secondClient.score >= 35 &&
      (topClient.score - secondClient.score < 40 || topClient.score < 90);

    const suggestedClientId =
      topClient && !clientAmbiguous && topClient.score >= 60 ? topClient.id : null;

    let suggestedVehicleId = null;
    let vehicleAmbiguous = false;
    const poolVehicles = suggestedClientId
      ? vehiclesByClient.get(suggestedClientId) || []
      : vehicleCandidates;

    if (suggestedClientId) {
      const clientMatchingVehicles = vehicleCandidates.filter(
        (v) => v.cliente_id === suggestedClientId,
      );
      if (poolVehicles.length === 1 && (clientMatchingVehicles.length <= 1)) {
        suggestedVehicleId = Number(poolVehicles[0].id);
      } else if (clientMatchingVehicles.length === 1 && clientMatchingVehicles[0].score >= 35) {
        suggestedVehicleId = clientMatchingVehicles[0].id;
      } else if (clientMatchingVehicles.length > 1) {
        const topV = clientMatchingVehicles[0];
        const secV = clientMatchingVehicles[1];
        if (topV.score >= 90 && topV.score - secV.score >= 35) {
          suggestedVehicleId = topV.id;
        } else {
          vehicleAmbiguous = true;
        }
      }
    } else if (vehicleCandidates.length === 1 && vehicleCandidates[0].score >= 90) {
      // Exact unique plate match
      suggestedVehicleId = vehicleCandidates[0].id;
    } else if (vehicleCandidates.length > 1 && vehicleCandidates[1].score >= 50) {
      vehicleAmbiguous = true;
    }

    return {
      clientCandidates: clientCandidates.slice(0, 6),
      vehicleCandidates: vehicleCandidates.slice(0, 8),
      suggestedClientId,
      suggestedVehicleId,
      clientAmbiguous,
      vehicleAmbiguous,
      foundAny: clientCandidates.length > 0 || vehicleCandidates.length > 0,
    };
  },
};
