/**
 * CSV-Export eines Budget-Monats.
 *
 * Format für deutsches Excel/Numbers: Semikolon als Trenner, Dezimalkomma,
 * UTF-8 mit BOM (sonst zeigt Excel Umlaute falsch an), CRLF-Zeilenenden.
 * Reihenfolge: Einnahmen zuerst, danach Ausgaben in Kategorie-Reihenfolge,
 * innerhalb davon wie in der Oberfläche (sort_order).
 */

const HEADER = [
  'Monat', 'Typ', 'Kategorie', 'Bezeichnung', 'Quelle',
  'Betrag (€)', 'Anteil (%)', 'Effektiver Betrag (€)', 'Status', 'Bezahlt am', 'Notiz',
];

function num(v) {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n.toFixed(2).replace('.', ',') : '';
}

function pct(v) {
  const n = parseFloat(v);
  return Number.isFinite(n) ? String(n).replace('.', ',') : '';
}

// Text-Felder escapen. Führende =, +, -, @ werden mit ' entschärft, damit
// Excel eine Bezeichnung nicht als Formel ausführt (CSV-Injection).
function text(v) {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function isoDate(v) {
  if (!v) return '';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '';
  const p2 = (n) => String(n).padStart(2, '0');
  return `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()}`;
}

/**
 * @param {Array} items        Budget-Einträge eines Monats
 * @param {object} opts
 * @param {number} opts.month  1–12
 * @param {number} opts.year
 * @param {Array<{id,label}>} opts.categories  Ausgabe-Kategorien in Anzeige-Reihenfolge
 * @param {object} opts.sourceLabels           { source: label }
 * @returns {string} CSV inkl. BOM
 */
export function buildBudgetCsv(items, { month, year, categories, sourceLabels = {} }) {
  const monthLabel = `${year}-${String(month).padStart(2, '0')}`;
  const catOrder   = Object.fromEntries(categories.map((c, i) => [c.id, i]));
  const catLabel   = Object.fromEntries(categories.map((c) => [c.id, c.label]));
  const fallback   = categories.length;

  const income   = items.filter((i) => i.type === 'income');
  const expenses = items
    .filter((i) => i.type !== 'income')
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) =>
      (catOrder[a.item.category ?? 'sonstiges'] ?? fallback) - (catOrder[b.item.category ?? 'sonstiges'] ?? fallback)
      || a.idx - b.idx)
    .map(({ item }) => item);

  const row = (item) => {
    const isIncome = item.type === 'income';
    const amt   = parseFloat(item.amount);
    const share = parseFloat(item.share_percent);
    const eff   = Number.isFinite(amt) && Number.isFinite(share) ? amt * share / 100 : '';
    return [
      monthLabel,
      isIncome ? 'Einnahme' : 'Ausgabe',
      text(isIncome ? '' : (catLabel[item.category ?? 'sonstiges'] ?? item.category ?? '')),
      text(item.label),
      text(sourceLabels[item.source] ?? item.source ?? ''),
      num(item.amount),
      pct(item.share_percent),
      num(eff),
      // Abhak-Status wie in der Oberfläche: nur Ausgaben haben einen Haken.
      isIncome ? '' : (item.paid_at ? 'Bezahlt' : 'Offen'),
      isIncome ? '' : isoDate(item.paid_at),
      text(item.note),
    ].join(';');
  };

  const lines = [HEADER.join(';'), ...income.map(row), ...expenses.map(row)];
  return '﻿' + lines.join('\r\n') + '\r\n';
}

/** Löst den Download im Browser aus. */
export function downloadCsv(csv, filename) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
