// Modello dati, calcolo saldi stile Excel, Bilanciamento Forfettario e rinomina automatica allegati.
import { IT_MONTHS_3 } from '../tasks/constants.js';

export function createLedger(name, initialPeople = ['Io']) {
  const cleanName = String(name || '').trim() || 'Nuovo bilancio';
  const people = initialPeople
    .map((p) => String(p || '').trim())
    .filter(Boolean)
    .map((pName, idx) => ({
      id: `per_${Date.now().toString(36)}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
      name: pName
    }));

  return {
    id: `ldg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    people,
    entries: [],
    createdAt: new Date().toISOString()
  };
}

export function slugifyForFolder(raw) {
  return String(raw || 'generale')
    .trim()
    .replace(/[<>:"/\\|?*]+/g, '')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '') || 'generale';
}

// Regola esatta di rinomina allegati:
// "AAAAMMGG_nome_x", con underscore al posto degli spazi, x = "R" per ricevuta o "1", "2", ... per altri file.
export function buildAttachmentFileName(dateISO, expenseName, suffixToken, originalFileName = '') {
  const ymd = String(dateISO || '2026-01-01').replace(/\D/g, '').slice(0, 8).padEnd(8, '0');
  const cleanName = String(expenseName || 'spesa')
    .trim()
    .replace(/[<>:"/\\|?*]+/g, '')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '') || 'spesa';

  const extMatch = String(originalFileName || '').match(/(\.[a-zA-Z0-9]{1,8})$/);
  const ext = extMatch ? extMatch[1].toLowerCase() : '';
  return `${ymd}_${cleanName}_${suffixToken}${ext}`;
}

export function roundEuro(n) {
  const r = Math.round((Number(n) || 0) * 100) / 100;
  return Object.is(r, -0) ? 0 : r;
}

// Restituisce l'importo assoluto della voce (>= 0)
export function getEntryMagnitude(entry) {
  if (!entry) return 0;
  if (entry.kind === 'folder') {
    const items = Array.isArray(entry.items) ? entry.items : [];
    return roundEuro(items.reduce((acc, it) => acc + Math.abs(Number(it.price) || 0), 0));
  }
  return roundEuro(Math.abs(Number(entry.amount) || 0));
}

// Restituisce l'importo con segno (+ per entrate/forfait, - per uscite/spese)
export function getEntrySignedAmount(entry) {
  if (!entry) return 0;
  const mag = getEntryMagnitude(entry);
  if (mag === 0) return 0;
  if (entry.kind === 'forfait' || entry.direction === 'in') {
    return mag;
  }
  return roundEuro(-mag);
}

export function getEntryTotalAmount(entry) {
  return getEntryMagnitude(entry);
}

export function formatEuro(n, showPlus = false) {
  const val = roundEuro(n);
  const formatted = new Intl.NumberFormat('it-IT', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(val);
  if (showPlus && val > 0) return `+${formatted}`;
  return formatted;
}

export function formatExpenseDateLabel(entry) {
  if (!entry || !entry.date) return '—';
  const fmt = (iso) => {
    const [y, m, d] = String(iso).split('-').map(Number);
    return `${d} ${IT_MONTHS_3[(m || 1) - 1]} ${y}`;
  };
  if (entry.dateType === 'RB' && entry.endDate && entry.endDate > entry.date) {
    return `${fmt(entry.date)} → ${fmt(entry.endDate)}`;
  }
  return fmt(entry.date);
}

// Determina il contributo con segno di una riga su ciascuna colonna (persone + 'common')
export function getEntryColumnDeltas(entry, people) {
  const deltas = new Map();
  const signed = getEntrySignedAmount(entry);

  if (entry.kind === 'forfait') {
    const targets = Array.isArray(entry.forfaitPersonIds) && entry.forfaitPersonIds.length > 0
      ? entry.forfaitPersonIds
      : people.map((p) => p.id);
    for (const pid of targets) {
      deltas.set(pid, signed);
    }
    return deltas;
  }

  const colKey = entry.paidBy || 'common';
  deltas.set(colKey, signed);
  return deltas;
}

// Calcola i totali algebrici per colonna (esattamente come Riga 1 dell'Excel!),
// il Bilanciamento Forfettario suggerito e il Pareggio Finale di chiusura casa.
export function computeLedgerBalances(ledger, entriesSubset = null) {
  const people = Array.isArray(ledger?.people) ? ledger.people : [];
  const entries = Array.isArray(entriesSubset) ? entriesSubset : (ledger?.entries || []);

  const totalsByPerson = new Map(people.map((p) => [p.id, 0]));
  let commonTotal = 0;

  for (const e of entries) {
    const deltas = getEntryColumnDeltas(e, people);
    for (const [key, val] of deltas) {
      if (key === 'common') {
        commonTotal += val;
      } else if (totalsByPerson.has(key)) {
        totalsByPerson.set(key, (totalsByPerson.get(key) || 0) + val);
      } else {
        commonTotal += val;
      }
    }
  }

  const perPerson = people.map((p) => ({
    id: p.id,
    name: p.name,
    total: roundEuro(totalsByPerson.get(p.id) || 0)
  }));

  commonTotal = roundEuro(commonTotal);

  // Bilanciamento forfettario automatico:
  // se tutti sono in negativo (maxTotal < 0), aggiunge |maxTotal| a tutti portando il meno negativo a 0,00 €!
  let suggestedForfait = 0;
  let forfaitZeroPerson = null;
  if (perPerson.length > 0) {
    const maxEntry = perPerson.reduce((best, cur) => (cur.total > best.total ? cur : best), perPerson[0]);
    if (maxEntry.total < -0.005) {
      suggestedForfait = roundEuro(-maxEntry.total);
      forfaitZeroPerson = maxEntry.name;
    }
  }

  // Pareggio finale (quando si chiude casa):
  // chi ha il conto meno in negativo paga chi ha il conto più in negativo per portare tutti allo stesso livello (e quindi a 0)!
  const settlements = [];
  if (perPerson.length > 1) {
    const sumPeople = perPerson.reduce((acc, p) => acc + p.total, 0);
    const mean = sumPeople / perPerson.length;

    // diff = mean - total:
    // se total = -132.11 e mean = -114.97 -> diff = +17.14 (ha pagato di più -> deve ricevere)
    // se total = -89.57 e mean = -114.97 -> diff = -25.40 (ha pagato di meno -> deve pagare)
    const creditors = perPerson
      .map((p) => ({ name: p.name, rem: roundEuro(mean - p.total) }))
      .filter((x) => x.rem > 0.01)
      .sort((a, b) => b.rem - a.rem);

    const debtors = perPerson
      .map((p) => ({ name: p.name, rem: roundEuro(p.total - mean) }))
      .filter((x) => x.rem > 0.01)
      .sort((a, b) => b.rem - a.rem);

    let di = 0;
    let ci = 0;
    while (di < debtors.length && ci < creditors.length) {
      const d = debtors[di];
      const c = creditors[ci];
      const pay = roundEuro(Math.min(d.rem, c.rem));
      if (pay >= 0.01) {
        settlements.push({ from: d.name, to: c.name, amount: pay });
      }
      d.rem = roundEuro(d.rem - pay);
      c.rem = roundEuro(c.rem - pay);
      if (d.rem < 0.01) di++;
      if (c.rem < 0.01) ci++;
    }
  }

  const commonPerPerson = people.length > 0 ? roundEuro(commonTotal / people.length) : 0;

  return {
    perPerson,
    commonTotal,
    commonPerPerson,
    suggestedForfait,
    forfaitZeroPerson,
    settlements
  };
}

export function filterAndSortEntries(entries, filterState) {
  const q = (filterState.query || '').trim().toLowerCase();
  const dateType = filterState.dateType || 'ALL';
  const paidBy = filterState.paidBy || 'ALL';
  const receiptFilter = filterState.receipt || 'ALL';
  const dateFrom = filterState.dateFrom || '';
  const dateTo = filterState.dateTo || '';

  const filtered = (entries || []).filter((e) => {
    if (dateType !== 'ALL' && (e.dateType || 'TB') !== dateType) return false;
    if (paidBy !== 'ALL') {
      if (e.kind === 'forfait') {
        if (paidBy === '__COMMON__') return false;
      } else if (paidBy === '__COMMON__') {
        if (e.paidBy && e.paidBy !== 'common') return false;
      } else if (e.paidBy !== paidBy) {
        return false;
      }
    }
    if (receiptFilter === 'WITH' && !e.receipt) return false;
    if (receiptFilter === 'WITHOUT' && e.receipt) return false;
    if (dateFrom && (e.endDate || e.date || '') < dateFrom) return false;
    if (dateTo && (e.date || '') > dateTo) return false;

    if (q) {
      const nameHit = (e.name || '').toLowerCase().includes(q);
      const notesHit = (e.notes || '').toLowerCase().includes(q);
      const itemHit = e.kind === 'folder' && Array.isArray(e.items)
        && e.items.some((it) => (it.name || '').toLowerCase().includes(q));
      if (!nameHit && !notesHit && !itemHit) return false;
    }
    return true;
  });

  const dir = filterState.sortDir === 'asc' ? 1 : -1;
  const sortBy = filterState.sortBy || 'date';

  return [...filtered].sort((a, b) => {
    let cmp = 0;
    if (sortBy === 'name') {
      cmp = (a.name || '').localeCompare(b.name || '', 'it');
    } else if (sortBy === 'amount') {
      cmp = getEntryMagnitude(a) - getEntryMagnitude(b);
    } else {
      cmp = String(a.date || '').localeCompare(String(b.date || ''));
      if (cmp === 0) {
        cmp = String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
      }
    }
    return cmp * dir;
  });
}
