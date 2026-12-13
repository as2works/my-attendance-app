import * as XLSX from 'xlsx';
import { ReservationNomRow } from './reconcileNominations';

const DATE_SHEET_RE = /^(\d{4})年(\d{1,2})月(\d{1,2})日/;

export type ColumnMapping = {
  /** 0-based column index（講師名／旧・指名） */
  nominationCol: number;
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

/**
 * 1行内の講師名列インデックス。
 * 大見出しの「指名」より列見出し「講師名」を優先。旧帳の列「指名」はフォールバック。
 */
export function findInstructorColumnIndex(headers: string[]): number {
  const instructorExact = headers.findIndex((h) => h === '講師名');
  if (instructorExact >= 0) return instructorExact;

  // 列見出しらしい行でのみ「指名」を列として採用（大見出し単独の「指名」を除外）
  if (looksLikeColumnHeaderRow(headers)) {
    const nomExact = headers.findIndex((h) => h === '指名');
    if (nomExact >= 0) return nomExact;
  }

  const instructorSoft = headers.findIndex((h) => h.includes('講師名'));
  if (instructorSoft >= 0) return instructorSoft;

  if (looksLikeColumnHeaderRow(headers)) {
    return headers.findIndex((h) => h.includes('指名') && h !== '指名');
  }
  return -1;
}

/** No / 時間 / 講師名 などが並ぶ「列見出し行」か（大見出し・データ行を除外） */
export function looksLikeColumnHeaderRow(headers: string[]): boolean {
  const nonempty = headers.map((h) => h.trim()).filter(Boolean);
  if (nonempty.length < 3) return false;
  const hasNo = nonempty.some((h) => /^no$/i.test(h) || h === 'Ｎｏ' || h === '番号');
  const hasInstructor = nonempty.some(
    (h) => h === '講師名' || h === '指名' || h.includes('講師名')
  );
  const hasField = nonempty.some(
    (h) => h === '時間' || h === 'レッスン' || h === '名前' || h === '人数' || h === 'レベル'
  );
  // 大見出しの単独「指名」や、氏名に No を含むデータ行を誤検出しない
  return (hasNo && (hasInstructor || hasField)) || (hasInstructor && hasField);
}

function findHeaderMapping(matrix: unknown[][]): {
  mapping: ColumnMapping | null;
  candidates: { row: number; headers: string[] }[];
} {
  const candidates: { row: number; headers: string[] }[] = [];
  const scanRows = Math.min(matrix.length, 15);
  const rows: { row1: number; headers: string[] }[] = [];

  for (let r = 0; r < scanRows; r++) {
    const row = matrix[r] || [];
    const headers = row.map((c) => cellToString(c));
    if (headers.some((h) => h)) {
      candidates.push({ row: r + 1, headers });
      rows.push({ row1: r + 1, headers });
    }
  }

  // 1) 全行から「講師名」完全一致を最優先（2行目の中見出しを拾う）
  for (const { row1, headers } of rows) {
    const i = headers.findIndex((h) => h === '講師名');
    if (i >= 0) {
      return { mapping: { nominationCol: i, headerRow: row1 }, candidates };
    }
  }

  // 2) 列見出しらしい行の「指名」（旧フォーマット）
  for (const { row1, headers } of rows) {
    if (!looksLikeColumnHeaderRow(headers)) continue;
    const i = headers.findIndex((h) => h === '指名');
    if (i >= 0) {
      return { mapping: { nominationCol: i, headerRow: row1 }, candidates };
    }
  }

  // 3) 「講師名」を含むセル
  for (const { row1, headers } of rows) {
    const i = headers.findIndex((h) => h.includes('講師名'));
    if (i >= 0) {
      return { mapping: { nominationCol: i, headerRow: row1 }, candidates };
    }
  }

  // 4) 列見出し行で「指名」を含む（大見出し単独は対象外）
  for (const { row1, headers } of rows) {
    if (!looksLikeColumnHeaderRow(headers)) continue;
    const i = findInstructorColumnIndex(headers);
    if (i >= 0) {
      return { mapping: { nominationCol: i, headerRow: row1 }, candidates };
    }
  }

  return { mapping: null, candidates };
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
      rows.push({
        date,
        instructorName: instructor,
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
