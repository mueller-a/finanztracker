import { currentTariff, nextTariff, buildYearClosingDraft } from './electricityCalc';

const t2026 = { id: 'a', valid_from: '2025-06-01', provider: 'Alt', base_price: 120, unit_price: 0.32,
  installments: [{ amount: 80, valid_from: '2025-06-01' }, { amount: 90, valid_from: '2026-07-01' }] };
const t2027 = { id: 'b', valid_from: '2027-01-01', provider: 'Neu', base_price: 100, unit_price: 0.28, installments: [] };

test('Folgetarif wird erst am Stichtag aktuell', () => {
  expect(currentTariff([t2027, t2026], '2026-11-23').id).toBe('a');
  expect(nextTariff([t2027, t2026], '2026-11-23').id).toBe('b');
  expect(currentTariff([t2027, t2026], '2027-01-01').id).toBe('b');
  expect(nextTariff([t2027, t2026], '2027-01-01')).toBeNull();
});

test('Entwurf für den Jahresabschluss', () => {
  const readings = [
    { date: '2025-12-31', value: 1000 },
    { date: '2026-06-15', value: 2500 },
    { date: '2027-01-01', value: 4200 },
    { date: '2027-02-01', value: 4500 },
  ];
  const d = buildYearClosingDraft(2026, readings, [t2027, t2026]);
  expect(d.period).toBe('2026');
  expect(d.anbieter).toBe('Alt');
  expect(d.verbrauch_kwh).toBe(3200);
  expect(d.period_start).toBe('2025-12-31');
  expect(d.period_end).toBe('2027-01-01');
  expect(d.monate).toBe('12');
  expect(d.abschlag).toBe(85); // 6 × 80 + 6 × 90 = 1020 / 12
  expect(d.labor_prices[0].price_per_kwh).toBe(0.32);
});
