import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import PDFDocument from "pdfkit";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOGO_PATH = path.resolve(__dirname, "../assets/logo_oficinajr-certo.png");
const LOGO_BUFFER = fs.existsSync(LOGO_PATH)
  ? fs.readFileSync(LOGO_PATH)
  : null;
const LOGO_DATA_URL = LOGO_BUFFER
  ? `data:image/png;base64,${LOGO_BUFFER.toString("base64")}`
  : "";

const MM = 72 / 25.4; // 1 mm in PDF points (~2.83465)
const A5_WIDTH = Math.round(148 * MM * 100) / 100; // 419.53 pt
const A5_HEIGHT = Math.round(210 * MM * 100) / 100; // 595.28 pt
const A4_WIDTH = Math.round(210 * MM * 100) / 100; // 595.28 pt
const A4_HEIGHT = Math.round(297 * MM * 100) / 100; // 841.89 pt

const COLORS = {
  black: "#0F172A",
  text: "#1E293B",
  muted: "#475569",
  blue: "#1D4ED8",
  blueDark: "#1E3A8A",
  blueSoft: "#EFF6FF",
  border: "#CBD5E1",
  lineLight: "#E2E8F0",
  white: "#FFFFFF",
};

function formatCurrencyBR(value) {
  const num = Number(value || 0);
  return num.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatDateBR(value) {
  if (!value) return "—";
  const str = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const [y, m, d] = str.split("-");
    return `${d}/${m}/${y}`;
  }
  const dt = new Date(str);
  if (Number.isNaN(dt.getTime())) return str;
  return dt.toLocaleDateString("pt-BR");
}

function formatKm(value) {
  if (value === null || value === undefined || value === "") return "—";
  return `${Number(value).toLocaleString("pt-BR")} km`;
}

function formatYear(fab, mod) {
  if (fab && mod && fab !== mod) return `${fab}/${mod}`;
  return String(mod || fab || "—");
}

function formatVehicleTitle(nota) {
  const parts = [nota.veiculo_marca, nota.veiculo_modelo].filter(Boolean);
  return parts.length ? parts.join(" ") : "Não informado";
}

