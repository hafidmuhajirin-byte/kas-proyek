import type { MaterialObservation } from "@/lib/material-reference/analyze";

export type ParsedMaterialFile = {
  observations: MaterialObservation[];
  columns: { name: string; unit?: string; qty?: string; price?: string; total?: string; date?: string };
  rowCount: number;
  skipped: number;
};

type Cell = string | number | Date | null;

/** Parser CSV sederhana dengan kutip ganda; pemisah dideteksi dari baris awal. */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, "");
  const head = clean.split(/\r?\n/).slice(0, 5).join("\n");
  const delim = [";", "\t", ","]
    .map((d) => ({ d, n: head.split(d).length }))
    .sort((a, b) => b.n - a.n)[0]!.d;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i]!;
    if (quoted) {
      if (c === '"' && clean[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field === "") quoted = true;
    else if (c === delim) {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && clean[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((v) => v.trim()));
}

/** Angka format Indonesia/Inggris: "Rp 1.250.000", "1,250,000", "1,5", "2.5". */
export function parseLooseNumber(v: Cell): number | null {
  if (v == null || v instanceof Date) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  let s = v.replace(/rp\.?/i, "").replace(/\s/g, "").replace(/[^\d.,-]/g, "");
  if (!s || !/\d/.test(s)) return null;
  const lastDot = s.lastIndexOf(".");
  const lastComma = s.lastIndexOf(",");
  if (lastDot >= 0 && lastComma >= 0) {
    const decimal = lastDot > lastComma ? "." : ",";
    const thousand = decimal === "." ? "," : ".";
    s = s.split(thousand).join("").replace(decimal, ".");
  } else if (lastComma >= 0) {
    s = /^-?\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
  } else if (lastDot >= 0) {
    if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function iso(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7,
  agu: 8, agt: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12,
};

export function parseLooseDate(v: Cell): string | null {
  if (v == null || v === "") return null;
  if (v instanceof Date) return iso(v.getFullYear(), v.getMonth() + 1, v.getDate());
  if (typeof v === "number") {
    if (v > 30_000 && v < 80_000) {
      const d = new Date(Date.UTC(1899, 11, 30) + v * 86_400_000);
      return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    }
    return null;
  }
  const s = v.trim();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
  if (m) return iso(+m[1]!, +m[2]!, +m[3]!);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/.exec(s);
  if (m) return iso(+m[3]!, +m[2]!, +m[1]!);
  m = /^(\d{1,2})\s+([a-z]{3})[a-z]*\.?\s+(\d{2,4})/i.exec(s);
  if (m && MONTHS[m[2]!.toLowerCase()]) return iso(+m[3]!, MONTHS[m[2]!.toLowerCase()]!, +m[1]!);
  return null;
}

const COLUMN_PATTERNS: Record<keyof ParsedMaterialFile["columns"], RegExp> = {
  name: /^(nama( barang| material| bahan| item)?|material|bahan( bangunan)?|barang|uraian|item|deskripsi|keterangan|description)$/,
  unit: /^(satuan|sat|unit|uom)$/,
  qty: /^(vol(ume)?|qty|kuantitas|banyak(nya)?|jml|jumlah barang|jumlah unit|kuantum)$/,
  price: /^(harga( satuan| per satuan| unit|\/sat(uan)?)?|price|unit price|hrg( sat)?)$/,
  total: /^(total( harga)?|jumlah( harga)?|subtotal|nilai|nominal|amount)$/,
  date: /^(tanggal|tgl|date|tanggal nota|tgl nota)$/,
};

function normHeader(v: Cell): string {
  return String(v ?? "")
    .toLowerCase()
    .replace(/\(.*?\)|rp\.?/g, "")
    .replace(/[_:]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function detectHeader(rows: Cell[][]) {
  for (let r = 0; r < Math.min(rows.length, 15); r++) {
    const headers = rows[r]!.map(normHeader);
    const idx: Partial<Record<keyof ParsedMaterialFile["columns"], number>> = {};
    for (const [col, re] of Object.entries(COLUMN_PATTERNS) as [keyof ParsedMaterialFile["columns"], RegExp][]) {
      const i = headers.findIndex((h, hi) => re.test(h) && !Object.values(idx).includes(hi));
      if (i >= 0) idx[col] = i;
    }
    if (idx.name != null && (idx.unit != null || idx.price != null || idx.qty != null)) {
      return { row: r, idx, labels: rows[r]!.map((v) => String(v ?? "").trim()) };
    }
  }
  return null;
}

export function observationsFromRows(rows: Cell[][]): ParsedMaterialFile {
  const header = detectHeader(rows);
  if (!header) {
    throw new Error(
      "Kolom tidak dikenali. Pastikan ada judul kolom seperti Nama/Material, Satuan, Volume, Harga.",
    );
  }
  const { idx, labels } = header;
  const get = (row: Cell[], i: number | undefined) => (i == null ? null : (row[i] ?? null));
  const observations: MaterialObservation[] = [];
  let skipped = 0;
  for (const row of rows.slice(header.row + 1)) {
    const name = String(get(row, idx.name) ?? "").trim();
    if (!name || /^(total|jumlah|subtotal|grand total)\b/i.test(name)) {
      skipped++;
      continue;
    }
    const qty = parseLooseNumber(get(row, idx.qty));
    let price = parseLooseNumber(get(row, idx.price));
    const total = parseLooseNumber(get(row, idx.total));
    if ((!price || price <= 0) && total && qty && qty > 0) price = Math.round(total / qty);
    observations.push({
      name,
      unit: String(get(row, idx.unit) ?? "").trim() || null,
      qty: qty && qty > 0 ? qty : null,
      price: price && price > 0 ? Math.round(price) : null,
      date: parseLooseDate(get(row, idx.date)),
      projectId: null,
      isMaterialAlam: null,
      source: "CSV",
    });
  }
  const label = (i: number | undefined) => (i == null ? undefined : labels[i]);
  return {
    observations,
    columns: {
      name: label(idx.name)!,
      unit: label(idx.unit),
      qty: label(idx.qty),
      price: label(idx.price),
      total: label(idx.total),
      date: label(idx.date),
    },
    rowCount: rows.length - header.row - 1,
    skipped,
  };
}

function cellValue(v: unknown): Cell {
  if (v == null) return null;
  if (v instanceof Date || typeof v === "number" || typeof v === "string") return v;
  if (typeof v === "object") {
    const o = v as { result?: unknown; text?: unknown; richText?: { text: string }[] };
    if (o.result !== undefined) return cellValue(o.result);
    if (Array.isArray(o.richText)) return o.richText.map((t) => t.text).join("");
    if (typeof o.text === "string") return o.text;
  }
  return String(v);
}

export async function parseMaterialFile(
  fileName: string,
  buffer: ArrayBuffer,
): Promise<ParsedMaterialFile> {
  if (/\.xlsx$/i.test(fileName)) {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);
    let lastError: unknown = null;
    for (const ws of wb.worksheets) {
      const rows: Cell[][] = [];
      ws.eachRow({ includeEmpty: false }, (row) => {
        const values = row.values as unknown[];
        rows.push(values.slice(1).map(cellValue));
      });
      try {
        return observationsFromRows(rows);
      } catch (e) {
        lastError = e;
      }
    }
    throw lastError ?? new Error("File Excel kosong.");
  }
  if (/\.(csv|txt)$/i.test(fileName)) {
    return observationsFromRows(parseCsv(new TextDecoder("utf-8").decode(buffer)));
  }
  throw new Error("Format file harus CSV atau XLSX.");
}
