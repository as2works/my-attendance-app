import React, { useMemo, useRef, useState } from 'react';
import { SystemConfig, User } from '../types';
import { db } from '../services/database';
import { getTodayKeyJst } from '../services/calendarTone';
import {
  aggregateExpectedNominations,
  reconcileNominations,
} from '../services/reconcileNominations';
import {
  ColumnMapping,
  extractReservationNominations,
  findInstructorColumnIndex,
  inspectReservationWorkbook,
  listHeaderOptions,
  ParsedWorkbookMeta,
  readWorkbookFromArrayBuffer,
} from '../services/reservationBookParse';
import { openReservationCheckReportTab } from '../services/reservationCheckReport';
import type { WorkBook } from 'xlsx';

type Props = {
  config: SystemConfig | null;
};

const ReservationBookCheckPanel: React.FC<Props> = ({ config }) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [wb, setWb] = useState<WorkBook | null>(null);
  const [meta, setMeta] = useState<ParsedWorkbookMeta | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const headerOptions = useMemo(() => (meta ? listHeaderOptions(meta) : []), [meta]);

  const selectedHeader = useMemo(() => {
    if (!mapping) return null;
    return headerOptions.find((h) => h.row === mapping.headerRow) || null;
  }, [mapping, headerOptions]);

  const resetFile = () => {
    setFileName(null);
    setWb(null);
    setMeta(null);
    setMapping(null);
    setError(null);
    setNotice(null);
    if (fileRef.current) fileRef.current.value = '';
  };

  const onFile = async (file: File | null) => {
    setError(null);
    setNotice(null);
    if (!file) {
      resetFile();
      return;
    }
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.xlsm') && !lower.endsWith('.xlsx')) {
      setError('.xlsm（または .xlsx）ファイルを選んでください');
      resetFile();
      return;
    }
    try {
      const buf = await file.arrayBuffer();
      const workbook = readWorkbookFromArrayBuffer(buf);
      const inspected = inspectReservationWorkbook(workbook);
      if (inspected.dateSheets.length === 0) {
        setError('日付シート（例: 2025年12月20日(土)）が見つかりません');
        resetFile();
        return;
      }
      setFileName(file.name);
      setWb(workbook);
      setMeta(inspected);
      setMapping(inspected.suggestedMapping);
      if (inspected.suggestedMapping) {
        setNotice(
          `列を自動検出: 講師名=列${inspected.suggestedMapping.nominationCol + 1}（${inspected.suggestedMapping.headerRow}行目）`
        );
      } else {
        setNotice(
          '「講師名」列を自動検出できませんでした。大見出しの「指名」ではなく、列見出し行の「講師名」を選んでください。'
        );
      }
    } catch (e) {
      console.error(e);
      setError('Excelの読み取りに失敗しました。ファイルが壊れていないか確認してください。');
      resetFile();
    }
  };

  const runCheck = async () => {
    if (!wb || !mapping || !config) {
      setError(!config ? '期間設定を読み込んでから実行してください' : 'ファイルと列の対応を確認してください');
      return;
    }
    if (mapping.nominationCol < 0) {
      setError('講師名列を選んでください');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const extracted = extractReservationNominations(wb, mapping);
      const expected = aggregateExpectedNominations(extracted.rows);
      const todayKey = getTodayKeyJst();
      const bookDates = new Set(extracted.bookDates);
      const scopedDates = extracted.bookDates.filter(
        (d) => d >= todayKey && d >= config.seasonStartDate && d <= config.seasonEndDate
      );
      const dateTo =
        scopedDates.length > 0
          ? scopedDates[scopedDates.length - 1]
          : todayKey < config.seasonEndDate
            ? config.seasonEndDate
            : todayKey;
      const dateFrom = todayKey > config.seasonStartDate ? todayKey : config.seasonStartDate;

      const users: User[] = await db.getUsers(undefined, { allGroups: true });
      const userIds = users.map((u) => u.id);
      const schedules =
        userIds.length === 0 || dateFrom > dateTo
          ? []
          : await db.getSchedulesForRange(userIds, dateFrom, dateTo, undefined, {
              allGroups: true,
            });

      const result = reconcileNominations({
        expected,
        bookDates,
        users,
        schedules,
        seasonStart: config.seasonStartDate,
        seasonEnd: config.seasonEndDate,
        todayKey,
      });

      const opened = openReservationCheckReportTab({
        fileName: fileName || '予約帳.xlsm',
        result,
      });
      if (!opened) {
        setError('新しいタブを開けませんでした。ポップアップブロックを解除して再実行してください。');
        return;
      }
      setNotice(
        `チェック完了: 要確認 ${result.mismatches.length} 件 / 一致 ${result.matchedCount} 件（結果を新しいタブで表示）`
      );
    } catch (e) {
      console.error(e);
      setError('チェック中にエラーが発生しました。通信状態を確認して再試行してください。');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto animate-in fade-in duration-500">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-6 space-y-5 max-w-3xl">
        <div>
          <h3 className="text-base sm:text-lg font-black text-slate-800 flex items-center gap-2">
            <i className="fas fa-book text-indigo-500"></i>
            予約帳チェック
          </h3>
          <p className="mt-2 text-xs sm:text-sm font-medium text-slate-500 leading-relaxed">
            プライ予約帳（.xlsm）の講師名と、アプリの「指／指AM／指PM」の有無を突合します（時間帯は見ません）。
            ファイルはサーバーに保存しません。結果は新しいタブに表示し、アプリへは書き込みません。
          </p>
        </div>

        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/80 p-4 space-y-3">
          <label className="block text-xs font-black text-slate-600">予約帳ファイル</label>
          <input
            ref={fileRef}
            type="file"
            accept=".xlsm,.xlsx,application/vnd.ms-excel.sheet.macroEnabled.12,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-600 file:px-3 file:py-2 file:text-xs file:font-bold file:text-white hover:file:bg-indigo-700"
            onChange={(e) => void onFile(e.target.files?.[0] || null)}
          />
          {fileName && (
            <p className="text-xs font-bold text-slate-700">
              選択中: {fileName}
              {meta ? `（日付シート ${meta.dateSheets.length} 枚）` : ''}
            </p>
          )}
        </div>

        {meta && (
          <div className="space-y-3 rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-black text-slate-700">列の対応</p>
            {meta.mappingNeeded || !mapping ? (
              <p className="text-[11px] font-medium text-amber-700">
                見出しから自動検出できなかったため、手動で選んでください。
              </p>
            ) : (
              <p className="text-[11px] font-medium text-emerald-700">
                列見出しの「講師名」を自動検出しました（大見出しの「指名」は使いません）。違う場合は下で変更できます。
              </p>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-bold text-slate-600">
                見出し行
                <select
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-800"
                  value={mapping?.headerRow ?? ''}
                  onChange={(e) => {
                    const row = Number(e.target.value);
                    const opt = headerOptions.find((h) => h.row === row);
                    if (!opt) return;
                    const nomIdx = findInstructorColumnIndex(opt.headers);
                    setMapping({
                      headerRow: row,
                      nominationCol: nomIdx >= 0 ? nomIdx : mapping?.nominationCol ?? -1,
                    });
                  }}
                >
                  <option value="" disabled>
                    選択…
                  </option>
                  {headerOptions.map((h) => (
                    <option key={h.row} value={h.row}>
                      {h.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs font-bold text-slate-600">
                講師名列
                <select
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-800"
                  value={mapping?.nominationCol ?? ''}
                  onChange={(e) =>
                    setMapping((prev) =>
                      prev
                        ? { ...prev, nominationCol: Number(e.target.value) }
                        : {
                            headerRow: headerOptions[0]?.row || 2,
                            nominationCol: Number(e.target.value),
                          }
                    )
                  }
                >
                  <option value="" disabled>
                    選択…
                  </option>
                  {(selectedHeader?.headers || []).map((h, i) => (
                    <option key={`n-${i}`} value={i} disabled={!h}>
                      {i + 1}列: {h || '（空）'}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy || !wb || !mapping || mapping.nominationCol < 0}
            onClick={() => void runCheck()}
            className="px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-black shadow-md disabled:bg-slate-300 disabled:shadow-none"
          >
            {busy ? 'チェック中…' : 'チェックして結果を開く'}
          </button>
          {fileName && (
            <button
              type="button"
              disabled={busy}
              onClick={resetFile}
              className="px-3 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-sm font-bold hover:bg-slate-50"
            >
              クリア
            </button>
          )}
        </div>

        {notice && <p className="text-xs font-bold text-emerald-700">{notice}</p>}
        {error && <p className="text-xs font-bold text-rose-600">{error}</p>}

        <ul className="text-[11px] sm:text-xs text-slate-500 space-y-1.5 list-disc list-inside font-medium">
          <li>対象は日本時間の当日以降で、予約帳に日付シートがある日だけです。</li>
          <li>
            講師名が入っている行が対象です（OP 含む）。アプリは指／指AM／指PM のいずれかがあれば一致です。
          </li>
          <li>
            アプリの指AM／指PM は「半日出勤＋指名」の意味であり、予約帳の午前／午後枠とは対応させません。
          </li>
          <li>修正は確認・消込から手動で行います（この機能では書き込みません）。</li>
        </ul>
      </div>
    </div>
  );
};

export default ReservationBookCheckPanel;
