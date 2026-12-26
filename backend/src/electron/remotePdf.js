import { pdfService } from "../../services/pdfService.js";

// Gera PDFs/HTML no processo principal do Electron usando os dados da API
// configurada (Render ou local), sem depender do PostgreSQL local.
export function createRemotePdf(api) {
  let settingsCache = { value: null, at: 0 };

  async function loadSettings() {
    if (settingsCache.value && Date.now() - settingsCache.at < 30_000) {
      return settingsCache.value;
    }
    try {
      const data = await api.invoke("init", {});
      settingsCache = { value: data?.settings || {}, at: Date.now() };
    } catch {
      // Mantém o PDF funcional mesmo se as configurações não puderem ser lidas.
      if (!settingsCache.value) settingsCache = { value: {}, at: Date.now() };
    }
    return settingsCache.value;
  }

  function cleanIds(ids) {
    const list = Array.isArray(ids) ? ids : [ids];
    return list.map(Number).filter((n) => Number.isInteger(n) && n > 0);
  }

  async function loadNotesAndSettings(ids, message) {
    const clean = cleanIds(ids);
    if (!clean.length) throw new Error(message);

    const uniqueIds = [...new Set(clean)];
    const byId = new Map();
    await Promise.all(
      uniqueIds.map(async (id) => {
        const nota = await api.invoke("nota.get", { id_nota: id });
        if (nota) byId.set(id, nota);
      }),
    );

    const notes = clean.map((id) => byId.get(id)).filter(Boolean);
    if (!notes.length) {
      throw new Error("Nota de serviço não encontrada para geração do PDF.");
    }
    return { notes, settings: await loadSettings() };
  }

  async function generatePdfBuffer({ mode = "a5", ids = [] } = {}) {
    const { notes, settings } = await loadNotesAndSettings(
      ids,
      "Selecione ao menos uma nota de serviço para gerar o PDF.",
    );

    if (mode === "a4-double") {
      const first = notes[0];
      const second = notes[1] || first;
      const buffer = await pdfService.generateA4DoubleBuffer(
        first,
        second,
        settings,
      );
      const filename =
        notes[1] && notes[1].id_nota !== first.id_nota
          ? `${first.numero_nota}_${second.numero_nota}_A4.pdf`
          : `${first.numero_nota}_2x_A4.pdf`;
      return { buffer, filename, notes };
    }

    const first = notes[0];
    const buffer = await pdfService.generateA5Buffer(first, settings);
    return {
      buffer,
      filename: `${first.numero_nota}_A5.pdf`,
      notes,
    };
  }

  async function buildPrintHtml({ mode = "a5", ids = [] } = {}) {
    const { notes, settings } = await loadNotesAndSettings(
      ids,
      "Selecione ao menos uma nota de serviço para impressão.",
    );
    return {
      html: pdfService.buildPrintHtml({ mode, notes, settings }),
      notes,
    };
  }

  return { generatePdfBuffer, buildPrintHtml };
}
