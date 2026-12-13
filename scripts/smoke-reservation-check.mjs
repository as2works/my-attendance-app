/**
 * 予約帳パース＋突合の煙テスト（ブラウザ外）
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
function classifyReservationTime(raw) {
  if (raw == null) return 'any';
  const s = String(raw).trim();
  if (!s) return 'any';
  const compact = s.replace(/[\u3000\s]+/g, '');
  if (/^OP$/i.test(compact)) return 'skip';
  if (compact === '1日' || compact === '一日' || compact === '終日') return 'full';
  if (compact === 'AM' || compact === '午前') return 'am';
  if (compact === 'PM' || compact === '午後') return 'pm';
  return 'any';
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
  const j = headers.indexOf('指名');
  const t = headers.indexOf('時間');
  if (j < 0 || t < 0) throw new Error(`header missing on ${name}: ${headers.join('|')}`);
  for (let r = 2; r < matrix.length; r++) {
    const nom = matrix[r]?.[j];
    if (nom == null || String(nom).trim() === '') continue;
    const timeRaw = matrix[r]?.[t];
    const slot = classifyReservationTime(timeRaw);
    if (slot === 'skip') continue;
    rows.push({ date, instructorName: String(nom).trim(), slot, timeRaw });
  }
}

// aggregate
const map = new Map();
for (const row of rows) {
  const nameKey = normalizePersonName(row.instructorName);
  const key = `${row.date}|${nameKey}`;
  let a = map.get(key);
  if (!a) {
    a = { ...row, nameKey, hasFull: false, hasAm: false, hasPm: false, hasAny: false };
    map.set(key, a);
  }
  if (row.slot === 'full') a.hasFull = true;
  else if (row.slot === 'am') a.hasAm = true;
  else if (row.slot === 'pm') a.hasPm = true;
  else a.hasAny = true;
}
const expected = [];
for (const a of map.values()) {
  if (a.hasFull || (a.hasAm && a.hasPm)) expected.push({ ...a, exp: '指' });
  else if (a.hasAm) expected.push({ ...a, exp: '指AM' });
  else if (a.hasPm) expected.push({ ...a, exp: '指PM' });
  else if (a.hasAny) expected.push({ ...a, exp: 'any' });
}

console.log(
  JSON.stringify(
    {
      path,
      dateSheets,
      rawNomRows: rows.length,
      expected: expected.length,
      sampleExpected: expected.slice(0, 8).map((e) => ({
        date: e.date,
        name: e.instructorName,
        exp: e.exp,
      })),
      spaceNorm: normalizePersonName('鈴 木　慎司') === '鈴木慎司',
    },
    null,
    2
  )
);