function collectPdfBuffer(buildFn) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ autoFirstPage: false, bufferPages: true });
    const chunks = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    try {
      buildFn(doc);
      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

function drawHeaderA5(
  doc,
  nota,
  settings = {},
  margin,
  usableWidth,
  isContinuation = false,
) {
  const startY = margin;

  // Logo Oficina JR + subtítulo opcional das configurações
  const officeName = settings.nome_oficina || "OFICINA JR";
  const subtitleParts = [settings.cidade, settings.horario].filter(Boolean);

  if (LOGO_BUFFER) {
    doc.image(LOGO_BUFFER, margin, startY, { height: 52.5 });
    doc
      .font("Helvetica")
      .fontSize(9)
      .fillColor(COLORS.muted)
      .text(
        subtitleParts.length
          ? subtitleParts.join("  |  ")
          : "Gestão Automotiva",
        margin,
        startY + 54.5,
        { width: 215 },
      );
  } else {
    doc
      .font("Helvetica-Bold")
      .fontSize(12)
      .fillColor(COLORS.black)
      .text(officeName.toUpperCase(), margin, startY + 2, { width: 215 });
    doc
      .font("Helvetica")
      .fontSize(7.2)
      .fillColor(COLORS.muted)
      .text(
        subtitleParts.length
          ? subtitleParts.join("  |  ")
          : "Gestão Automotiva",
        margin,
        startY + 17,
        { width: 215 },
      );
  }

  // Right-aligned Note Metadata
  const rightX = margin + usableWidth - 138;
  doc
    .font("Helvetica-Bold")
    .fontSize(11)
    .fillColor(COLORS.blueDark)
    .text(
      isContinuation ? "RELATÓRIO DE SERVIÇO (CONT.)" : "RELATÓRIO DE SERVIÇO",
      rightX,
      startY,
      { width: 138, align: "right" },
    );
  doc
    .font("Helvetica-Bold")
    .fontSize(10)
    .fillColor(COLORS.black)
    .text(`Nota Nº ${nota.numero_nota || "—"}`, rightX, startY + 12, {
      width: 138,
      align: "right",
    });
  doc
    .font("Helvetica")
    .fontSize(9)
    .fillColor(COLORS.muted)
    .text(`Emissão: ${formatDateBR(nota.data_emissao)}`, rightX, startY + 23, {
      width: 138,
      align: "right",
    });

  const lineY = startY + 66;
  doc
    .moveTo(margin, lineY)
    .lineTo(margin + usableWidth, lineY)
    .lineWidth(1.2)
    .strokeColor(COLORS.blue)
    .stroke();

  return lineY + 12;
}

function drawSectionTitle(doc, title, x, y, width) {
  doc.rect(x, y, width, 18).fill(COLORS.blueSoft);
  doc.rect(x, y, 3, 18).fill(COLORS.blue);
  doc
    .font("Helvetica-Bold")
    .fontSize(9)
    .fillColor(COLORS.blueDark)
    .text(title, x + 8, y + 4.5, { width: width - 12 });
  return y + 23;
}

function drawKeyValueRow(doc, pairs, x, y, width) {
  const colW = width / pairs.length;
  let maxBottom = y;
  pairs.forEach(([label, val], idx) => {
    const cx = x + idx * colW;
    doc
      .font("Helvetica-Bold")
      .fontSize(8)
      .fillColor(COLORS.muted)
      .text(label.toUpperCase(), cx, y, { width: colW - 6 });
    const valueStr = String(val || "—");
    doc
      .font("Helvetica")
      .fontSize(10.5)
      .fillColor(COLORS.black)
      .text(valueStr, cx, y + 10, { width: colW - 6 });
    const h = doc.heightOfString(valueStr, { width: colW - 6 });
    maxBottom = Math.max(maxBottom, y + 13 + h);
  });
  return maxBottom + 6;
}

function drawA5Note(doc, nota, settings = {}) {
  // Keep a small printable margin while aligning the note close to the page top.
  const margin = 2;
  const usableWidth = A5_WIDTH - margin * 2;
  const maxY = A5_HEIGHT - margin;

  const addA5Page = (isContinuation = false) => {
    doc.addPage({ size: [A5_WIDTH, A5_HEIGHT], margin: 0 });
    doc.rect(0, 0, A5_WIDTH, A5_HEIGHT).fill(COLORS.white);
    return drawHeaderA5(
      doc,
      nota,
      settings,
      margin,
      usableWidth,
      isContinuation,
    );
  };

  let y = addA5Page(false);

  const ensureSpace = (neededHeight) => {
    if (y + neededHeight > maxY) {
      y = addA5Page(true);
    }
  };

  // DADOS DO CLIENTE
  ensureSpace(44);
  y = drawSectionTitle(doc, "DADOS DO CLIENTE", margin, y, usableWidth);
  const clientPairs = [
    ["Nome", nota.cliente_nome || "—"],
    ["Telefone", nota.cliente_telefone || "—"],
  ];
  y = drawKeyValueRow(doc, clientPairs, margin, y, usableWidth);
  y += 2;

  // DADOS DO VEÍCULO
  ensureSpace(64);
  y = drawSectionTitle(doc, "DADOS DO VEÍCULO", margin, y, usableWidth);
  y = drawKeyValueRow(
    doc,
    [
      ["Marca e modelo", formatVehicleTitle(nota)],
      ["Placa", nota.veiculo_placa || "—"],
      ["Cor", nota.veiculo_cor || "—"],
    ],
    margin,
    y,
    usableWidth,
  );
  y = drawKeyValueRow(
    doc,
    [
      ["Ano", formatYear(nota.veiculo_ano_fabricacao, nota.veiculo_ano_modelo)],
      ["Quilometragem", formatKm(nota.veiculo_quilometragem)],
      ["Data do serviço", formatDateBR(nota.data_servico)],
    ],
    margin,
    y,
    usableWidth,
  );
  y += 2;

  // SERVIÇOS REALIZADOS (com quebra automática de página se longo)
  ensureSpace(46);
  y = drawSectionTitle(doc, "SERVIÇOS REALIZADOS", margin, y, usableWidth);

  const writeLongBlock = (label, content) => {
    const text = String(content || "").trim();
    if (!text) return;
    doc.font("Helvetica-Bold").fontSize(8.5);
    const labelH = 12;
    doc.font("Helvetica").fontSize(10.5);
    const bodyH = doc.heightOfString(text, { width: usableWidth - 10 });
    const boxPadding = 10;

    // If block fits on one page, draw inside clean bordered box; if very huge, paginate lines safely
    if (labelH + bodyH + boxPadding <= maxY - margin - 20) {
      ensureSpace(labelH + bodyH + boxPadding + 4);
      doc
        .roundedRect(margin, y, usableWidth, labelH + bodyH + boxPadding, 3)
        .lineWidth(0.6)
        .fillAndStroke(COLORS.white, COLORS.border);
      doc
        .font("Helvetica-Bold")
        .fontSize(8)
        .fillColor(COLORS.muted)
        .text(label.toUpperCase(), margin + 8, y + 5, {
          width: usableWidth - 16,
        });
      doc
        .font("Helvetica")
        .fontSize(10.5)
        .fillColor(COLORS.black)
        .text(text, margin + 8, y + 16, { width: usableWidth - 16 });
      y += labelH + bodyH + boxPadding + 5;
    } else {
      ensureSpace(24);
      doc
        .font("Helvetica-Bold")
        .fontSize(8)
        .fillColor(COLORS.muted)
        .text(label.toUpperCase(), margin, y, { width: usableWidth });
      y += 10;
      const lines = text.split(/\r?\n/);
      for (const line of lines) {
        const lh = Math.max(
          14,
          doc
            .font("Helvetica")
            .fontSize(10.5)
            .heightOfString(line || " ", { width: usableWidth }),
        );
        ensureSpace(lh + 2);
        doc
          .font("Helvetica")
          .fontSize(10.5)
          .fillColor(COLORS.black)
          .text(line || " ", margin, y, { width: usableWidth });
        y += lh + 2;
      }
      y += 4;
    }
  };

  writeLongBlock("Descrição detalhada", nota.descricao_servico);
  writeLongBlock(
    "Peças utilizadas",
    nota.pecas_utilizadas || "Nenhuma peça registrada.",
  );
  if (nota.observacoes) {
    writeLongBlock("Observações", nota.observacoes);
  }

  // RESUMO FINANCEIRO
  ensureSpace(64);
  y += 2;
  y = drawSectionTitle(doc, "RESUMO FINANCEIRO", margin, y, usableWidth);

  const finRowY = y;
  const halfW = (usableWidth - 8) / 2;
  doc
    .roundedRect(margin, finRowY, halfW, 30, 3)
    .lineWidth(0.6)
    .strokeColor(COLORS.border)
    .stroke();
  doc
    .font("Helvetica-Bold")
    .fontSize(8)
    .fillColor(COLORS.muted)
    .text("VALOR DAS PEÇAS", margin + 8, finRowY + 5);
  doc
    .font("Helvetica-Bold")
    .fontSize(11)
    .fillColor(COLORS.black)
    .text(formatCurrencyBR(nota.valor_pecas), margin + 8, finRowY + 16);

  doc
    .roundedRect(margin + halfW + 8, finRowY, halfW, 30, 3)
    .lineWidth(0.6)
    .strokeColor(COLORS.border)
    .stroke();
  doc
    .font("Helvetica-Bold")
    .fontSize(8)
    .fillColor(COLORS.muted)
    .text("VALOR DA MÃO DE OBRA", margin + halfW + 16, finRowY + 5);
  doc
    .font("Helvetica-Bold")
    .fontSize(11)
    .fillColor(COLORS.black)
    .text(
      formatCurrencyBR(nota.valor_mao_obra),
      margin + halfW + 16,
      finRowY + 16,
    );

  y = finRowY + 34;
  doc
    .roundedRect(margin, y, usableWidth, 30, 3)
    .fillAndStroke(COLORS.blueSoft, COLORS.blue);
  doc
    .font("Helvetica-Bold")
    .fontSize(10)
    .fillColor(COLORS.blueDark)
    .text("VALOR TOTAL DO SERVIÇO", margin + 10, y + 9, { width: 180 });
  doc
    .font("Helvetica-Bold")
    .fontSize(14)
    .fillColor(COLORS.black)
    .text(formatCurrencyBR(nota.valor_total), margin + 170, y + 7, {
      width: usableWidth - 178,
      align: "right",
    });
  y += 38;

  // RODAPÉ
  const footerHeight = 70;
  if (y + footerHeight > maxY) {
    y = addA5Page(true);
  } else {
    y = Math.max(y + 4, maxY - footerHeight);
  }

  doc
    .moveTo(margin, y)
    .lineTo(margin + usableWidth, y)
    .lineWidth(0.6)
    .strokeColor(COLORS.lineLight)
    .stroke();

  y += 6;
  doc
    .font("Helvetica-Bold")
    .fontSize(9)
    .fillColor(COLORS.muted)
    .text("Responsável pelo serviço: ", margin, y, { continued: true })
    .font("Helvetica")
    .fillColor(COLORS.black)
    .text(nota.responsavel || "Não informado");

  doc
    .font("Helvetica")
    .fontSize(9)
    .fillColor(COLORS.muted)
    .text(
      `Data: ${formatDateBR(nota.data_servico)}`,
      margin + usableWidth - 110,
      y,
      {
        width: 110,
        align: "right",
      },
    );

  const sigY = y + 36;
  const sigW = (usableWidth - 24) / 2;
  doc
    .moveTo(margin, sigY)
    .lineTo(margin + sigW, sigY)
    .lineWidth(0.7)
    .strokeColor(COLORS.muted)
    .stroke();
  doc
    .font("Helvetica")
    .fontSize(8.5)
    .fillColor(COLORS.muted)
    .text("Assinatura do Responsável", margin, sigY + 3, {
      width: sigW,
      align: "center",
    });

  doc
    .moveTo(margin + sigW + 24, sigY)
    .lineTo(margin + usableWidth, sigY)
    .lineWidth(0.7)
    .strokeColor(COLORS.muted)
    .stroke();
  doc
    .font("Helvetica")
    .fontSize(8.5)
    .fillColor(COLORS.muted)
    .text("Assinatura do Cliente", margin + sigW + 24, sigY + 3, {
      width: sigW,
      align: "center",
    });
}

function drawHalfA4Note(doc, nota, settings = {}, topOffset = 0) {
  const halfHeight = A4_HEIGHT / 2; // 420.94 pt (148.5 mm)
  const padX = 22;
  const padTop = 6;
  const usableWidth = A4_WIDTH - padX * 2;
  let y = topOffset + padTop;

  // Compact Header for 210mm x 148.5mm horizontal half-sheet
  const officeName = settings.nome_oficina || "OFICINA JR";
  const subtitleParts = [settings.cidade, settings.horario].filter(Boolean);

  if (LOGO_BUFFER) {
    doc.image(LOGO_BUFFER, padX, y, { height: 21 });
    doc
      .font("Helvetica")
      .fontSize(6.8)
      .fillColor(COLORS.muted)
      .text(
        subtitleParts.length
          ? subtitleParts.join("  |  ")
          : "Gestão Automotiva",
        padX,
        y + 22,
        { width: 280 },
      );
  } else {
    doc
      .font("Helvetica-Bold")
      .fontSize(11)
      .fillColor(COLORS.black)
      .text(officeName.toUpperCase(), padX, y + 1, { width: 260 });
    doc
      .font("Helvetica")
      .fontSize(7)
      .fillColor(COLORS.muted)
      .text(
        subtitleParts.length
          ? subtitleParts.join("  |  ")
          : "Gestão Automotiva",
        padX,
        y + 13,
        { width: 270 },
      );
  }

  const metaX = padX + usableWidth - 210;
  doc
    .font("Helvetica-Bold")
    .fontSize(9.5)
    .fillColor(COLORS.blueDark)
    .text("RELATÓRIO DE SERVIÇO", metaX, y, { width: 210, align: "right" });
  doc
    .font("Helvetica-Bold")
    .fontSize(8)
    .fillColor(COLORS.black)
    .text(
      `Nota Nº ${nota.numero_nota || "—"}  |  Emissão: ${formatDateBR(nota.data_emissao)}`,
      metaX,
      y + 12,
      { width: 210, align: "right" },
    );

  y += 32;
  doc
    .moveTo(padX, y)
    .lineTo(padX + usableWidth, y)
    .lineWidth(1)
    .strokeColor(COLORS.blue)
    .stroke();
  y += 7;

  // Two-column top grid: Client (left) + Vehicle (right)
  const colGap = 10;
  const colW = (usableWidth - colGap) / 2;

  doc
    .roundedRect(padX, y, colW, 56, 3)
    .lineWidth(0.6)
    .strokeColor(COLORS.border)
    .stroke();
  doc.rect(padX, y, colW, 12).fill(COLORS.blueSoft);
  doc
    .font("Helvetica-Bold")
    .fontSize(6.8)
    .fillColor(COLORS.blueDark)
    .text("DADOS DO CLIENTE", padX + 6, y + 3);
  doc
    .font("Helvetica-Bold")
    .fontSize(8)
    .fillColor(COLORS.black)
    .text(nota.cliente_nome || "—", padX + 6, y + 16, {
      width: colW - 12,
      ellipsis: true,
    });
  doc
    .font("Helvetica")
    .fontSize(7.4)
    .fillColor(COLORS.text)
    .text(`${nota.cliente_nome || "Cliente"}`, padX + 6, y + 28, {
      width: colW - 12,
    });
  doc
    .font("Helvetica")
    .fontSize(7.4)
    .fillColor(COLORS.muted)
    .text(
      `Data do servi?o: ${formatDateBR(nota.data_servico)}`,
      padX + 6,
      y + 40,
      { width: colW - 12 },
    );

  const rightColX = padX + colW + colGap;
  doc
    .roundedRect(rightColX, y, colW, 56, 3)
    .lineWidth(0.6)
    .strokeColor(COLORS.border)
    .stroke();
  doc.rect(rightColX, y, colW, 12).fill(COLORS.blueSoft);
  doc
    .font("Helvetica-Bold")
    .fontSize(6.8)
    .fillColor(COLORS.blueDark)
    .text("DADOS DO VEÍCULO", rightColX + 6, y + 3);
  doc
    .font("Helvetica-Bold")
    .fontSize(8)
    .fillColor(COLORS.black)
    .text(formatVehicleTitle(nota), rightColX + 6, y + 16, {
      width: colW - 12,
      ellipsis: true,
    });
  doc
    .font("Helvetica")
    .fontSize(7.4)
    .fillColor(COLORS.text)
    .text(
      `Placa: ${nota.veiculo_placa || "—"}  |  Cor: ${nota.veiculo_cor || "—"}`,
      rightColX + 6,
      y + 28,
      { width: colW - 12 },
    );
  doc
    .font("Helvetica")
    .fontSize(7.4)
    .fillColor(COLORS.muted)
    .text(
      `Ano: ${formatYear(nota.veiculo_ano_fabricacao, nota.veiculo_ano_modelo)}  |  KM: ${formatKm(nota.veiculo_quilometragem)}`,
      rightColX + 6,
      y + 40,
      { width: colW - 12 },
    );

  y += 63;

  // Services & Parts + Financial side-by-side / stacked cleanly within half page
  const footerTop = topOffset + halfHeight - 54;
  const finHeight = 28;
  const servicesBottom = footerTop - finHeight - 8;
  const servicesHeight = Math.max(70, servicesBottom - y);

  const leftSrvW = usableWidth * 0.61;
  const rightPartsW = usableWidth - leftSrvW - 8;

  // Service description box
  doc
    .roundedRect(padX, y, leftSrvW, servicesHeight, 3)
    .lineWidth(0.6)
    .strokeColor(COLORS.border)
    .stroke();
  doc
    .font("Helvetica-Bold")
    .fontSize(6.8)
    .fillColor(COLORS.blueDark)
    .text("SERVIÇOS REALIZADOS", padX + 6, y + 5, { width: leftSrvW - 12 });
  doc
    .font("Helvetica")
    .fontSize(7.8)
    .fillColor(COLORS.black)
    .text(nota.descricao_servico || "—", padX + 6, y + 16, {
      width: leftSrvW - 12,
      height: servicesHeight - (nota.observacoes ? 42 : 20),
      ellipsis: true,
    });
  if (nota.observacoes) {
    doc
      .font("Helvetica-Bold")
      .fontSize(6.5)
      .fillColor(COLORS.muted)
      .text("OBS:", padX + 6, y + servicesHeight - 23, { width: 22 })
      .font("Helvetica")
      .fillColor(COLORS.text)
      .text(nota.observacoes, padX + 27, y + servicesHeight - 23, {
        width: leftSrvW - 33,
        height: 18,
        ellipsis: true,
      });
  }

  // Parts box
  const partsX = padX + leftSrvW + 8;
  doc
    .roundedRect(partsX, y, rightPartsW, servicesHeight, 3)
    .lineWidth(0.6)
    .strokeColor(COLORS.border)
    .stroke();
  doc
    .font("Helvetica-Bold")
    .fontSize(6.8)
    .fillColor(COLORS.blueDark)
    .text("PEÇAS UTILIZADAS", partsX + 6, y + 5, { width: rightPartsW - 12 });
  doc
    .font("Helvetica")
    .fontSize(7.6)
    .fillColor(COLORS.black)
    .text(
      nota.pecas_utilizadas || "Nenhuma peça registrada.",
      partsX + 6,
      y + 16,
      {
        width: rightPartsW - 12,
        height: servicesHeight - 20,
        ellipsis: true,
      },
    );

  // Financial Summary Bar
  const finY = y + servicesHeight + 6;
  const thirdW = (usableWidth - 12) / 3;

  doc
    .roundedRect(padX, finY, thirdW, finHeight, 3)
    .lineWidth(0.6)
    .strokeColor(COLORS.border)
    .stroke();
  doc
    .font("Helvetica-Bold")
    .fontSize(6.4)
    .fillColor(COLORS.muted)
    .text("PEÇAS", padX + 6, finY + 4);
  doc
    .font("Helvetica-Bold")
    .fontSize(8.5)
    .fillColor(COLORS.black)
    .text(formatCurrencyBR(nota.valor_pecas), padX + 6, finY + 13);

  const fin2X = padX + thirdW + 6;
  doc
    .roundedRect(fin2X, finY, thirdW, finHeight, 3)
    .lineWidth(0.6)
    .strokeColor(COLORS.border)
    .stroke();
  doc
    .font("Helvetica-Bold")
    .fontSize(6.4)
    .fillColor(COLORS.muted)
    .text("MÃO DE OBRA", fin2X + 6, finY + 4);
  doc
    .font("Helvetica-Bold")
    .fontSize(8.5)
    .fillColor(COLORS.black)
    .text(formatCurrencyBR(nota.valor_mao_obra), fin2X + 6, finY + 13);

  const fin3X = fin2X + thirdW + 6;
  doc
    .roundedRect(fin3X, finY, thirdW, finHeight, 3)
    .fillAndStroke(COLORS.blueSoft, COLORS.blue);
  doc
    .font("Helvetica-Bold")
    .fontSize(6.4)
    .fillColor(COLORS.blueDark)
    .text("TOTAL DO SERVIÇO", fin3X + 6, finY + 4);
  doc
    .font("Helvetica-Bold")
    .fontSize(9.5)
    .fillColor(COLORS.black)
    .text(formatCurrencyBR(nota.valor_total), fin3X + 6, finY + 13);

  // Footer with signatures
  doc
    .font("Helvetica-Bold")
    .fontSize(6.8)
    .fillColor(COLORS.muted)
    .text("Responsável: ", padX, footerTop + 4, { continued: true })
    .font("Helvetica")
    .fillColor(COLORS.black)
    .text(nota.responsavel || "Não informado");

  doc
    .font("Helvetica")
    .fontSize(6.8)
    .fillColor(COLORS.muted)
    .text(
      `Data do serviço: ${formatDateBR(nota.data_servico)}`,
      padX + usableWidth - 150,
      footerTop + 4,
      { width: 150, align: "right" },
    );

  const sigY = footerTop + 28;
  const sigW = (usableWidth - 36) / 2;
  doc
    .moveTo(padX, sigY)
    .lineTo(padX + sigW, sigY)
    .lineWidth(0.6)
    .strokeColor(COLORS.muted)
    .stroke();
  doc
    .font("Helvetica")
    .fontSize(6.5)
    .fillColor(COLORS.muted)
    .text("Assinatura do Responsável", padX, sigY + 3, {
      width: sigW,
      align: "center",
    });

  doc
    .moveTo(padX + sigW + 36, sigY)
    .lineTo(padX + usableWidth, sigY)
    .lineWidth(0.6)
    .strokeColor(COLORS.muted)
    .stroke();
  doc
    .font("Helvetica")
    .fontSize(6.5)
    .fillColor(COLORS.muted)
    .text("Assinatura do Cliente", padX + sigW + 36, sigY + 3, {
      width: sigW,
      align: "center",
    });
}

function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderPrintSectionHtml(nota, settings = {}, isHalfA4 = false) {
  const officeName = escapeHtml(settings.nome_oficina || "OFICINA JR");
  const subParts = [settings.cidade, settings.horario].filter(Boolean);
  const subTitle = escapeHtml(
    subParts.length ? subParts.join(" | ") : "Gestão Automotiva",
  );

  return `
    <article class="note-sheet ${isHalfA4 ? "half-a4" : "a5-sheet"}">
      <header class="note-header">
        <div class="brand-box">
          ${
            LOGO_DATA_URL
              ? `<img src="${LOGO_DATA_URL}" alt="${officeName}" class="brand-logo" />`
              : `<strong>${officeName.toUpperCase()}</strong>`
          }
          <small>${subTitle}</small>
        </div>
        <div class="meta-box">
          <div class="doc-title">RELATÓRIO DE SERVIÇO</div>
          <div><strong>Nota Nº ${escapeHtml(nota.numero_nota || "—")}</strong></div>
          <small>Emissão: ${escapeHtml(formatDateBR(nota.data_emissao))}</small>
        </div>
      </header>

      <div class="${isHalfA4 ? "two-col" : "stack-col"}">
        <section class="box">
          <div class="box-title">DADOS DO CLIENTE</div>
          <div class="kv-grid">
            <div><label>Nome</label><span>${escapeHtml(nota.cliente_nome || "—")}</span></div>
            <div><label>Telefone</label><span>${escapeHtml(nota.cliente_telefone || "—")}</span></div>
          </div>
        </section>

        <section class="box">
          <div class="box-title">DADOS DO VEÍCULO</div>
          <div class="kv-grid">
            <div><label>Marca e modelo</label><span>${escapeHtml(formatVehicleTitle(nota))}</span></div>
            <div><label>Placa</label><span>${escapeHtml(nota.veiculo_placa || "—")}</span></div>
            <div><label>Cor</label><span>${escapeHtml(nota.veiculo_cor || "—")}</span></div>
            <div><label>Ano</label><span>${escapeHtml(formatYear(nota.veiculo_ano_fabricacao, nota.veiculo_ano_modelo))}</span></div>
            <div><label>Quilometragem</label><span>${escapeHtml(formatKm(nota.veiculo_quilometragem))}</span></div>
            <div><label>Data do serviço</label><span>${escapeHtml(formatDateBR(nota.data_servico))}</span></div>
          </div>
        </section>
      </div>

      <section class="box service-details">
        <div class="box-title">SERVIÇOS REALIZADOS</div>
        <div class="srv-block">
          <label>Descrição detalhada</label>
          <p>${escapeHtml(nota.descricao_servico || "—")}</p>
        </div>
        <div class="srv-block">
          <label>Peças utilizadas</label>
          <p>${escapeHtml(nota.pecas_utilizadas || "Nenhuma peça registrada.")}</p>
        </div>
        ${
          nota.observacoes
            ? `<div class="srv-block"><label>Observações</label><p>${escapeHtml(nota.observacoes)}</p></div>`
            : ""
        }
      </section>

      <section class="fin-grid">
        <div class="fin-card">
          <label>VALOR DAS PEÇAS</label>
          <strong>${escapeHtml(formatCurrencyBR(nota.valor_pecas))}</strong>
        </div>
        <div class="fin-card">
          <label>VALOR DA MÃO DE OBRA</label>
          <strong>${escapeHtml(formatCurrencyBR(nota.valor_mao_obra))}</strong>
        </div>
        <div class="fin-card total">
          <label>VALOR TOTAL DO SERVIÇO</label>
          <strong>${escapeHtml(formatCurrencyBR(nota.valor_total))}</strong>
        </div>
      </section>

      <footer class="note-footer">
        <div class="footer-meta">
          <span><strong>Responsável:</strong> ${escapeHtml(nota.responsavel || "Não informado")}</span>
          <span>Data: ${escapeHtml(formatDateBR(nota.data_servico))}</span>
        </div>
        <div class="signatures">
          <div><span>Assinatura do Responsável</span></div>
          <div><span>Assinatura do Cliente</span></div>
        </div>
      </footer>
    </article>
  `;
}

export const pdfService = {
  async generateA5Buffer(nota, settings = {}) {
    return collectPdfBuffer((doc) => {
      drawA5Note(doc, nota, settings);
    });
  },

  async generateA4DoubleBuffer(nota1, nota2 = nota1, settings = {}) {
    return collectPdfBuffer((doc) => {
      doc.addPage({ size: [A4_WIDTH, A4_HEIGHT], margin: 0 });
      doc.rect(0, 0, A4_WIDTH, A4_HEIGHT).fill(COLORS.white);

      drawHalfA4Note(doc, nota1, settings, 0);

      // Dashed cut line dividing A4 sheet in half (148.5mm)
      const cutY = A4_HEIGHT / 2;
      doc
        .save()
        .moveTo(16, cutY)
        .lineTo(A4_WIDTH - 16, cutY)
        .lineWidth(0.75)
        .dash(5, { space: 4 })
        .strokeColor("#94A3B8")
        .stroke()
        .undash()
        .restore();

      doc.rect(A4_WIDTH / 2 - 44, cutY - 6, 88, 12).fill(COLORS.white);
      doc
        .font("Helvetica")
        .fontSize(6.2)
        .fillColor(COLORS.muted)
        .text("RECORTAR AQUI", A4_WIDTH / 2 - 44, cutY - 3, {
          width: 88,
          align: "center",
        });

      drawHalfA4Note(doc, nota2 || nota1, settings, cutY);
    });
  },

  buildPrintHtml({ mode = "a5", notes = [], settings = {} }) {
    const isA4Double = mode === "a4-double";
    const first = notes[0];
    const second = notes[1] || first;

    return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8" />
<title>${escapeHtml(first?.numero_nota || "Relatório de Serviço")} — Oficina JR</title>
<style>
  @page {
    size: ${isA4Double ? "A4 portrait" : "A5 portrait"};
    margin: 0mm;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 0;
    background: #ffffff;
    color: #0f172a;
    font-family: "Segoe UI", Arial, sans-serif;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .a4-container {
    width: 210mm;
    height: 297mm;
    display: flex;
    flex-direction: column;
  }
  .half-slot {
    height: 148.5mm;
    padding: 5.5mm 8mm;
    overflow: hidden;
  }
  .cut-line {
    border-top: 1px dashed #94a3b8;
    position: relative;
    height: 0;
  }
  .cut-line span {
    position: absolute;
    left: 50%;
    top: -6px;
    transform: translateX(-50%);
    background: #fff;
    padding: 0 6px;
    font-size: 7pt;
    color: #64748b;
  }
  .note-sheet {
    display: flex;
    flex-direction: column;
    gap: ${isA4Double ? "5px" : "8px"};
  }
  .half-slot > .note-sheet {
  position: relative;
  top: -8mm;
  } 
  
  .a5-sheet {
    width: 148mm;
    height: 210mm;
    padding: 2mm 8mm 8mm;
    justify-content: space-between;
    gap: 6px;
    page-break-inside: avoid;
  }
  .note-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding-bottom: 6px;
    border-bottom: 1.5px solid #1d4ed8;
  }
  .brand-box { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; }
  .brand-logo {
    height: ${isA4Double ? "23px" : "70px"};
    width: auto;
    display: block;
    object-fit: contain;
  }
  .brand-box strong { display: block; font-size: 11pt; }
  .brand-box small { display: block; font-size: ${isA4Double ? "7pt" : "9pt"}; color: #475569; }
  .meta-box { text-align: right; font-size: ${isA4Double ? "8pt" : "10pt"}; }
  .doc-title { font-weight: 800; color: #1e3a8a; font-size: ${isA4Double ? "9pt" : "12pt"}; }
  .meta-box small { color: #475569; font-size: ${isA4Double ? "7pt" : "9pt"}; }
  .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  .stack-col { display: grid; gap: ${isA4Double ? "7px" : "12px"}; }
  .box {
    border: 1px solid #cbd5e1;
    border-radius: 4px;
    padding: ${isA4Double ? "5px 7px" : "10px 12px"};
  }
  .a5-sheet .service-details { min-height: 42mm; }
  .box-title {
    font-size: ${isA4Double ? "7pt" : "9pt"};
    font-weight: 700;
    color: #1e3a8a;
    background: #eff6ff;
    border-left: 3px solid #1d4ed8;
    padding: ${isA4Double ? "2px 6px" : "5px 8px"};
    margin-bottom: ${isA4Double ? "5px" : "8px"};
  }
  .kv-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(90px, 1fr));
    gap: 5px 8px;
  }
  .kv-grid label, .srv-block label {
    display: block;
    font-size: ${isA4Double ? "6.5pt" : "8pt"};
    font-weight: 700;
    color: #475569;
    text-transform: uppercase;
  }
  .kv-grid span { font-size: ${isA4Double ? "8pt" : "11pt"}; color: #0f172a; }
  .srv-block { margin-bottom: ${isA4Double ? "4px" : "8px"}; }
  .srv-block:last-child { margin-bottom: 0; }
  .srv-block p {
    margin: 2px 0 0;
    font-size: ${isA4Double ? "7.6pt" : "11pt"};
    white-space: pre-wrap;
    word-break: break-word;
  }
  .fin-grid { display: grid; grid-template-columns: 1fr 1fr 1.2fr; gap: ${isA4Double ? "6px" : "8px"}; }
  .fin-card {
    border: 1px solid #cbd5e1; border-radius: 5px; padding: ${isA4Double ? "5px 7px" : "9px 10px"};
  }
  .fin-card.total { background: #eff6ff; border-color: #1d4ed8; }
  .fin-card label { display: block; font-size: ${isA4Double ? "6.5pt" : "8pt"}; font-weight: 700; color: #475569; }
  .fin-card.total label { color: #1e3a8a; }
  .fin-card strong { font-size: ${isA4Double ? "9pt" : "11.5pt"}; color: #0f172a; }
  .fin-card.total strong { font-size: ${isA4Double ? "10pt" : "14pt"}; }
  .note-footer {
    margin-top: ${isA4Double ? "4px" : "auto"};
    border-top: 1px solid #e2e8f0;
    padding-top: ${isA4Double ? "5px" : "9px"};
    font-size: ${isA4Double ? "7pt" : "9pt"};
  }
  .footer-meta { display: flex; justify-content: space-between; color: #475569; }
  .signatures {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 24px;
    margin-top: ${isA4Double ? "22px" : "30px"};
  }
  .signatures div {
    border-top: 1px solid #64748b;
    padding-top: 3px;
    text-align: center;
    color: #475569;
    font-size: ${isA4Double ? "6.8pt" : "8.5pt"};
  }
</style>
</head>
<body>
${
  isA4Double
    ? `<div class="a4-container">
         <div class="half-slot">${renderPrintSectionHtml(first, settings, true)}</div>
         <div class="cut-line"><span>RECORTAR AQUI</span></div>
         <div class="half-slot">${renderPrintSectionHtml(second, settings, true)}</div>
       </div>`
    : renderPrintSectionHtml(first, settings, false)
}
</body>
</html>`;
  },
};
