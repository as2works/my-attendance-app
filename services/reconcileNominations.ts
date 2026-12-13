import { User, Schedule, AttendanceStatus } from '../types';
import { isNominationStatus } from './nominationStatus';
import { getTodayKeyJst } from './calendarTone';

/** 氏名比較用（全角・半角スペース除去） */
export function normalizePersonName(name: string): string {
  return String(name || '')
    .replace(/[\u3000\s]+/g, '')
    .trim();
}

export type ReservationNomRow = {
  date: string; // YYYY-MM-DD
  instructorName: string;
  sheetName: string;
  rowNumber: number;
};

export type ExpectedNomination = {
  date: string;
  instructorName: string;
  nameKey: string;
};

/** 同日・同講師を1件にまとめ、期待は「指系のいずれか」 */
export function aggregateExpectedNominations(rows: ReservationNomRow[]): ExpectedNomination[] {
  const map = new Map<string, ExpectedNomination>();
  for (const row of rows) {
    const nameKey = normalizePersonName(row.instructorName);
    if (!nameKey) continue;
    const key = `${row.date}|${nameKey}`;
    if (map.has(key)) continue;
    map.set(key, {
      date: row.date,
      instructorName: row.instructorName.trim(),
      nameKey,
    });
  }
  return [...map.values()].sort(
    (a, b) => a.date.localeCompare(b.date) || a.nameKey.localeCompare(b.nameKey)
  );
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

const EXPECTED_LABEL = '指系のいずれか';

function satisfiesNomination(status: string): boolean {
  return isNominationStatus(status);
}

/**
 * 予約帳期待値とアプリ予定を両方向突合。
 * 対象日: JST当日以降かつ予約帳に日付シートがある日のみ。
 * 予約帳に講師名があれば、アプリは 指 / 指AM / 指PM のいずれかで一致。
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
        expectedLabel: EXPECTED_LABEL,
        actualStatus: '（名簿なし）',
        detail: '予約帳の講師名が利用者名簿と一致しません',
      });
      continue;
    }
    if (candidates.length > 1) {
      mismatches.push({
        kind: 'unknown_name',
        date: e.date,
        instructorName: e.instructorName,
        expectedLabel: EXPECTED_LABEL,
        actualStatus: '（同姓同名）',
        detail: `名簿に同名が${candidates.length}人います。氏名を一意にしてください`,
      });
      continue;
    }
    const u = candidates[0];
    const actual = statusByUserDate.get(`${u.id}|${e.date}`) || '-';
    coveredAppKeys.add(`${u.id}|${e.date}`);
    if (satisfiesNomination(actual)) {
      matchedCount += 1;
    } else {
      mismatches.push({
        kind: 'missing',
        date: e.date,
        instructorName: e.instructorName,
        userId: u.id,
        userName: u.name,
        expectedLabel: EXPECTED_LABEL,
        actualStatus: actual === '-' ? '未入力' : actual,
        detail: '予約帳にある指名がアプリに未反映です（指／指AM／指PMのいずれかが必要）',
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
      expectedLabel: '（予約帳に講師名なし）',
      actualStatus: s.status,
      detail: 'アプリは指名ですが、予約帳（当日以降・当該日）に該当講師名がありません',
    });
  }

  mismatches.sort(
    (a, b) => a.date.localeCompare(b.date) || a.instructorName.localeCompare(b.instructorName)
  );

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
