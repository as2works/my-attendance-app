/**
 * 予約帳パースの煙テスト（ブラウザ外）
 * Usage: node scripts/smoke-reservation-check.mjs [path-to-xlsm]
 */
import * as XLSX from 'xlsx';
import { readFileSync } from 'fs';

const path =
  process.argv[2] ||
  'g:/マイドライブ/KSS/予約帳と出勤簿/25-26 プライ予約帳.xlsm';

const DATE_SHEET_RE = /^(\d{4})年(\d{1,2})月(\d{1,2})日/;

function pad2(n) {
  return String(n).padStart(2, '0');
}
function parseDateSheetName(name) {
  const m = DATE_SHEET_RE.exec(String(name || '').trim());
  if (!m) return null;
  return `${m[1]}-${pad2(Number(m[2]))}-${pad2(Number(m[3]))}`;
}
function normalizePersonName(name) {
  return String(name || '')
    .replace(/[\u3000\s]+/g, '')
    .trim();
}
function findInstructorCol(headers) {
  for (const n of ['講師名', '指名']) {
    const i = headers.indexOf(n);
    if (i >= 0) return i;
  }
  return headers.findIndex((h) => h.includes('講師名') || h.includes('指名'));
}

const wb = XLSX.read(readFileSync(path), { type: 'buffer', cellDates: true });
let dateSheets = 0;
const rows = [];
for (const name of wb.SheetNames) {
  const date = parseDateSheetName(name);
  if (!date) continue;
  dateSheets++;
  const matrix = XLSX.utils.sheet_to_json(wb.Sheets[name], {
    header: 1,
    defval: null,
    raw: true,
  });
  const headers = (matrix[1] || []).map((c) => (c == null ? '' : String(c).trim()));
  const j = findInstructorCol(headers);
  if (j < 0) throw new Error(`instructor header missing on ${name}: ${headers.join('|')}`);
  for (let r = 2; r < matrix.length; r++) {
    const nom = matrix[r]?.[j];
    if (nom == null || String(nom).trim() === '') continue;
    rows.push({ date, instructorName: String(nom).trim() });
  }
}

const map = new Map();
for (const row of rows) {
  const nameKey = normalizePersonName(row.instructorName);
  const key = `${row.date}|${nameKey}`;
  if (!map.has(key)) {
    map.set(key, { date: row.date, name: row.instructorName, exp: '指系のいずれか' });
  }
}
const expected = [...map.values()];

console.log(
  JSON.stringify(
    {
      path,
      dateSheets,
      rawNomRows: rows.length,
      expected: expected.length,
      sampleExpected: expected.slice(0, 8),
      spaceNorm: normalizePersonName('鈴 木　慎司') === '鈴木慎司',
    },
    null,
    2
  )
);
