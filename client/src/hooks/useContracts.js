import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabaseClient';

/**
 * Vertragsregister ("Verträge & Mitgliedschaften"), Prognose-Phasen und die
 * Budget-Einstellungen (Gehaltstag, Puffer, Sparrate-Posten).
 * Fachlogik (Fälligkeiten, Budgetmonat, Prognose): utils/budgetPeriods.js.
 */

export const DEFAULT_BUDGET_SETTINGS = { budget_payday: 25, budget_buffer: 500, budget_savings_label: 'Sparen' };

const CONTRACT_FIELDS = [
  'name', 'kind', 'amount', 'share_percent', 'payment_interval', 'due_day', 'due_month',
  'start_date', 'end_date', 'new_amount', 'new_amount_from', 'notice_period_months',
  'next_cancellation_date', 'budget_category', 'replaces_label', 'note',
];

// Leere Strings aus Formularen → NULL, Zahlen als Number.
function toContractRow(form) {
  const row = {};
  CONTRACT_FIELDS.forEach((f) => {
    const v = form[f];
    row[f] = v === '' || v === undefined ? null : v;
  });
  ['amount', 'new_amount'].forEach((f) => { if (row[f] != null) row[f] = Number(row[f]); });
  ['share_percent', 'due_day', 'due_month', 'notice_period_months'].forEach((f) => { if (row[f] != null) row[f] = parseInt(row[f], 10); });
  if (row.payment_interval === 'monatlich') row.due_month = null;
  if (row.share_percent == null) row.share_percent = 100;
  if (row.note == null) row.note = '';
  if (row.budget_category == null) row.budget_category = 'sonstiges';
  return row;
}

/** Lädt Register, Phasen und Einstellungen in einem Rutsch (auch außerhalb von React nutzbar). */
export async function fetchContractContext() {
  const { data: { user } } = await supabase.auth.getUser();
  const [cRes, pRes, sRes] = await Promise.all([
    supabase.from('contracts').select('*').order('name'),
    supabase.from('budget_phases').select('*').order('start_date'),
    user
      ? supabase.from('user_module_settings')
          .select('budget_payday, budget_buffer, budget_savings_label')
          .eq('user_id', user.id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (cRes.error) throw new Error(cRes.error.message);
  if (pRes.error) throw new Error(pRes.error.message);
  if (sRes.error) throw new Error(sRes.error.message);
  return {
    contracts: cRes.data ?? [],
    phases:    pRes.data ?? [],
    settings:  { ...DEFAULT_BUDGET_SETTINGS, ...(sRes.data ?? {}) },
  };
}

export function useContracts() {
  const [contracts, setContracts] = useState([]);
  const [phases,    setPhases]    = useState([]);
  const [settings,  setSettings]  = useState(DEFAULT_BUDGET_SETTINGS);
  const [loading,   setLoading]   = useState(true);
  const [error,     setError]     = useState(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const ctx = await fetchContractContext();
      setContracts(ctx.contracts);
      setPhases(ctx.phases);
      setSettings(ctx.settings);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refetch(); }, [refetch]);

  const saveContract = useCallback(async (form, id) => {
    const row = { ...toContractRow(form), updated_at: new Date().toISOString() };
    const q = id
      ? supabase.from('contracts').update(row).eq('id', id).select().single()
      : supabase.from('contracts').insert(row).select().single();
    const { data, error: e } = await q;
    if (e) throw new Error(e.message);
    setContracts((prev) => [...prev.filter((c) => c.id !== data.id), data]
      .sort((a, b) => a.name.localeCompare(b.name, 'de')));
    return data;
  }, []);

  // Bereits angelegte Budgetposten bleiben erhalten (source_id zeigt dann ins Leere).
  const deleteContract = useCallback(async (id) => {
    const { error: e } = await supabase.from('contracts').delete().eq('id', id);
    if (e) throw new Error(e.message);
    setContracts((prev) => prev.filter((c) => c.id !== id));
  }, []);

  const savePhase = useCallback(async (form, id) => {
    const row = {
      label:      form.label,
      start_date: form.start_date,
      end_date:   form.end_date || null,
      income:     form.income === '' || form.income == null ? null : Number(form.income),
      savings:    form.savings === '' || form.savings == null ? null : Number(form.savings),
      note:       form.note ?? '',
    };
    const q = id
      ? supabase.from('budget_phases').update(row).eq('id', id).select().single()
      : supabase.from('budget_phases').insert(row).select().single();
    const { data, error: e } = await q;
    if (e) throw new Error(e.message);
    setPhases((prev) => [...prev.filter((p) => p.id !== data.id), data]
      .sort((a, b) => String(a.start_date).localeCompare(String(b.start_date))));
    return data;
  }, []);

  const deletePhase = useCallback(async (id) => {
    const { error: e } = await supabase.from('budget_phases').delete().eq('id', id);
    if (e) throw new Error(e.message);
    setPhases((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const updateSettings = useCallback(async (patch) => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Nicht angemeldet.');
    const { error: e } = await supabase.from('user_module_settings')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('user_id', user.id);
    if (e) throw new Error(e.message);
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  return {
    contracts, phases, settings, loading, error,
    saveContract, deleteContract, savePhase, deletePhase, updateSettings, refetch,
  };
}
