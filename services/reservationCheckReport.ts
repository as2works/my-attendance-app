import { ReconcileResult, ReconcileMismatch } from './reconcileNominations';

function esc(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function kindLabel(kind: ReconcileMismatch['kind']): string {
  switch (kind) {
    case 'missing':
      return '未反映';
    case 'mismatch':
      return '不一致';
    case 'extra':
      return '余分な指';
    case 'unknown_name':
      return '氏名不一致';
    default:
      return kind;
  }
}

function kindClass(kind: ReconcileMismatch['kind']): string {
  switch (kind) {
    case 'missing':
      return 'missing';
    case 'mismatch':
      return 'mismatch';
    case 'extra':
      return 'extra';
    case 'unknown_name':
      return 'unknown';
    default:
      return '';
  }
}

export function buildReservationCheckReportHtml(params: {
  fileName: string;
  result: ReconcileResult;
  generatedAt?: Date;
}): string {
  const at = params.generatedAt || new Date();
  const atLabel = new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(at);

  const rows = params.result.mismatches
    .map(
      (m) => `<tr class="${kindClass(m.kind)}">
  <td>${esc(kindLabel(m.kind))}</td>
  <td>${esc(m.date)}</td>
  <td>${esc(m.instructorName)}${m.userName && m.userName !== m.instructorName ? ` <span class="muted">（${esc(m.userName)}）</span>` : ''}</td>
  <td>${esc(m.expectedLabel)}</td>
  <td>${esc(m.actualStatus)}</td>
  <td>${esc(m.detail)}</td>
</tr>`
    )
    .join('\n');

  const empty =
    params.result.mismatches.length === 0
      ? `<p class="ok">不整合はありません（対象 ${esc(String(params.result.expectedCount))} 件の指名期待と突合）。</p>`
      : '';

  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>予約帳チェック結果</title>
<style>
  :root { color-scheme: light; }
  body { font-family: "Segoe UI", "Hiragino Sans", "Noto Sans JP", sans-serif; margin: 24px; color: #0f172a; background: #f8fafc; }
  h1 { font-size: 1.35rem; margin: 0 0 8px; }
  .meta { color: #64748b; font-size: 0.875rem; margin-bottom: 20px; line-height: 1.6; }
  .stats { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 20px; }
  .stat { background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 14px; font-size: 0.875rem; }
  .stat strong { display: block; font-size: 1.25rem; margin-top: 2px; }
  .ok { background: #ecfdf5; border: 1px solid #a7f3d0; color: #065f46; padding: 14px 16px; border-radius: 10px; font-weight: 700; }
  table { width: 100%; border-collapse: collapse; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; font-size: 0.875rem; }
  th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid #f1f5f9; vertical-align: top; }
  th { background: #f1f5f9; font-size: 0.75rem; text-transform: none; letter-spacing: 0.02em; color: #475569; }
  tr.missing td:first-child { color: #b45309; font-weight: 800; }
  tr.mismatch td:first-child { color: #c2410c; font-weight: 800; }
  tr.extra td:first-child { color: #7c3aed; font-weight: 800; }
  tr.unknown td:first-child { color: #be123c; font-weight: 800; }
  .muted { color: #94a3b8; font-size: 0.8em; }
  .note { margin-top: 20px; font-size: 0.8rem; color: #64748b; line-height: 1.5; }
</style>
</head>
<body>
  <h1>予約帳チェック結果</h1>
  <div class="meta">
    ファイル: ${esc(params.fileName)}<br />
    作成: ${esc(atLabel)}（日本時間）<br />
    対象日の起点（当日）: ${esc(params.result.todayKey)}<br />
    この画面は保存されていません。閉じると消えます。
  </div>
  <div class="stats">
    <div class="stat">予約帳の対象日<strong>${esc(String(params.result.bookDateCount))}</strong></div>
    <div class="stat">指名期待<strong>${esc(String(params.result.expectedCount))}</strong></div>
    <div class="stat">一致<strong>${esc(String(params.result.matchedCount))}</strong></div>
    <div class="stat">要確認<strong>${esc(String(params.result.mismatches.length))}</strong></div>
  </div>
  ${empty}
  ${
    params.result.mismatches.length
      ? `<table>
  <thead>
    <tr>
      <th>区分</th>
      <th>日付</th>
      <th>指名講師</th>
      <th>期待</th>
      <th>アプリ</th>
      <th>内容</th>
    </tr>
  </thead>
  <tbody>
${rows}
  </tbody>
</table>`
      : ''
  }
  <p class="note">
    未反映は確認・消込から「指／指AM／指PM」のいずれかを付けてください（この画面からは変更しません）。
    予約帳の午前／午後とアプリの指AM／指PMは対応しません（指系のいずれかで一致）。
    余分な指は予約帳側の記載漏れか、アプリの付けすぎを確認してください。
  </p>
</body>
</html>`;
}

/** 突合結果を新しいブラウザタブで表示（サーバ送信なし） */
export function openReservationCheckReportTab(params: {
  fileName: string;
  result: ReconcileResult;
}): boolean {
  const html = buildReservationCheckReportHtml(params);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, '_blank');
  if (!win) {
    URL.revokeObjectURL(url);
    return false;
  }
  // 読み込み後に解放（タブ側は既に文書を保持）
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}
