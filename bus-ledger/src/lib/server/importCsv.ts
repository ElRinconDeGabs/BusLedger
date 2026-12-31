import { CATS, type TxType } from "@/lib/categories";
import { normalizeType, parseAmount } from "@/lib/server/validation";

export const MAX_ROWS = 500;
const COLUMNS = ["fecha", "tipo", "categoria", "descripcion", "busito", "monto"] as const;

const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();

// CSV con comillas; Excel usa ";" en algunas configuraciones regionales
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, "");
  const header = clean.split(/\r?\n/, 1)[0];
  const sep = header.split(";").length > header.split(",").length ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (clean[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && clean[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

export function parseDate(raw: string, dayFirst: boolean): Date | null {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(raw);
  const slash = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(raw);
  let y: number, m: number, d: number;
  if (iso) [y, m, d] = [+iso[1], +iso[2], +iso[3]];
  else if (slash) [y, m, d] = [+slash[3], +slash[dayFirst ? 2 : 1], +slash[dayFirst ? 1 : 2]];
  else return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  return y >= 2000 && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date : null;
}

// Acepta 1,234.50 · 1234.5 · 45,50
export function parseMoney(raw: string): number | null {
  const s = raw.replace(/^(B\/\.|\$|USD)\s*/i, "").replace(/\s/g, "");
  if (/^(\d{1,3}(,\d{3})+|\d+)(\.\d{1,2})?$/.test(s)) return parseAmount(s.replace(/,/g, ""));
  if (/^\d+,\d{1,2}$/.test(s)) return parseAmount(s.replace(",", "."));
  return null;
}

export type ImportRow = { line: number; date: Date; type: TxType; category: string | null; description: string; busitoId: number | null; busito: string; amount: number; vendor: string | null; invoiceNumber: string | null; deductible: boolean };

export type Problem = { field: string; cause: string };
// Fila rechazada, con el texto tal como venía en el archivo
export type InvalidRow = { line: number; date: string; description: string; amount: string; problems: Problem[] };

export function readRows(csv: string, busitos: { id: number; name: string }[], dayFirst: boolean) {
  const table = parseCsv(csv);
  const rows: ImportRow[] = [];
  const errors: string[] = [];
  const invalid: InvalidRow[] = [];
  const header = (table[0] ?? []).map(norm);
  const at = Object.fromEntries(COLUMNS.map((c) => [c, header.indexOf(c)])) as Record<(typeof COLUMNS)[number], number>;
  const missing = COLUMNS.filter((c) => at[c] < 0);
  if (missing.length) return { rows, invalid, errors: [`Faltan columnas: ${missing.join(", ")}. Usa la plantilla.`] };

  table.slice(1).forEach((cells, i) => {
    const line = i + 2;
    // Quita el apóstrofo que agrega la exportación para neutralizar fórmulas
    const clean = (v: string | undefined) => (v ?? "").trim().replace(/^'(?=[=+\-@])/, "");
    const get = (c: (typeof COLUMNS)[number]) => clean(cells[at[c]]);
    // Columnas opcionales: los archivos sin ellas siguen sirviendo
    const extra = (c: string) => clean(cells[header.indexOf(c)]).slice(0, 100);
    if (cells.every((c) => !c.trim()) || get("descripcion").startsWith("EJEMPLO")) return;

    const problems: Problem[] = [];
    const flaw = (field: string, cause: string) => problems.push({ field, cause });
    const date = parseDate(get("fecha"), dayFirst);
    if (!date) flaw("fecha", "fecha inválida (usa AAAA-MM-DD)");
    const type = normalizeType(get("tipo"));
    if (!type) flaw("tipo", "tipo debe ser INGRESO o GASTO");

    let category: string | null = null;
    if (get("categoria") && type) {
      const wanted = norm(get("categoria"));
      category = CATS[type].find((c) => norm(c.value) === wanted || norm(c.label) === wanted)?.value ?? null;
      if (!category) flaw("categoria", `categoría "${get("categoria")}" no existe para ${type}`);
    }

    const description = get("descripcion");
    if (description.length < 2 || description.length > 200) flaw("descripcion", "descripción de 2 a 200 caracteres");

    // Busito vacío: gasto general o ingreso de la empresa
    const matches = busitos.filter((b) => norm(b.name) === norm(get("busito")));
    if (get("busito") && matches.length !== 1) flaw("busito", matches.length ? `hay varios busitos llamados "${get("busito")}"` : `no existe el busito "${get("busito")}"`);

    const amount = parseMoney(get("monto"));
    if (amount === null) flaw("monto", "monto inválido");

    const flag = norm(extra("deducible"));
    if (!["", "si", "no"].includes(flag)) flaw("deducible", "deducible debe ser SI o NO");

    if (problems.length) {
      errors.push(`Fila ${line}: ${problems.map((p) => p.cause).join("; ")}`);
      invalid.push({ line, date: get("fecha"), description, amount: get("monto"), problems });
    } else rows.push({ line, date: date!, type: type!, category, description, busitoId: matches[0]?.id ?? null, busito: matches[0]?.name ?? "", amount: amount!, vendor: extra("proveedor") || null, invoiceNumber: extra("factura") || null, deductible: flag !== "no" });
  });

  if (rows.length + errors.length > MAX_ROWS) return { rows: [], invalid: [], errors: [`Máximo ${MAX_ROWS} filas por archivo`] };
  if (!rows.length && !errors.length) errors.push("El archivo no tiene movimientos");
  return { rows, invalid, errors };
}
