import {
  paydayDate, budgetMonthOf, budgetPeriod, contractOccurrences, contractItemsForBudgetMonth,
  missingContractItems, copyableItems, buildBudgetForecast, phaseFor,
} from './budgetPeriods';

const ym = (year, month) => ({ year, month });

// ─── Gehaltseingang ──────────────────────────────────────────────────────────
describe('Gehaltseingang (25., sonst Bankarbeitstag davor)', () => {
  test('regulär am 25.', () => {
    expect(paydayDate(2027, 1)).toBe('2027-01-25'); // Montag
  });
  test('Samstag → Freitag', () => {
    expect(paydayDate(2027, 9)).toBe('2027-09-24');
  });
  test('Sonntag → Freitag', () => {
    expect(paydayDate(2027, 4)).toBe('2027-04-23');
  });
  test('Dezember: 25.12. Feiertag, 24.12. kein Bankarbeitstag', () => {
    expect(paydayDate(2026, 12)).toBe('2026-12-23'); // 25. Freitag
    expect(paydayDate(2027, 12)).toBe('2027-12-23'); // 25. Samstag
  });
  test('Karfreitag am 25.', () => {
    expect(paydayDate(2016, 3)).toBe('2016-03-24');
  });
});

// ─── Zuordnung zum Budgetmonat ───────────────────────────────────────────────
describe('Fälligkeit → Budgetmonat', () => {
  test('Gehalt Ende Dezember: Fälligkeit 01.01. gehört zum Budgetmonat Januar', () => {
    expect(budgetMonthOf('2027-01-01')).toEqual(ym(2027, 1));
    expect(budgetMonthOf('2028-01-01')).toEqual(ym(2028, 1));
  });
  test('Tag des Gehaltseingangs gehört schon zum nächsten Budgetmonat', () => {
    expect(budgetMonthOf('2026-12-23')).toEqual(ym(2027, 1));
    expect(budgetMonthOf('2027-01-25')).toEqual(ym(2027, 2));
  });
  test('Tag davor gehört noch zum laufenden Budgetmonat', () => {
    expect(budgetMonthOf('2026-12-22')).toEqual(ym(2026, 12));
    expect(budgetMonthOf('2027-01-24')).toEqual(ym(2027, 1));
  });
  test('24.12. nach vorgezogenem Gehalt am 23.12. zählt zum Januar', () => {
    expect(budgetMonthOf('2026-12-24')).toEqual(ym(2027, 1));
    expect(budgetMonthOf('2026-12-31')).toEqual(ym(2027, 1));
  });
  test('Hausrat am 26.01. fällt ins Februar-Budget', () => {
    expect(budgetMonthOf('2027-01-26')).toEqual(ym(2027, 2));
  });
  test('Zeitraum Budgetmonat Januar 2027', () => {
    expect(budgetPeriod(2027, 1)).toEqual({ start: '2026-12-23', end: '2027-01-24' });
  });
  test('Budgetperioden schließen lückenlos aneinander an', () => {
    for (let m = 1; m <= 12; m++) {
      const a = budgetPeriod(2027, m);
      const b = budgetPeriod(m === 12 ? 2028 : 2027, m === 12 ? 1 : m + 1);
      const next = new Date(Date.parse(a.end) + 86400000).toISOString().slice(0, 10);
      expect(b.start).toBe(next);
    }
  });
});

// ─── Verträge ────────────────────────────────────────────────────────────────
const ADAC      = { id: 'adac', name: 'ADAC Plus-Mitgliedschaft Familie', amount: 129, payment_interval: 'jährlich', due_day: 1, due_month: 1, budget_category: 'sonstiges', replaces_label: 'ADAC Plus-Mitgliedschaft Familie' };
const DAV       = { id: 'dav', name: 'Sektion Oberland DAV', amount: 121, payment_interval: 'jährlich', due_day: 6, due_month: 1, budget_category: 'sonstiges' };
const HAUSRAT   = { id: 'hr', name: 'Ammerländer Hausrat', amount: 106.99, payment_interval: 'jährlich', due_day: 26, due_month: 1, budget_category: 'versicherung' };
const ZAHN      = { id: 'zahn', name: 'Zahnzusatz', amount: 69.7, payment_interval: 'monatlich', due_day: 1, end_date: '2027-02-28', budget_category: 'versicherung' };
const VODAFONE  = { id: 'voda', name: 'Vodafone', amount: 44.99, payment_interval: 'monatlich', due_day: 15, end_date: '2027-02-18', budget_category: 'lifestyle', replaces_label: 'Vodafone Kabel Internet' };
const TELEKOM   = { id: 'tk', name: 'Telekom Glasfaser', amount: 9.99, payment_interval: 'monatlich', due_day: 1, start_date: '2027-02-01', new_amount: 45.95, new_amount_from: '2027-05-01', budget_category: 'lifestyle' };
const QUARTAL   = { id: 'q', name: 'Quartal', amount: 30, payment_interval: 'vierteljährlich', due_day: 10, due_month: 2 };
const HALBJAHR  = { id: 'h', name: 'Halbjahr', amount: 50, payment_interval: 'halbjährlich', due_day: 28, due_month: 11 };
const ALL = [ADAC, DAV, HAUSRAT, ZAHN, VODAFONE, TELEKOM];

