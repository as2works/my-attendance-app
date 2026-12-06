import { AttendanceStatus } from '../types';

/** プライベートレッスン指名（管理者のみ設定） */
export const NOMINATION_STATUSES = ['指', '指AM', '指PM'] as const;
export type NominationStatus = (typeof NOMINATION_STATUSES)[number];

const NOMINATION_SET = new Set<string>(NOMINATION_STATUSES);

/** メンバーが選べる出勤記号（指名は含まない） */
export const MEMBER_WORK_STATUSES = ['〇', '×', '△', 'AM', 'PM', '-'] as const;

/** 指名から戻すときに管理者が選べる記号 */
export const NOMINATION_REVERT_STATUSES = ['〇', '×', '△', 'AM', 'PM', '-'] as const;

export function isNominationStatus(
  status: string | null | undefined
): status is NominationStatus {
  return !!status && NOMINATION_SET.has(status);
}

/** 出勤人数の合計に含める（〇/AM/PM/指系） */
export function isWorkAttendanceStatus(status: string | null | undefined): boolean {
  return (
    status === '〇' ||
    status === 'AM' ||
    status === 'PM' ||
    isNominationStatus(status)
  );
}

export function formatNominationDateLabel(dateStr: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!m) return dateStr;
  return `${Number(m[2])}/${Number(m[3])}`;
}
