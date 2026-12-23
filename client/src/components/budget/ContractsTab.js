import { useMemo, useState } from 'react';
import {
  Box, Stack, Typography, Button, IconButton, TextField, MenuItem, Alert, Chip,
  Dialog, DialogTitle, DialogContent, DialogActions, CircularProgress,
  Table, TableHead, TableBody, TableRow, TableCell, TableContainer, Paper,
  Tooltip, useMediaQuery,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import AddIcon from '@mui/icons-material/Add';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import { SectionCard, CurrencyField, DateField, ConfirmDialog } from '../mui';
import { contractOccurrences, budgetMonthOf, contractAmountOn, iso, annualReserve } from '../../utils/budgetPeriods';

const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
export const CONTRACT_KINDS = [
  { id: 'versicherung',   label: 'Versicherung' },
  { id: 'mitgliedschaft', label: 'Mitgliedschaft' },
  { id: 'abo',            label: 'Abo' },
  { id: 'sonstiges',      label: 'Sonstiges' },
];
const KIND_LABEL = Object.fromEntries(CONTRACT_KINDS.map((k) => [k.id, k.label]));
const INTERVALS = ['monatlich', 'vierteljährlich', 'halbjährlich', 'jährlich'];

const EMPTY = {
  name: '', kind: 'sonstiges', amount: '', share_percent: 100, payment_interval: 'jährlich',
  due_day: 1, due_month: 1, start_date: '', end_date: '', new_amount: '', new_amount_from: '',
  notice_period_months: '', next_cancellation_date: '', budget_category: 'sonstiges',
  replaces_label: '', note: '',
};

const fmtEur = (n) => `${Number(n).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const fmtDate = (s) => (s ? `${String(s).slice(8, 10)}.${String(s).slice(5, 7)}.${String(s).slice(0, 4)}` : '');
const todayIso = () => { const d = new Date(); return iso(d.getFullYear(), d.getMonth() + 1, d.getDate()); };

function dueLabel(c) {
  if (c.payment_interval === 'monatlich') return `monatlich am ${c.due_day}.`;
  return `${c.payment_interval} ab ${String(c.due_day).padStart(2, '0')}.${String(c.due_month).padStart(2, '0')}.`;
}

function nextOccurrence(c, from) {
  const to = `${Number(from.slice(0, 4)) + 2}${from.slice(4)}`;
  return contractOccurrences(c, from, to)[0] ?? null;
}

// ─── Formular ────────────────────────────────────────────────────────────────
function ContractDialog({ open, initial, categories, payday, onClose, onSave }) {
  const [form, setForm]     = useState(() => ({ ...EMPTY, ...(initial ?? {}) }));
  const [err, setErr]       = useState('');
  const [saving, setSaving] = useState(false);
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const setEv = (k) => (e) => set(k)(e.target.value);
  const isMonthly = form.payment_interval === 'monatlich';

  // Vorschau: nächste Fälligkeit und der Budgetmonat, in den sie fällt.
  const preview = useMemo(() => {
    if (!form.due_day || (!isMonthly && !form.due_month) || form.amount === '') return null;
    const occ = nextOccurrence({ ...form, amount: Number(form.amount) }, todayIso());
    if (!occ) return null;
    const bm = budgetMonthOf(occ.date, payday);
    return `Nächste Fälligkeit ${fmtDate(occ.date)} → Budgetmonat ${MONTHS[bm.month - 1]} ${bm.year}`;
  }, [form, isMonthly, payday]);

  function validate() {
    if (!form.name.trim()) return 'Name fehlt.';
    if (form.amount === '' || Number(form.amount) < 0) return 'Betrag fehlt.';
    const day = parseInt(form.due_day, 10);
    if (!day || day < 1 || day > 31) return 'Fälligkeitstag muss zwischen 1 und 31 liegen.';
    if (!isMonthly && !form.due_month) return 'Monat der ersten Fälligkeit fehlt.';
    if (form.start_date && form.end_date && form.end_date < form.start_date) return 'Ende liegt vor dem Beginn.';
    if ((form.new_amount === '' || form.new_amount == null) !== !form.new_amount_from) {
      return 'Neuer Betrag und "gültig ab" nur zusammen angeben.';
    }
    return null;
  }

  async function handleSave() {
    const v = validate();
    if (v) { setErr(v); return; }
    setErr(''); setSaving(true);
    try {
      await onSave({ ...form, name: form.name.trim(), replaces_label: (form.replaces_label || '').trim() });
      onClose();
    } catch (e) {
      setErr(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="contract-dialog-title">
      <DialogTitle id="contract-dialog-title">{initial?.id ? 'Vertrag bearbeiten' : 'Neuer Vertrag'}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField label="Name" value={form.name} onChange={setEv('name')} size="small" fullWidth required autoFocus />
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
            <TextField select label="Art" value={form.kind} onChange={setEv('kind')} size="small" fullWidth>
              {CONTRACT_KINDS.map((k) => <MenuItem key={k.id} value={k.id}>{k.label}</MenuItem>)}
            </TextField>
            <TextField select label="Budget-Kategorie" value={form.budget_category} onChange={setEv('budget_category')} size="small" fullWidth>
              {categories.map((c) => <MenuItem key={c.id} value={c.id}>{c.label}</MenuItem>)}
            </TextField>
            <CurrencyField label="Betrag" value={form.amount} onChange={set('amount')} size="small" fullWidth required />
            <CurrencyField label="Mein Anteil" adornment="%" value={form.share_percent} onChange={set('share_percent')} max={100} decimals={0} size="small" fullWidth />
          </Box>

          <Typography variant="overline" color="text.secondary">Fälligkeit</Typography>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr 1fr' }, gap: 2 }}>
            <TextField select label="Intervall" value={form.payment_interval} onChange={setEv('payment_interval')} size="small" fullWidth>
              {INTERVALS.map((i) => <MenuItem key={i} value={i}>{i}</MenuItem>)}
            </TextField>
            <TextField
              label="Tag" type="number" value={form.due_day} onChange={setEv('due_day')} size="small" fullWidth
              inputProps={{ min: 1, max: 31, inputMode: 'numeric' }}
            />
            {!isMonthly && (
              <TextField select label="Monat der ersten Fälligkeit" value={form.due_month ?? ''} onChange={setEv('due_month')} size="small" fullWidth>
                {MONTHS.map((m, i) => <MenuItem key={m} value={i + 1}>{m}</MenuItem>)}
              </TextField>
            )}
          </Box>
          {preview && <Typography variant="caption" color="text.secondary" role="status">{preview}</Typography>}

          <Typography variant="overline" color="text.secondary">Laufzeit</Typography>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
            <DateField label="Beginn" value={form.start_date} onChange={set('start_date')} />
            <DateField label="Ende (optional)" value={form.end_date} onChange={set('end_date')} />
            <CurrencyField label="Neuer Betrag (optional)" value={form.new_amount} onChange={set('new_amount')} size="small" fullWidth />
            <DateField label="Neuer Betrag gültig ab" value={form.new_amount_from} onChange={set('new_amount_from')} />
            <TextField
              label="Kündigungsfrist (Monate)" type="number" value={form.notice_period_months ?? ''}
              onChange={setEv('notice_period_months')} size="small" fullWidth inputProps={{ min: 0, inputMode: 'numeric' }}
            />
            <DateField label="Nächster Kündigungstermin" value={form.next_cancellation_date} onChange={set('next_cancellation_date')} />
          </Box>

          <TextField
            label="Ersetzt Budgetposten (optional)" value={form.replaces_label ?? ''} onChange={setEv('replaces_label')}
            size="small" fullWidth
            helperText="Genaue Bezeichnung eines bisher manuell gepflegten Postens. „Vormonat kopieren“ übernimmt ihn dann nicht mehr, er kommt nur noch aus dem Register."
          />
          <TextField label="Notiz" value={form.note ?? ''} onChange={setEv('note')} size="small" fullWidth multiline minRows={2} />
          {err && <Alert severity="error">{err}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Abbrechen</Button>
        <Button variant="contained" onClick={handleSave} disabled={saving}
          startIcon={saving ? <CircularProgress size={12} color="inherit" /> : null}>
          Speichern
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// ─── Tab ─────────────────────────────────────────────────────────────────────
export default function ContractsTab({ contractsApi, categories }) {
  const { contracts, settings, loading, error, saveContract, deleteContract, updateSettings } = contractsApi;
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [editing, setEditing]   = useState(null); // null | {} | contract
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [msg, setMsg]           = useState('');
  const catLabel = Object.fromEntries(categories.map((c) => [c.id, c.label]));
  const today = todayIso();

  async function handlePayday(v) {
    const n = parseInt(v, 10);
    if (!n || n < 1 || n > 28) { setMsg('Gehaltstag muss zwischen 1 und 28 liegen.'); return; }
    try { await updateSettings({ budget_payday: n }); setMsg(''); } catch (e) { setMsg(e.message); }
  }

  async function handleDelete() {
    setDeleting(true);
    try { await deleteContract(toDelete.id); setToDelete(null); } catch (e) { setMsg(e.message); } finally { setDeleting(false); }
  }

  const reserve = useMemo(() => annualReserve(contracts, today), [contracts, today]);

  const sorted = useMemo(() => contracts
    .map((c) => ({ c, next: nextOccurrence(c, today) }))
    .sort((a, b) => (a.next?.date ?? '9999').localeCompare(b.next?.date ?? '9999')), [contracts, today]);

  return (
    <Stack spacing={2.5}>
      <SectionCard
        title="Verträge & Mitgliedschaften"
        subheader="Wiederkehrende Kosten mit eigener Fälligkeit. Sie landen beim Anlegen oder Kopieren eines Budgetmonats automatisch als offene Posten im richtigen Monat."
        action={<Button variant="contained" size="small" startIcon={<AddIcon />} onClick={() => setEditing({})}>Vertrag</Button>}
      >
        <Stack spacing={2}>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }}>
            <TextField
              key={settings.budget_payday}
              label="Gehaltseingang am" type="number" size="small" defaultValue={settings.budget_payday}
              onBlur={(e) => Number(e.target.value) !== settings.budget_payday && handlePayday(e.target.value)}
              inputProps={{ min: 1, max: 28, inputMode: 'numeric' }} sx={{ width: 170 }}
            />
            <Typography variant="caption" color="text.secondary">
              Ein Budgetmonat beginnt mit dem Gehaltseingang. Fällt der Tag auf ein Wochenende oder einen Feiertag,
              zählt der Bankarbeitstag davor. Gehalt Ende Dezember ist das Budget für Januar.
            </Typography>
          </Stack>
          {msg && <Alert severity="error" onClose={() => setMsg('')}>{msg}</Alert>}
          {error && <Alert severity="error">{error}</Alert>}
          {loading && <Stack alignItems="center" sx={{ py: 3 }}><CircularProgress size={18} /></Stack>}
          {!loading && contracts.length === 0 && (
            <Typography variant="body2" color="text.secondary">Noch keine Verträge angelegt.</Typography>
          )}

          {!loading && contracts.length > 0 && (
            <TableContainer component={Paper} variant="outlined">
              <Table size="small" aria-label="Verträge und Mitgliedschaften">
                <TableHead>
                  <TableRow>
                    <TableCell>Name</TableCell>
                    {!isMobile && <TableCell>Art</TableCell>}
                    <TableCell align="right">Betrag</TableCell>
                    {!isMobile && <TableCell>Fälligkeit</TableCell>}
                    <TableCell>Nächste</TableCell>
                    {!isMobile && <TableCell>Laufzeit / Kündigung</TableCell>}
                    <TableCell align="right"><Box component="span" sx={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>Aktionen</Box></TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {sorted.map(({ c, next }) => {
                    const ended = c.end_date && String(c.end_date) < today;
                    const nowAmount = contractAmountOn(c, today);
                    return (
                      <TableRow key={c.id} hover sx={{ opacity: ended ? 0.55 : 1 }}>
                        <TableCell>
                          <Typography variant="body2" sx={{ fontWeight: 600 }}>{c.name}</Typography>
                          <Typography variant="caption" color="text.secondary">
                            {catLabel[c.budget_category] ?? c.budget_category}
                            {c.share_percent !== 100 ? ` · ${c.share_percent} %` : ''}
                            {isMobile ? ` · ${dueLabel(c)}` : ''}
                          </Typography>
                        </TableCell>
                        {!isMobile && <TableCell><Chip size="small" label={KIND_LABEL[c.kind] ?? c.kind} sx={{ borderRadius: 99 }} /></TableCell>}
                        <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                          <Typography variant="body2" sx={{ fontFamily: 'monospace' }}>{fmtEur(nowAmount)}</Typography>
                          {c.new_amount_from && String(c.new_amount_from) > today && (
                            <Typography variant="caption" color="text.secondary">ab {fmtDate(c.new_amount_from)}: {fmtEur(c.new_amount)}</Typography>
                          )}
                        </TableCell>
                        {!isMobile && <TableCell>{dueLabel(c)}</TableCell>}
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>
                          {next ? fmtDate(next.date) : <Typography variant="caption" color="text.secondary">{ended ? 'beendet' : '—'}</Typography>}
                        </TableCell>
                        {!isMobile && (
                          <TableCell>
                            <Typography variant="caption" component="div">
                              {c.start_date ? `seit ${fmtDate(c.start_date)}` : 'Beginn offen'}
                              {c.end_date ? ` · bis ${fmtDate(c.end_date)}` : ''}
                            </Typography>
                            {(c.notice_period_months != null || c.next_cancellation_date) && (
                              <Typography variant="caption" color="text.secondary" component="div">
                                {c.notice_period_months != null ? `Frist ${c.notice_period_months} Mon.` : ''}
                                {c.next_cancellation_date ? ` · kündbar zum ${fmtDate(c.next_cancellation_date)}` : ''}
                              </Typography>
                            )}
                          </TableCell>
                        )}
                        <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                          <Tooltip title="Bearbeiten">
                            <IconButton size="small" onClick={() => setEditing(c)} aria-label={`${c.name} bearbeiten`}>
                              <EditOutlinedIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Löschen">
                            <IconButton size="small" color="error" onClick={() => setToDelete(c)} aria-label={`${c.name} löschen`}>
                              <DeleteOutlineIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          )}
          <Typography variant="caption" color="text.secondary">
            Änderungen an einem Vertrag wirken nur auf Budgetmonate, die noch nicht angelegt sind. Angelegte Monate bleiben unverändert.
          </Typography>
        </Stack>
      </SectionCard>

      {reserve.items.length > 0 && (
        <SectionCard
          title="Rücklage für Jahreskosten"
          subheader="So viel monatlich zurücklegen, damit jährliche, halbjährliche und vierteljährliche Beiträge aus der Rücklage bezahlt werden können. Gerechnet mit deinem Anteil."
        >
          <Stack spacing={1.5}>
            <Stack direction="row" alignItems="baseline" spacing={1} flexWrap="wrap" useFlexGap>
              <Typography variant="h5" component="p" sx={{ fontWeight: 800 }}>{fmtEur(reserve.perMonth)}</Typography>
              <Typography variant="body2" color="text.secondary">
                pro Monat empfohlen · {fmtEur(reserve.perYear)} im Jahr
              </Typography>
            </Stack>
            <Box component="ul" sx={{ m: 0, pl: 0, listStyle: 'none' }} aria-label="Zusammensetzung der Rücklage">
              {reserve.items.map((i) => (
                <Stack key={i.id} component="li" direction="row" justifyContent="space-between" spacing={2}
                  sx={{ py: 0.5, borderBottom: 1, borderColor: 'divider' }}>
                  <Typography variant="body2">
                    {i.name} <Typography component="span" variant="caption" color="text.secondary">· {i.interval}</Typography>
                  </Typography>
                  <Typography variant="body2" sx={{ fontFamily: 'monospace', whiteSpace: 'nowrap' }}>{fmtEur(i.perYear)} / Jahr</Typography>
                </Stack>
              ))}
            </Box>
          </Stack>
        </SectionCard>
      )}

      {editing && (
        <ContractDialog
          open
          initial={editing.id ? editing : null}
          categories={categories}
          payday={settings.budget_payday}
          onClose={() => setEditing(null)}
          onSave={(form) => saveContract(form, editing.id)}
        />
      )}
      <ConfirmDialog
        open={!!toDelete}
        title={`${toDelete?.name ?? 'Vertrag'} löschen?`}
        message="Der Vertrag wird aus dem Register entfernt. Bereits angelegte Budgetposten bleiben erhalten."
        confirmLabel="Löschen"
        loading={deleting}
        onCancel={() => setToDelete(null)}
        onConfirm={handleDelete}
      />
    </Stack>
  );
}
