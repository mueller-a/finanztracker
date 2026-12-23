import { buildBudgetCsv } from './budgetCsv';

const categories = [
  { id: 'wohnen', label: 'Wohnen & Fixkosten' },
  { id: 'sonstiges', label: 'Sonstiges' },
];

test('Monat als CSV für deutsches Excel', () => {
  const csv = buildBudgetCsv([
    { type: 'expense', category: 'sonstiges', label: 'Geschenk; "Oma"', source: 'custom', amount: 50, share_percent: 100, note: '' },
    { type: 'income', label: 'Gehalt', source: 'salary', amount: '4200.5', share_percent: 100 },
    { type: 'expense', category: 'wohnen', label: 'Miete', source: 'custom', amount: 1500, share_percent: 50, paid_at: '2026-12-01T10:00:00Z', note: '=HYPERLINK()' },
  ], { month: 12, year: 2026, categories, sourceLabels: { salary: 'Gehalt', custom: 'Manuell' } });

  expect(csv.startsWith('﻿')).toBe(true);
  const lines = csv.slice(1).trimEnd().split('\r\n');
  expect(lines[0]).toBe('Monat;Typ;Kategorie;Bezeichnung;Quelle;Betrag (€);Anteil (%);Effektiver Betrag (€);Status;Bezahlt am;Notiz');
  expect(lines[1]).toBe('2026-12;Einnahme;;Gehalt;Gehalt;4200,50;100;4200,50;;;');
  expect(lines[2]).toBe("2026-12;Ausgabe;Wohnen & Fixkosten;Miete;Manuell;1500,00;50;750,00;Bezahlt;01.12.2026;'=HYPERLINK()");
  expect(lines[3]).toBe('2026-12;Ausgabe;Sonstiges;"Geschenk; ""Oma""";Manuell;50,00;100;50,00;Offen;;');
});
