/**
 * 確認・消込テーブルの行・列クロスヘア（DOM class のみ、React 再描画なし）
 */

export type OverviewCrosshairState = {
  col: string | null;
  colEls: HTMLElement[];
  row: HTMLTableRowElement | null;
};

export function createOverviewCrosshairState(): OverviewCrosshairState {
  return { col: null, colEls: [], row: null };
}

function clearCol(state: OverviewCrosshairState) {
  for (const el of state.colEls) el.classList.remove('kss-crosshair-col');
  state.colEls = [];
  state.col = null;
}

function clearRow(state: OverviewCrosshairState) {
  state.row?.classList.remove('kss-crosshair-row');
  state.row = null;
}

export function clearOverviewCrosshair(state: OverviewCrosshairState) {
  clearCol(state);
  clearRow(state);
}

/** 日付列キーをハイライト。同じ列なら何もしない */
export function setOverviewCrosshairCol(
  state: OverviewCrosshairState,
  table: HTMLTableElement,
  col: string | null
) {
  if (col === state.col) return;
  clearCol(state);
  if (!col) return;
  state.col = col;
  state.colEls = Array.from(
    table.querySelectorAll(`[data-col="${CSS.escape(col)}"]`)
  ) as HTMLElement[];
  for (const el of state.colEls) el.classList.add('kss-crosshair-col');
}

/** tbody の行をハイライト（氏名列の sticky 背景用） */
export function setOverviewCrosshairRow(
  state: OverviewCrosshairState,
  row: HTMLTableRowElement | null
) {
  if (row === state.row) return;
  clearRow(state);
  if (!row || row.parentElement?.tagName !== 'TBODY') return;
  state.row = row;
  row.classList.add('kss-crosshair-row');
}

function isFinePointerHover(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches
  );
}

/**
 * pointerover 用。data-col があれば列、tbody の tr なら行を更新。
 * 固定列（氏名など）の上では列ハイライトを消す。
 */
export function syncOverviewCrosshairFromEvent(
  state: OverviewCrosshairState,
  table: HTMLTableElement,
  target: EventTarget | null
) {
  if (!isFinePointerHover()) {
    clearOverviewCrosshair(state);
    return;
  }
  if (!(target instanceof Element) || !table.contains(target)) {
    clearOverviewCrosshair(state);
    return;
  }
  const colEl = target.closest('[data-col]');
  const col =
    colEl && table.contains(colEl) ? colEl.getAttribute('data-col') : null;
  setOverviewCrosshairCol(state, table, col);

  const tr = target.closest('tr');
  if (tr && table.contains(tr) && tr.parentElement?.tagName === 'TBODY') {
    setOverviewCrosshairRow(state, tr);
  } else {
    setOverviewCrosshairRow(state, null);
  }
}
