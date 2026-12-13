import { User, Schedule, AttendanceStatus } from '../types';
import { isNominationStatus, NominationStatus } from './nominationStatus';
import { getTodayKeyJst } from './calendarTone';

/** 氏名比較用（全角・半角スペース除去） */
export function normalizePersonName(name: string): string {
  return String(name || '')
    .replace(/[\u3000\s]+/g, '')
    .trim();
}

export type TimeSlotKind = 'full' | 'am' | 'pm' | 'any' | 'skip';

/** 予約帳の「時間」セルを分類 */
export function classifyReservationTime(raw: unknown): TimeSlotKind {
  if (raw == null) return 'any';
  const s = String(raw).trim();
  if (!s) return 'any';
  const compact = s.replace(/[\u3000\s]+/g, '');
  if (/^OP$/i.test(compact) || compact === 'ワンポイント') return 'skip';
  if (compact === '1日' || compact === '一日' || compact === '終日') return 'full';
  if (compact === 'AM' || compact === '午前' || compact === 'ＡＭ') return 'am';
  if (compact === 'PM' || compact === '午後' || compact === 'ＰＭ') return 'pm';
  return 'any';
}

export type ReservationNomRow = {
  date: string; // YYYY-MM-DD
  instructorName: string;
  timeRaw: string;
  slot: TimeSlotKind;
  sheetName: string;
  rowNumber: number;
};

export type ExpectedNomination = {
  date: string;
  instructorName: string;
  nameKey: string;
  /** exact のとき必須。any のときは指系のいずれかで可 */
  match: 'exact' | 'any';
  expectedStatus?: NominationStatus;
  sourceSlots: TimeSlotKind[];
};

type Agg = {
  instructorName: string;
  nameKey: string;
  date: string;
  hasFull: boolean;
  hasAm: boolean;
  hasPm: boolean;
  hasAny: boolean;
  slots: TimeSlotKind[];
};

