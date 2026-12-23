/**
 * Budgetperioden, Vertragsfälligkeiten und Prognose.
 *
 * Budgetmonat: beginnt mit dem Gehaltseingang. Das Gehalt kommt am
 * `payday` (Standard 25.) des Vormonats, bei Wochenende oder Feiertag am
 * Bankarbeitstag davor. Budgetmonat Januar 2027 = Gehaltseingang Dezember 2026
 * bis zum Tag vor dem Gehaltseingang Januar 2027.
 *
 * Alle Datumswerte sind ISO-Strings (YYYY-MM-DD). Gerechnet wird in UTC, damit
 * Zeitzone und Sommerzeit keine Tage verschieben.
 */

// ─── Datums-Helfer ───────────────────────────────────────────────────────────
const DAY = 24 * 60 * 60 * 1000;
const pad = (n) => String(n).padStart(2, '0');

export function iso(y, m, d) { return `${y}-${pad(m)}-${pad(d)}`; }
function toUtc(s) { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return Date.UTC(y, m - 1, d); }
function fromUtc(t) { const d = new Date(t); return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); }
function addDays(s, n) { return fromUtc(toUtc(s) + n * DAY); }
function daysInMonth(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
function ymOf(s) { return { year: Number(s.slice(0, 4)), month: Number(s.slice(5, 7)) }; }
export function shiftMonth(year, month, delta) {
  const idx = year * 12 + (month - 1) + delta;
  return { year: Math.floor(idx / 12), month: (idx % 12) + 1 };
}
const ymKey = (year, month) => year * 12 + (month - 1);

// ─── Bankarbeitstage ─────────────────────────────────────────────────────────
// Ostersonntag nach Gauß/Meeus.
function easterSunday(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(y, month, day);
}

// Bundesweite Feiertage plus 24.12. und 31.12. (an beiden Tagen buchen Banken
// in der Regel nicht). Landesfeiertage zählen nicht: Gehalt läuft über den
// bundesweiten Zahlungsverkehr.
const holidayCache = {};
function nonBankingDays(y) {
  if (holidayCache[y]) return holidayCache[y];
  const easter = easterSunday(y);
  holidayCache[y] = new Set([
    iso(y, 1, 1), iso(y, 5, 1), iso(y, 10, 3), iso(y, 12, 24), iso(y, 12, 25), iso(y, 12, 26), iso(y, 12, 31),
    addDays(easter, -2), addDays(easter, 1), addDays(easter, 39), addDays(easter, 50),
  ]);
  return holidayCache[y];
}

export function isBankingDay(s) {
  const wd = new Date(toUtc(s)).getUTCDay();
  return wd !== 0 && wd !== 6 && !nonBankingDays(Number(s.slice(0, 4))).has(s);
}

/** Tatsächlicher Gehaltseingang im Kalendermonat (vorgezogen auf Bankarbeitstag). */
export function paydayDate(year, month, payday = 25) {
  let d = iso(year, month, Math.min(payday, daysInMonth(year, month)));
  while (!isBankingDay(d)) d = addDays(d, -1);
  return d;
}

// ─── Budgetmonat ─────────────────────────────────────────────────────────────
/** Budgetmonat, zu dem ein Datum gehört. */
export function budgetMonthOf(date, payday = 25) {
  const { year, month } = ymOf(date);
  return date >= paydayDate(year, month, payday) ? shiftMonth(year, month, 1) : { year, month };
}

/** Zeitraum eines Budgetmonats: { start, end } (beide inklusive). */
export function budgetPeriod(year, month, payday = 25) {
  const prev = shiftMonth(year, month, -1);
  return {
    start: paydayDate(prev.year, prev.month, payday),
    end:   addDays(paydayDate(year, month, payday), -1),
  };
}

// ─── Vertragsfälligkeiten ────────────────────────────────────────────────────
export const INTERVAL_STEP = { monatlich: 1, vierteljährlich: 3, halbjährlich: 6, jährlich: 12 };

/** Betrag eines Vertrags an einem Fälligkeitsdatum (neuer Betrag ab Datum). */
export function contractAmountOn(contract, date) {
  if (contract.new_amount_from && contract.new_amount != null && date >= String(contract.new_amount_from).slice(0, 10)) {
    return Number(contract.new_amount);
  }
  return Number(contract.amount);
}

/**
 * Alle Fälligkeiten eines Vertrags im Zeitraum [from, to] (inklusive).
 * Eine Fälligkeit zählt nur, wenn sie nicht vor Beginn und nicht nach dem
 * Ende des Vertrags liegt.
 */
export function contractOccurrences(contract, from, to) {
  const step = INTERVAL_STEP[contract.payment_interval];
  if (!step) return [];
  const start = contract.start_date ? String(contract.start_date).slice(0, 10) : null;
  const end   = contract.end_date   ? String(contract.end_date).slice(0, 10)   : null;
  const out = [];
  const a = ymOf(from), b = ymOf(to);
  for (let k = ymKey(a.year, a.month); k <= ymKey(b.year, b.month); k++) {
    const year = Math.floor(k / 12), month = (k % 12) + 1;
    if (step > 1 && ((month - Number(contract.due_month)) % step + step) % step !== 0) continue;
    const date = iso(year, month, Math.min(Number(contract.due_day), daysInMonth(year, month)));
    if (date < from || date > to) continue;
    if (start && date < start) continue;
    if (end && date > end) continue;
    out.push({ date, amount: contractAmountOn(contract, date) });
  }
  return out;
}

function fmtDe(s) { return `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(0, 4)}`; }

/** Budgetposten (noch nicht gespeichert) für alle Fälligkeiten eines Budgetmonats. */
export function contractItemsForBudgetMonth(contracts, year, month, payday = 25) {
  const { start, end } = budgetPeriod(year, month, payday);
  const items = [];
  (contracts ?? []).forEach((c) => {
    contractOccurrences(c, start, end).forEach((o) => {
      items.push({
        label:         c.name,
        amount:        Math.round(o.amount * 100) / 100,
        share_percent: c.share_percent ?? 100,
        type:          'expense',
        source:        'contract',
        source_id:     c.id,
        due_date:      o.date,
        category:      c.budget_category || 'sonstiges',
        note:          `${c.payment_interval} · fällig ${fmtDe(o.date)}`,
        interval:      c.payment_interval,
        replaces_label: c.replaces_label || null,
      });
    });
  });
  return items.sort((x, y) => x.due_date.localeCompare(y.due_date));
}

/**
 * Vertragsposten, die im Monat noch fehlen. Abgedeckt ist eine Fälligkeit,
 * wenn es den Vertragsposten (Vertrag + Fälligkeit) schon gibt oder einen
 * manuell gepflegten Posten mit der Bezeichnung, die der Vertrag ersetzt.
 * So entstehen in bereits angelegten Monaten keine Dubletten.
 */
export function missingContractItems(existingItems, candidates) {
  const norm = (v) => (v || '').trim().toLowerCase();
  return candidates.filter((c) => !(existingItems ?? []).some((e) =>
    (e.source === 'contract' && e.source_id === c.source_id && String(e.due_date ?? '').slice(0, 10) === c.due_date)
    || (e.source !== 'contract' && c.replaces_label && norm(e.label) === norm(c.replaces_label))));
}

/** Bezeichnungen, die durch Verträge ersetzt sind (normalisiert). */
export function replacedLabels(contracts) {
  return new Set((contracts ?? [])
    .map((c) => (c.replaces_label || '').trim().toLowerCase())
    .filter(Boolean));
}

/**
 * Posten des Vormonats, die "Vormonat kopieren" übernehmen darf:
 * keine Vertragsposten und keine Posten, die ein Vertrag ersetzt.
 */
export function copyableItems(prevItems, contracts) {
  const replaced = replacedLabels(contracts);
  return (prevItems ?? []).filter((i) =>
    i.source !== 'contract' && !replaced.has((i.label || '').trim().toLowerCase()));
}

// ─── Prognose ────────────────────────────────────────────────────────────────
function eff(item) {
  const a = Number(item.amount), s = Number(item.share_percent ?? 100);
  return Number.isFinite(a) && Number.isFinite(s) ? (a * s) / 100 : 0;
}
const r2 = (n) => Math.round(n * 100) / 100;

/** Phase, die für einen Budgetmonat gilt (die zuletzt begonnene gewinnt). */
export function phaseFor(phases, year, month) {
  const k = ymKey(year, month);
  return [...(phases ?? [])]
    .filter((p) => {
      const s = ymOf(String(p.start_date));
      const e = p.end_date ? ymOf(String(p.end_date)) : null;
      return ymKey(s.year, s.month) <= k && (!e || k <= ymKey(e.year, e.month));
    })
    .sort((a, b) => String(b.start_date).localeCompare(String(a.start_date)))[0] ?? null;
}

/**
 * Prognose je Budgetmonat.
 *
 * Angelegte Monate: echte Posten. Nicht angelegte Monate: Posten des letzten
 * angelegten Monats davor (ohne Vertragsposten und ohne durch Verträge
 * ersetzte Posten) plus Fälligkeiten aus dem Register. Phasen ersetzen in
 * nicht angelegten Monaten die Einnahmen und den Sparrate-Posten.
 *
 * @param {object}   p
 * @param {object}   p.monthItems    { 'YYYY-MM': items[] } aller angelegten Monate
 * @param {Array}    p.contracts
 * @param {Array}    p.phases
 * @param {number}   p.payday
 * @param {number}   p.buffer
 * @param {string}   p.savingsLabel  Bezeichnung des Sparrate-Postens
 * @param {{year,month}} p.from      erster Budgetmonat
 * @param {number}   p.count         Anzahl Monate
 */
export function buildBudgetForecast({ monthItems, contracts, phases, payday = 25, buffer = 0, savingsLabel = 'Sparen', from, count }) {
  const byId = Object.fromEntries((contracts ?? []).map((c) => [c.id, c]));
  const savingsKey = (savingsLabel || '').trim().toLowerCase();
  const isSavings = (i) => i.type !== 'income' && (i.label || '').trim().toLowerCase() === savingsKey;
  const createdKeys = Object.keys(monthItems ?? {}).filter((k) => (monthItems[k] ?? []).length > 0).sort();
  const key = (y, m) => `${y}-${pad(m)}`;

  const rows = [];
  for (let n = 0; n < count; n++) {
    const { year, month } = shiftMonth(from.year, from.month, n);
    const k = key(year, month);
    const actual = monthItems?.[k];
    const isCreated = Array.isArray(actual) && actual.length > 0;

    let income = 0, savings = 0, fixed = 0;
    const nonMonthly = [];
    let phase = null;

    if (isCreated) {
      actual.forEach((i) => {
        if (i.type === 'income') { income += eff(i); return; }
        if (isSavings(i)) { savings += eff(i); return; }
        const c = i.source === 'contract' ? byId[i.source_id] : null;
        if (c && c.payment_interval !== 'monatlich') {
          nonMonthly.push({ label: i.label, amount: r2(eff(i)), due_date: i.due_date ?? null });
        } else {
          fixed += eff(i);
        }
      });
    } else {
      const templateKey = [...createdKeys].reverse().find((ck) => ck < k);
      const template = copyableItems(templateKey ? monthItems[templateKey] : [], contracts);
      let tIncome = 0, tSavings = 0;
      template.forEach((i) => {
        if (i.type === 'income') tIncome += eff(i);
        else if (isSavings(i)) tSavings += eff(i);
        else fixed += eff(i);
      });
      contractItemsForBudgetMonth(contracts, year, month, payday).forEach((ci) => {
        if (ci.interval === 'monatlich') fixed += eff(ci);
        else nonMonthly.push({ label: ci.label, amount: r2(eff(ci)), due_date: ci.due_date });
      });
      phase = phaseFor(phases, year, month);
      income  = phase?.income  != null ? Number(phase.income)  : tIncome;
      savings = phase?.savings != null ? Number(phase.savings) : tSavings;
    }

    const nonMonthlyTotal = nonMonthly.reduce((s, x) => s + x.amount, 0);
    const rest = income - fixed - nonMonthlyTotal - savings;
    rows.push({
      year, month, key: k, isCreated,
      phase: phase ? phase.label : null,
      income: r2(income), fixed: r2(fixed), nonMonthly, nonMonthlyTotal: r2(nonMonthlyTotal),
      savings: r2(savings), rest: r2(rest), belowBuffer: rest < Number(buffer || 0),
    });
  }
  return rows;
}

// ─── Rücklage für Jahreskosten ───────────────────────────────────────────────
const PER_YEAR = { vierteljährlich: 4, halbjährlich: 2, jährlich: 1 };

/**
 * Empfohlene monatliche Rücklage für nicht monatliche Verträge:
 * Summe der Jahreskosten (aktueller Betrag × Zahlungen pro Jahr) geteilt
 * durch 12. Beendete Verträge zählen nicht. Gerechnet mit deinem Anteil.
 */
export function annualReserve(contracts, today) {
  const items = (contracts ?? [])
    .filter((c) => PER_YEAR[c.payment_interval])
    .filter((c) => !c.end_date || String(c.end_date).slice(0, 10) >= today)
    .map((c) => {
      const perYear = (contractAmountOn(c, today) * (Number(c.share_percent ?? 100) / 100)) * PER_YEAR[c.payment_interval];
      return { id: c.id, name: c.name, interval: c.payment_interval, perYear: r2(perYear) };
    })
    .sort((a, b) => b.perYear - a.perYear);
  const perYear = r2(items.reduce((s, i) => s + i.perYear, 0));
  return { items, perYear, perMonth: r2(perYear / 12) };
}
