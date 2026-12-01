export const SYS_TAG_INCOMPLETE = 'sys_incomplete';
export const SYS_TAG_COMPLETE = 'sys_complete';

export const DEFAULT_START_TIME = '08:30';
export const DEFAULT_END_TIME = '08:45';

export const GANTT_MIN_DAYS = 8;
export const GANTT_MAX_DAYS = 53 * 7; // 53 settimane = 371 giorni
export const GANTT_SHIFT_FRACTION = 1 / 8;

// 3 tipologie reali di task: RBT | TBT | TLT (le DBT sono state convertite in TBT)
// Più la modalità combinata OVERALL (TBT sopra + RBT sotto).
export const TASK_TYPES_META = [
  {
    id: 'RBT',
    shortLabel: 'RB',
    fullLabel: 'Range-Based',
    expandedLabel: 'Range-Based',
    description: 'Range-Based: inizio e fine precisi su almeno 2 giorni diversi (Vista Gantt)',
    ganttTitle: 'Range-Based',
    emptyLabel: 'Nessuna task Range-Based presente con i filtri attuali.',
    addBtnLabel: 'Nuova Range-Based'
  },
  {
    id: 'TBT',
    shortLabel: 'TB',
    fullLabel: 'Time-Based',
    expandedLabel: 'Time-Based',
    description: 'Time-Based: entro la stessa giornata (durata libera o Tutto il giorno · 5 viste)',
    ganttTitle: 'Time-Based',
    emptyLabel: 'Nessuna task Time-Based presente con i filtri attuali.',
    addBtnLabel: 'Nuova Time-Based'
  },
  {
    id: 'TLT',
    shortLabel: 'TL',
    fullLabel: 'Timeless',
    expandedLabel: 'Timeless',
    description: 'Timeless: senza scadenza, ordinabile per durata massima ipotetica (Vista Lista)',
    ganttTitle: 'Timeless',
    emptyLabel: 'Nessuna task Timeless presente con i filtri attuali.',
    addBtnLabel: 'Nuova Timeless'
  }
];

export const OVERALL_META = {
  id: 'OVERALL',
  shortLabel: 'Overall',
  fullLabel: 'Overall',
  expandedLabel: 'Overall (TB + RB)',
  description: 'Overall: Time-Based sopra e Range-Based sotto (Giornaliera, Settimanale, Gantt; solo TB in Mensile e Annuale)'
};

export function getTaskTypeSwitchLabel(typeId, activeTypeId) {
  if (typeId === 'OVERALL') return 'Overall';
  const meta = TASK_TYPES_META.find((m) => m.id === typeId);
  if (!meta) return typeId;
  return typeId === activeTypeId ? meta.fullLabel : meta.shortLabel;
}

// Preset rapidi di durata per TBT (ora durata libera al singolo minuto, nessun vincolo multipli di 15)
export const TBT_QUICK_DURATIONS = [
  { minutes: 5, label: '5m' },
  { minutes: 10, label: '10m' },
  { minutes: 15, label: '15m' },
  { minutes: 30, label: '30m' },
  { minutes: 45, label: '45m' },
  { minutes: 60, label: '1h' },
  { minutes: 90, label: '1h 30m' },
  { minutes: 120, label: '2h' },
  { minutes: 180, label: '3h' }
];

// Mappe di migrazione automatica dai codici legacy V1/V2
export const LEGACY_URGENCY_MAP = {
  oggi:  { weeks: 0, days: 1 },
  '3gg': { weeks: 0, days: 3 },
  '1set':{ weeks: 1, days: 0 },
  '10gg':{ weeks: 1, days: 3 },
  '2set':{ weeks: 2, days: 0 },
  '1ms': { weeks: 0, days: 30 },
  '2ms': { weeks: 0, days: 60 },
  '3ms': { weeks: 0, days: 90 },
  '4ms': { weeks: 0, days: 120 },
  '6ms': { weeks: 0, days: 180 },
  '12ms':{ weeks: 0, days: 365 },
  '18ms':{ weeks: 0, days: 548 },
  '24ms':{ weeks: 0, days: 730 }
};

export const LEGACY_DURATION_MIN_MAP = {
  d_5m: 5,
  d_10m: 10,
  d_20m: 20,
  d_30m: 30,
  d_1h: 60,
  d_2h: 120,
  d_4h: 240,
  d_6h: 360,
  d_1g: 1440
};

export const IT_WEEKDAYS_3 = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];
export const IT_WEEKDAYS_1_MON_FIRST = ['L', 'M', 'M', 'G', 'V', 'S', 'D'];
export const IT_WEEKDAYS_MON_FIRST = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];
export const IT_WEEKDAYS_FULL = ['Domenica', 'Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato'];
export const IT_MONTHS_3 = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
export const IT_MONTHS_FULL = [
  'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno',
  'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'
];