describe('Vertragsfälligkeiten', () => {
  test('Abnahme 1: Januar 2028 enthält ADAC und Alpenverein jeweils genau einmal', () => {
    const items = contractItemsForBudgetMonth(ALL, 2028, 1);
    expect(items.filter((i) => i.source_id === 'adac')).toHaveLength(1);
    expect(items.filter((i) => i.source_id === 'dav')).toHaveLength(1);
    expect(items.find((i) => i.source_id === 'adac')).toMatchObject({ due_date: '2028-01-01', amount: 129, source: 'contract' });
    expect(items.find((i) => i.source_id === 'hr')).toBeUndefined(); // 26.01. → Februar
  });
  test('Hausrat erscheint im Februar', () => {
    expect(contractItemsForBudgetMonth(ALL, 2028, 2).map((i) => i.source_id)).toContain('hr');
  });
  test('Abnahme 3: März 2027 enthält weder Zahnzusatz noch Vodafone', () => {
    const ids = contractItemsForBudgetMonth(ALL, 2027, 3).map((i) => i.source_id);
    expect(ids).not.toContain('zahn');
    expect(ids).not.toContain('voda');
  });
  test('Februar 2027 enthält beide noch (Fälligkeit vor dem Vertragsende)', () => {
    const ids = contractItemsForBudgetMonth(ALL, 2027, 2).map((i) => i.source_id);
    expect(ids).toEqual(expect.arrayContaining(['zahn', 'voda']));
  });
  test('Fälligkeit nach dem Vertragsende entfällt', () => {
    const late = { ...VODAFONE, due_day: 20 };
    expect(contractItemsForBudgetMonth([late], 2027, 2)).toHaveLength(0);
  });
  test('Neuer Betrag gilt ab seinem Datum', () => {
    expect(contractItemsForBudgetMonth([TELEKOM], 2027, 4)[0].amount).toBe(9.99);
    expect(contractItemsForBudgetMonth([TELEKOM], 2027, 5)[0].amount).toBe(45.95);
  });
  test('Vor dem Beginn keine Fälligkeit', () => {
    expect(contractItemsForBudgetMonth([TELEKOM], 2027, 1)).toHaveLength(0);
  });
  test('Vierteljährlich ab Februar: Feb, Mai, Aug, Nov', () => {
    const dates = contractOccurrences(QUARTAL, '2027-01-01', '2027-12-31').map((o) => o.date);
    expect(dates).toEqual(['2027-02-10', '2027-05-10', '2027-08-10', '2027-11-10']);
  });
  test('Halbjährlich am 28.11.: Mai und November, November zählt zum Dezember-Budget', () => {
    const dates = contractOccurrences(HALBJAHR, '2027-01-01', '2027-12-31').map((o) => o.date);
    expect(dates).toEqual(['2027-05-28', '2027-11-28']);
    expect(contractItemsForBudgetMonth([HALBJAHR], 2027, 12)).toHaveLength(1);
  });
  test('Tag 31 in kurzen Monaten auf Monatsende gekürzt', () => {
    const c = { id: 'x', name: 'x', amount: 1, payment_interval: 'monatlich', due_day: 31 };
    expect(contractOccurrences(c, '2027-02-01', '2027-02-28')[0].date).toBe('2027-02-28');
  });
});

// ─── Kopieren und Abgleich ───────────────────────────────────────────────────
describe('Vormonat kopieren', () => {
  const prev = [
    { label: 'Miete', source: 'custom' },
    { label: 'Vodafone Kabel Internet', source: 'custom' },
    { label: 'ADAC Plus-Mitgliedschaft Familie', source: 'contract', source_id: 'adac', due_date: '2027-01-01' },
  ];
  test('Abnahme 2: übernimmt keine Vertragsposten und keine ersetzten Posten', () => {
    expect(copyableItems(prev, ALL).map((i) => i.label)).toEqual(['Miete']);
  });
  test('manuell gepflegter Posten mit ersetzter Bezeichnung zählt als vorhanden', () => {
    const cand = contractItemsForBudgetMonth(ALL, 2027, 1);
    const existing = [{ source: 'custom', label: 'ADAC Plus-Mitgliedschaft Familie' }];
    expect(missingContractItems(existing, cand).map((i) => i.source_id)).not.toContain('adac');
  });
  test('fehlende Vertragsposten werden über Vertrag + Fälligkeit erkannt', () => {
    const cand = contractItemsForBudgetMonth(ALL, 2028, 1);
    const existing = [{ source: 'contract', source_id: 'adac', due_date: '2028-01-01' }];
    const missing = missingContractItems(existing, cand).map((i) => i.source_id);
    expect(missing).not.toContain('adac');
    expect(missing).toContain('dav');
  });
});