/** 同日・同講師で集約して期待ステータスを決める */
export function aggregateExpectedNominations(rows: ReservationNomRow[]): ExpectedNomination[] {
  const map = new Map<string, Agg>();
  for (const row of rows) {
    if (row.slot === 'skip') continue;
    const nameKey = normalizePersonName(row.instructorName);
    if (!nameKey) continue;
    const key = `${row.date}|${nameKey}`;
    let agg = map.get(key);
    if (!agg) {
      agg = {
        instructorName: row.instructorName.trim(),
        nameKey,
        date: row.date,
        hasFull: false,
        hasAm: false,
        hasPm: false,
        hasAny: false,
        slots: [],
      };
      map.set(key, agg);
    }
    agg.slots.push(row.slot);
    if (row.slot === 'full') agg.hasFull = true;
    else if (row.slot === 'am') agg.hasAm = true;
    else if (row.slot === 'pm') agg.hasPm = true;
    else agg.hasAny = true;
  }

  const out: ExpectedNomination[] = [];
  for (const agg of map.values()) {
    if (agg.hasFull || (agg.hasAm && agg.hasPm)) {
      out.push({
        date: agg.date,
        instructorName: agg.instructorName,
        nameKey: agg.nameKey,
        match: 'exact',
        expectedStatus: '指',
        sourceSlots: agg.slots,
      });
      continue;
    }
    if (agg.hasAm) {
      out.push({
        date: agg.date,
        instructorName: agg.instructorName,
        nameKey: agg.nameKey,
        match: 'exact',
        expectedStatus: '指AM',
        sourceSlots: agg.slots,
      });
      continue;
    }
    if (agg.hasPm) {
      out.push({
        date: agg.date,
        instructorName: agg.instructorName,
        nameKey: agg.nameKey,
        match: 'exact',
        expectedStatus: '指PM',
        sourceSlots: agg.slots,
      });
      continue;
    }
    if (agg.hasAny) {
      out.push({
        date: agg.date,
        instructorName: agg.instructorName,
        nameKey: agg.nameKey,
        match: 'any',
        sourceSlots: agg.slots,
      });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.nameKey.localeCompare(b.nameKey));
}

export type ReconcileMismatch = {
  kind: 'missing' | 'mismatch' | 'extra' | 'unknown_name';
  date: string;
  instructorName: string;
  userId?: string;
  userName?: string;
  expectedLabel: string;
  actualStatus: string;
  detail: string;
};

export type ReconcileResult = {
  todayKey: string;
  bookDateCount: number;
  expectedCount: number;
  mismatches: ReconcileMismatch[];
  matchedCount: number;
};

function expectedLabelOf(e: ExpectedNomination): string {
  if (e.match === 'any') return '指系のいずれか';
  return e.expectedStatus || '指';
}

function satisfies(e: ExpectedNomination, status: string): boolean {
  if (e.match === 'any') return isNominationStatus(status);
  return status === e.expectedStatus;
}

/**
 * 予約帳期待値とアプリ予定を両方向突合。
 * 対象日: JST当日以降かつ予約帳に日付シートがある日のみ。
 */
export function reconcileNominations(params: {
  expected: ExpectedNomination[];
  bookDates: Set<string>;
  users: User[];
  schedules: Schedule[];
  seasonStart: string;
  seasonEnd: string;
  todayKey?: string;
}): ReconcileResult {
  const todayKey = params.todayKey || getTodayKeyJst();
  const { seasonStart, seasonEnd, bookDates } = params;

  const inScope = (date: string) =>
    date >= todayKey &&
    date >= seasonStart &&
    date <= seasonEnd &&
    bookDates.has(date);

  const usersByName = new Map<string, User[]>();
  for (const u of params.users) {
    const key = normalizePersonName(u.name);
    if (!key) continue;
    const list = usersByName.get(key) || [];
    list.push(u);
    usersByName.set(key, list);
  }

  const statusByUserDate = new Map<string, string>();
  for (const s of params.schedules) {
    statusByUserDate.set(`${s.userId}|${s.date}`, s.status);
  }

  const scopedExpected = params.expected.filter((e) => inScope(e.date));
  const mismatches: ReconcileMismatch[] = [];
  let matchedCount = 0;

  /** アプリ側「余分」判定用: この日・この userId は予約帳でカバー済み */
  const coveredAppKeys = new Set<string>();

  for (const e of scopedExpected) {
    const candidates = usersByName.get(e.nameKey) || [];
    if (candidates.length === 0) {
      mismatches.push({
        kind: 'unknown_name',
        date: e.date,
        instructorName: e.instructorName,
        expectedLabel: expectedLabelOf(e),
        actualStatus: '（名簿なし）',
        detail: '予約帳の指名が利用者名簿と一致しません',
      });
      continue;
    }
    if (candidates.length > 1) {
      mismatches.push({
        kind: 'unknown_name',
        date: e.date,
        instructorName: e.instructorName,
        expectedLabel: expectedLabelOf(e),
        actualStatus: '（同姓同名）',
        detail: `名簿に同名が${candidates.length}人います。氏名を一意にしてください`,
      });
      continue;
    }
    const u = candidates[0];
    const actual = statusByUserDate.get(`${u.id}|${e.date}`) || '-';
    coveredAppKeys.add(`${u.id}|${e.date}`);
    if (satisfies(e, actual)) {
      matchedCount += 1;
    } else {
      mismatches.push({
        kind: actual === '-' || !isNominationStatus(actual) ? 'missing' : 'mismatch',
        date: e.date,
        instructorName: e.instructorName,
        userId: u.id,
        userName: u.name,
        expectedLabel: expectedLabelOf(e),
        actualStatus: actual === '-' ? '未入力' : actual,
        detail:
          actual === '-' || !isNominationStatus(actual)
            ? '予約帳にある指名がアプリに未反映です'
            : `期待「${expectedLabelOf(e)}」に対しアプリは「${actual}」です`,
      });
    }
  }

  // 余分な指: 予約帳日付シートがある当日以降で、アプリが指なのに期待に無い
  for (const s of params.schedules) {
    if (!inScope(s.date)) continue;
    if (!isNominationStatus(s.status)) continue;
    if (coveredAppKeys.has(`${s.userId}|${s.date}`)) continue;
    const user = params.users.find((u) => u.id === s.userId);
    const name = user?.name || s.userId;
    // 期待側に同日・同名キーが無いこと再確認
    const nameKey = normalizePersonName(name);
    const hasExpected = scopedExpected.some(
      (e) => e.date === s.date && e.nameKey === nameKey
    );
    if (hasExpected) continue;
    mismatches.push({
      kind: 'extra',
      date: s.date,
      instructorName: name,
      userId: s.userId,
      userName: user?.name,
      expectedLabel: '（予約帳に指名なし）',
      actualStatus: s.status,
      detail: 'アプリは指名ですが、予約帳（当日以降・当該日）に該当指名がありません',
    });
  }

  mismatches.sort((a, b) => a.date.localeCompare(b.date) || a.instructorName.localeCompare(b.instructorName));

  return {
    todayKey,
    bookDateCount: [...bookDates].filter((d) => inScope(d)).length,
    expectedCount: scopedExpected.length,
    mismatches,
    matchedCount,
  };
}

export function formatStatusForReport(status: AttendanceStatus | string): string {
  if (status === '-' || !status) return '未入力';
  return status;
}
