import * as XLSX from 'xlsx';
import {
  ReservationNomRow,
  classifyReservationTime,
} from './reconcileNominations';

const DATE_SHEET_RE = /^(\d{4})年(\d{1,2})月(\d{1,2})日/;

export type ColumnMapping = {
  /** 0-based column index */
  nominationCol: number;
  timeCol: number;
  /** 1-based header row */
  headerRow: number;
};

export type ParsedWorkbookMeta = {
  sheetNames: string[];
  dateSheets: { name: string; date: string }[];
  /** 代表日付シートの見出し候補 */
  headerCandidates: { row: number; headers: string[] }[];
  suggestedMapping: ColumnMapping | null;
  mappingNeeded: boolean;
};

export type ParseReservationBookResult = {
  rows: ReservationNomRow[];
  bookDates: string[];
  skippedSheets: string[];
  mapping: ColumnMapping;
};

function pad2(n: number) {
  return String(n).padStart(2, '0');
}

export function parseDateSheetName(name: string): string | null {
  const m = DATE_SHEET_RE.exec(String(name || '').trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (!y || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${y}-${pad2(mo)}-${pad2(d)}`;
}

function cellToString(v: unknown): string {
  if (v == null) return '';
  if (v instanceof Date) {
    return `${v.getFullYear()}-${pad2(v.getMonth() + 1)}-${pad2(v.getDate())}`;
  }
  return String(v).trim();
}

function sheetToMatrix(ws: XLSX.WorkSheet): unknown[][] {
  return XLSX.utils.sheet_to_json(ws, {
    header: 1,
    defval: null,
    raw: true,
  }) as unknown[][];
}

function findHeaderMapping(matrix: unknown[][]): {
  mapping: ColumnMapping | null;
  candidates: { row: number; headers: string[] }[];
} {
  const candidates: { row: number; headers: string[] }[] = [];
  let mapping: ColumnMapping | null = null;

  const scanRows = Math.min(matrix.length, 15);
  for (let r = 0; r < scanRows; r++) {
    const row = matrix[r] || [];
    const headers = row.map((c) => cellToString(c));
    if (headers.some((h) => h)) {
      candidates.push({ row: r + 1, headers });
    }
    const nomIdx = headers.findIndex((h) => h === '指名' || h.includes('指名'));
    const timeIdx = headers.findIndex((h) => h === '時間' || h === '時間帯' || h.includes('時間'));
    if (nomIdx >= 0 && timeIdx >= 0 && !mapping) {
      mapping = { nominationCol: nomIdx, timeCol: timeIdx, headerRow: r + 1 };
    } else if (nomIdx >= 0 && !mapping) {
      // 時間列が無い場合は後でマッピングUI。仮に -1
      mapping = null;
    }
  }
  return { mapping, candidates };
}

export function readWorkbookFromArrayBuffer(buf: ArrayBuffer): XLSX.WorkBook {
  return XLSX.read(buf, { type: 'array', cellDates: true });
}

/** ファイルを読み、列マッピングの要否と候補を返す（まだ行抽出しない） */
export function inspectReservationWorkbook(wb: XLSX.WorkBook): ParsedWorkbookMeta {
  const sheetNames = wb.SheetNames || [];
  const dateSheets: { name: string; date: string }[] = [];
  for (const name of sheetNames) {
    const date = parseDateSheetName(name);
    if (date) dateSheets.push({ name, date });
  }

  let headerCandidates: { row: number; headers: string[] }[] = [];
  let suggestedMapping: ColumnMapping | null = null;

  const sample = dateSheets[0] || null;
  if (sample) {
    const ws = wb.Sheets[sample.name];
    if (ws) {
      const matrix = sheetToMatrix(ws);
      const found = findHeaderMapping(matrix);
      headerCandidates = found.candidates;
      suggestedMapping = found.mapping;
    }
  }

  return {
    sheetNames,
    dateSheets,
    headerCandidates,
    suggestedMapping,
    mappingNeeded: !suggestedMapping,
  };
}

export function extractReservationNominations(
  wb: XLSX.WorkBook,
  mapping: ColumnMapping
): ParseReservationBookResult {
  const skippedSheets: string[] = [];
  const bookDates: string[] = [];
  const rows: ReservationNomRow[] = [];

  for (const name of wb.SheetNames || []) {
    const date = parseDateSheetName(name);
    if (!date) {
      skippedSheets.push(name);
      continue;
    }
    bookDates.push(date);
    const ws = wb.Sheets[name];
    if (!ws) continue;
    const matrix = sheetToMatrix(ws);
    const startRow = Math.max(0, mapping.headerRow); // headerRow is 1-based; data starts after
    for (let r = startRow; r < matrix.length; r++) {
      const row = matrix[r] || [];
      const instructor = cellToString(row[mapping.nominationCol]);
      if (!instructor) continue;
      const timeRaw = cellToString(row[mapping.timeCol]);
      const slot = classifyReservationTime(timeRaw || null);
      if (slot === 'skip') continue;
      rows.push({
        date,
        instructorName: instructor,
        timeRaw,
        slot,
        sheetName: name,
        rowNumber: r + 1,
      });
    }
  }

  return {
    rows,
    bookDates: [...new Set(bookDates)].sort(),
    skippedSheets,
    mapping,
  };
}

/** マッピングUI用: 代表シートの見出し行オプション */
export function listHeaderOptions(meta: ParsedWorkbookMeta): {
  row: number;
  label: string;
  headers: string[];
}[] {
  return meta.headerCandidates.map((c) => ({
    row: c.row,
    label: `${c.row}行目: ${c.headers.filter(Boolean).slice(0, 12).join(' / ')}`,
    headers: c.headers,
  }));
}