// ─── Prognose ────────────────────────────────────────────────────────────────
describe('Prognose', () => {
  const lastCreated = [
    { label: 'Gehalt', type: 'income', amount: 5729.71, share_percent: 100 },
    { label: 'Miete', type: 'expense', amount: 1950, share_percent: 50 },
    { label: 'Sparen', type: 'expense', amount: 2100, share_percent: 100, category: 'sparen' },
    { label: 'Continentale Rentenversicherung', type: 'expense', amount: 200, share_percent: 100, category: 'sparen' },
    { label: 'Vodafone Kabel Internet', type: 'expense', amount: 44.99, share_percent: 100 },
  ];
  const phases = [{ label: 'Elternzeit', start_date: '2028-01-01', end_date: '2028-06-30', income: 1800, savings: 0 }];
  const rows = buildBudgetForecast({
    monthItems: { '2027-04': lastCreated }, contracts: ALL, phases,
    buffer: 500, savingsLabel: 'Sparen', from: ym(2027, 4), count: 24,
  });
  const jan28 = rows.find((r) => r.key === '2028-01');

  test('mindestens bis Dezember 2028', () => {
    expect(buildBudgetForecast({ monthItems: {}, contracts: [], phases: [], from: ym(2027, 1), count: 24 }).at(-1).key).toBe('2028-12');
  });
  test('Abnahme 4: Januar 2028 mit Elterngeld, beiden Jahresbeiträgen und Rest', () => {
    expect(jan28.phase).toBe('Elternzeit');
    expect(jan28.income).toBe(1800);
    expect(jan28.nonMonthly.map((x) => x.label)).toEqual(['ADAC Plus-Mitgliedschaft Familie', 'Sektion Oberland DAV']);
    expect(jan28.savings).toBe(0);
    // Fix: Miete 975 + Police 200 + Telekom 45,95; Vodafone ist ersetzt und beendet
    expect(jan28.fixed).toBe(1220.95);
    expect(jan28.rest).toBe(r2(1800 - 1220.95 - 250));
    expect(jan28.belowBuffer).toBe(true);
  });
  test('Policen laufen weiter, nur der Sparrate-Posten wird durch die Phase ersetzt', () => {
    expect(jan28.fixed).toBeGreaterThan(975 + 45.95); // Police 200 ist enthalten
  });
  test('ohne Phase: Werte aus dem letzten angelegten Monat', () => {
    const dec27 = rows.find((r) => r.key === '2027-12');
    expect(dec27.phase).toBeNull();
    expect(dec27.income).toBe(5729.71);
    expect(dec27.savings).toBe(2100);
  });
  test('angelegte Monate zeigen ihre echten Posten', () => {
    const apr = rows[0];
    expect(apr.isCreated).toBe(true);
    expect(apr.fixed).toBe(r2(975 + 200 + 44.99));
  });
  test('nach der Phase wieder Normalbetrieb', () => {
    expect(phaseFor(phases, 2028, 7)).toBeNull();
    expect(rows.find((r) => r.key === '2028-07').income).toBe(5729.71);
  });
});

function r2(n) { return Math.round(n * 100) / 100; }

// ─── Rücklage ────────────────────────────────────────────────────────────────
describe('Rücklage für Jahreskosten', () => {
  const { annualReserve } = require('./budgetPeriods');
  test('Summe der nicht monatlichen Verträge geteilt durch 12', () => {
    const haft = { id: 'hv', name: 'Haftpflicht', amount: 79.49, payment_interval: 'jährlich', due_day: 1, due_month: 3 };
    const res = annualReserve([...ALL, haft], '2026-12-23');
    expect(res.perYear).toBe(436.48); // 129 + 121 + 106,99 + 79,49
    expect(res.perMonth).toBe(36.37);
    expect(res.items.map((i) => i.id)).not.toContain('zahn'); // monatlich
  });
  test('vierteljährlich zählt 4×, Anteil und beendete Verträge berücksichtigt', () => {
    const res = annualReserve([
      { ...QUARTAL, share_percent: 50 },
      { ...ADAC, end_date: '2026-06-30' },
    ], '2026-12-23');
    expect(res.perYear).toBe(60);
    expect(res.perMonth).toBe(5);
  });
});
