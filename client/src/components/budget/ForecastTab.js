import { useEffect, useMemo, useState } from 'react';
import {
  Box, Stack, Typography, Button, IconButton, TextField, Alert, Chip,
  Dialog, DialogTitle, DialogContent, DialogActions, CircularProgress,
  Table, TableHead, TableBody, TableRow, TableCell, TableContainer, Paper, Tooltip,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import { supabase } from '../../lib/supabaseClient';
import { SectionCard, CurrencyField, DateField, ConfirmDialog } from '../mui';
import { buildBudgetForecast, budgetMonthOf, iso } from '../../utils/budgetPeriods';

const MONTHS_SHORT = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const fmtEur = (n) => `${Number(n).toLocaleString('de-DE', { minimumFractionDigits: 0, maximumFractionDigits: 0 })} €`;
const fmtDate = (s) => (s ? `${String(s).slice(8, 10)}.${String(s).slice(5, 7)}.${String(s).slice(0, 4)}` : '');
const MIN_END = { year: 2028, month: 12 }; // Prognose mindestens bis Dezember 2028

// ─── Phase-Dialog ────────────────────────────────────────────────────────────
function PhaseDialog({ initial, onClose, onSave }) {
  const [form, setForm] = useState(() => ({
    label: '', start_date: '', end_date: '', income: '', savings: '', note: '', ...(initial ?? {}),
    income:  initial?.income  ?? '',
    savings: initial?.savings ?? '',
  }));
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  async function handleSave() {
    if (!form.label.trim()) { setErr('Bezeichnung fehlt.'); return; }
    if (!form.start_date) { setErr('Beginn fehlt.'); return; }
    if (form.end_date && form.end_date < form.start_date) { setErr('Ende liegt vor dem Beginn.'); return; }
    setErr(''); setSaving(true);
    try { await onSave({ ...form, label: form.label.trim() }); onClose(); } catch (e) { setErr(e.message); } finally { setSaving(false); }
  }

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" aria-labelledby="phase-dialog-title">
      <DialogTitle id="phase-dialog-title">{initial?.id ? 'Phase bearbeiten' : 'Neue Phase'}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField label="Bezeichnung" value={form.label} onChange={(e) => set('label')(e.target.value)} size="small" fullWidth autoFocus placeholder="z. B. Elternzeit" />
          <DateField label="Ab" value={form.start_date} onChange={set('start_date')} />
          <DateField label="Bis (optional)" value={form.end_date} onChange={set('end_date')} />
          <CurrencyField label="Einnahmen pro Monat" value={form.income} onChange={set('income')} size="small" fullWidth
            helperText="Leer lassen = Einnahmen aus dem letzten angelegten Monat" />
          <CurrencyField label="Sparrate pro Monat" value={form.savings} onChange={set('savings')} size="small" fullWidth
            helperText="Ersetzt nur den Sparrate-Posten. Leer lassen = unverändert" />
          {err && <Alert severity="error">{err}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Abbrechen</Button>
        <Button variant="contained" onClick={handleSave} disabled={saving}>Speichern</Button>
      </DialogActions>
    </Dialog>
  );
}

// ─── Tab ─────────────────────────────────────────────────────────────────────
export default function ForecastTab({ contractsApi }) {
  const { contracts, phases, settings, loading: ctxLoading, savePhase, deletePhase, updateSettings } = contractsApi;
  const [monthItems, setMonthItems] = useState(null);
  const [loadErr, setLoadErr]       = useState('');
  const [editPhase, setEditPhase]   = useState(null);
  const [delPhase, setDelPhase]     = useState(null);
  const [msg, setMsg]               = useState('');
  const [buffer, setBuffer]         = useState(settings.budget_buffer);
  useEffect(() => { setBuffer(settings.budget_buffer); }, [settings.budget_buffer]);

  // Alle angelegten Budgetmonate laden (für echte Werte und als Vorlage).
  useEffect(() => {
    (async () => {
      const { data, error } = await supabase
        .from('custom_budget_items')
        .select('month, year, label, amount, share_percent, type, source, source_id, due_date, category');
      if (error) { setLoadErr(error.message); return; }
      const grouped = {};
      (data ?? []).forEach((i) => {
        const k = `${i.year}-${String(i.month).padStart(2, '0')}`;
        (grouped[k] ??= []).push(i);
      });
      setMonthItems(grouped);
    })();
  }, []);

  const rows = useMemo(() => {
    if (!monthItems) return [];
    const d = new Date();
    const from = budgetMonthOf(iso(d.getFullYear(), d.getMonth() + 1, d.getDate()), settings.budget_payday);
    const untilMin = (MIN_END.year * 12 + MIN_END.month) - (from.year * 12 + from.month) + 1;
    return buildBudgetForecast({
      monthItems, contracts, phases,
      payday: settings.budget_payday, buffer: settings.budget_buffer, savingsLabel: settings.budget_savings_label,
      from, count: Math.max(24, untilMin),
    });
  }, [monthItems, contracts, phases, settings]);

  async function saveSetting(patch) {
    try { await updateSettings(patch); setMsg(''); } catch (e) { setMsg(e.message); }
  }

  const belowCount = rows.filter((r) => r.belowBuffer).length;
  const loading = ctxLoading || (!monthItems && !loadErr);

  return (
    <Stack spacing={2.5}>
      <SectionCard
        title="Einstellungen & Phasen"
        subheader="Phasen ersetzen ab einem Datum die Einnahmen und die Sparrate, z. B. für die Elternzeit."
        action={<Button size="small" startIcon={<AddIcon />} onClick={() => setEditPhase({})}>Phase</Button>}
      >
        <Stack spacing={2}>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
            <CurrencyField
              label="Puffer (Mindest-Rest pro Monat)" value={buffer} onChange={setBuffer} size="small" fullWidth
              onBlur={() => buffer !== '' && Number(buffer) !== Number(settings.budget_buffer) && saveSetting({ budget_buffer: Number(buffer) })}
            />
            <TextField
              key={`s-${settings.budget_savings_label}`}
              label="Sparrate-Posten" size="small" fullWidth defaultValue={settings.budget_savings_label}
              helperText="Bezeichnung des Budgetpostens, der als Sparrate gilt. Andere Spar-Posten (Policen) laufen als Fixkosten weiter."
              onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== settings.budget_savings_label && saveSetting({ budget_savings_label: e.target.value.trim() })}
            />
          </Box>
          {msg && <Alert severity="error" onClose={() => setMsg('')}>{msg}</Alert>}
          {phases.length > 0 && (
            <Stack spacing={1}>
              {phases.map((p) => (
                <Stack key={p.id} direction="row" alignItems="center" spacing={1} sx={{ bgcolor: 'surface.low', borderRadius: 1, px: 1.5, py: 1 }}>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>{p.label}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      ab {fmtDate(p.start_date)}{p.end_date ? ` bis ${fmtDate(p.end_date)}` : ''}
                      {p.income != null ? ` · Einnahmen ${fmtEur(p.income)}` : ''}
                      {p.savings != null ? ` · Sparrate ${fmtEur(p.savings)}` : ''}
                    </Typography>
                  </Box>
                  <IconButton size="small" onClick={() => setEditPhase(p)} aria-label={`Phase ${p.label} bearbeiten`}><EditOutlinedIcon fontSize="small" /></IconButton>
                  <IconButton size="small" color="error" onClick={() => setDelPhase(p)} aria-label={`Phase ${p.label} löschen`}><DeleteOutlineIcon fontSize="small" /></IconButton>
                </Stack>
              ))}
            </Stack>
          )}
        </Stack>
      </SectionCard>

      <SectionCard
        title="Prognose"
        subheader={`Angelegte Monate mit ihren echten Posten, danach der letzte angelegte Monat plus Verträge aus dem Register. Beträge = dein Anteil.${belowCount ? ` ${belowCount} Monat${belowCount === 1 ? '' : 'e'} unter dem Puffer.` : ''}`}
      >
        {loadErr && <Alert severity="error">{loadErr}</Alert>}
        {loading && <Stack alignItems="center" sx={{ py: 3 }}><CircularProgress size={18} /></Stack>}
        {!loading && !loadErr && (
          <TableContainer component={Paper} variant="outlined">
            <Table size="small" aria-label="Budgetprognose">
              <TableHead>
                <TableRow>
                  <TableCell>Budgetmonat</TableCell>
                  <TableCell align="right">Einnahmen</TableCell>
                  <TableCell align="right">Monatl. Fixkosten</TableCell>
                  <TableCell>Nicht monatliche Fälligkeiten</TableCell>
                  <TableCell align="right">Sparrate</TableCell>
                  <TableCell align="right">Rest</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.key} sx={r.belowBuffer ? { bgcolor: 'accent.negativeSurface' } : undefined}>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>{MONTHS_SHORT[r.month - 1]} {r.year}</Typography>
                      <Stack direction="row" spacing={0.5} sx={{ mt: 0.25 }}>
                        <Chip size="small" variant="outlined" label={r.isCreated ? 'angelegt' : 'Prognose'} sx={{ borderRadius: 99, height: 18, fontSize: '0.65rem' }} />
                        {r.phase && <Chip size="small" color="primary" label={r.phase} sx={{ borderRadius: 99, height: 18, fontSize: '0.65rem' }} />}
                      </Stack>
                    </TableCell>
                    <TableCell align="right" sx={{ fontFamily: 'monospace' }}>{fmtEur(r.income)}</TableCell>
                    <TableCell align="right" sx={{ fontFamily: 'monospace' }}>{fmtEur(r.fixed)}</TableCell>
                    <TableCell>
                      {r.nonMonthly.length === 0 ? (
                        <Typography variant="caption" color="text.secondary">—</Typography>
                      ) : (
                        <Stack spacing={0.25}>
                          {r.nonMonthly.map((x, i) => (
                            <Typography key={i} variant="caption" component="div">
                              {x.label}: <Box component="span" sx={{ fontFamily: 'monospace' }}>{fmtEur(x.amount)}</Box>
                              {x.due_date ? <Box component="span" sx={{ color: 'text.secondary' }}> · {fmtDate(x.due_date)}</Box> : null}
                            </Typography>
                          ))}
                        </Stack>
                      )}
                    </TableCell>
                    <TableCell align="right" sx={{ fontFamily: 'monospace' }}>{fmtEur(r.savings)}</TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                      <Stack direction="row" spacing={0.5} alignItems="center" justifyContent="flex-end">
                        {r.belowBuffer && (
                          <Tooltip title={`Unter dem Puffer von ${fmtEur(settings.budget_buffer)}`}>
                            <WarningAmberIcon fontSize="small" sx={{ color: 'accent.negative' }} aria-hidden="true" />
                          </Tooltip>
                        )}
                        <Typography variant="body2" sx={{ fontFamily: 'monospace', fontWeight: 700, color: r.belowBuffer ? 'accent.negative' : 'text.primary' }}>
                          {fmtEur(r.rest)}
                        </Typography>
                      </Stack>
                      {r.belowBuffer && <Typography variant="caption" sx={{ color: 'accent.negative' }}>unter Puffer</Typography>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </SectionCard>

      {editPhase && (
        <PhaseDialog
          initial={editPhase.id ? editPhase : null}
          onClose={() => setEditPhase(null)}
          onSave={(form) => savePhase(form, editPhase.id)}
        />
      )}
      <ConfirmDialog
        open={!!delPhase}
        title={`Phase ${delPhase?.label ?? ''} löschen?`}
        message="Die Prognose rechnet danach wieder mit den Werten des letzten angelegten Monats."
        confirmLabel="Löschen"
        onCancel={() => setDelPhase(null)}
        onConfirm={async () => { try { await deletePhase(delPhase.id); } catch (e) { setMsg(e.message); } setDelPhase(null); }}
      />
    </Stack>
  );
}
