import {
  SYS_TAG_INCOMPLETE,
  SYS_TAG_COMPLETE,
  DEFAULT_START_TIME,
  LEGACY_URGENCY_MAP,
  LEGACY_DURATION_MIN_MAP,
  IT_MONTHS_3
} from './constants.js';

export { SYS_TAG_INCOMPLETE, SYS_TAG_COMPLETE };

const DAY_MS = 86400000;
const MIN_MS = 60000;

export function createDefaultTags() {
  return [
    { id: SYS_TAG_INCOMPLETE, name: 'non completata', system: true, exclusiveGroup: 'completion', folderId: null, order: 0 },
    { id: SYS_TAG_COMPLETE, name: 'completata', system: true, exclusiveGroup: 'completion', folderId: null, order: 1 },
    { id: 'tag_personale', name: 'personale', system: false, folderId: null, order: 2 },
    { id: 'tag_lavoro', name: 'studio / lavoro', system: false, folderId: null, order: 3 },
    { id: 'tag_casa', name: 'casa', system: false, folderId: null, order: 4 }
  ];
}

export function getRomeWallClockFromDate(dateObj = new Date()) {
  const safeDate = (dateObj instanceof Date && !Number.isNaN(dateObj.getTime())) ? dateObj : new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Rome',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).formatToParts(safeDate);
  const get = (t) => parts.find((p) => p.type === t)?.value;
  const y = get('year') || '2026';
  const m = get('month') || '11';
  const d = get('day') || '30';
  let hh = get('hour') || '08';
  if (hh === '24') hh = '00';
  const mm = get('minute') || '30';
  return {
    date: `${y}-${m}-${d}`,
    time: `${hh}:${mm}`,
    isoMinute: `${y}-${m}-${d}T${hh}:${mm}`
  };
}

export function getRomeWallClockNow() {
  return getRomeWallClockFromDate(new Date());
}

export function getRomeNowInfo() {
  const w = getRomeWallClockNow();
  const [h, m] = w.time.split(':').map(Number);
  const totalMinutes = (h || 0) * 60 + (m || 0);
  return {
    dateISO: w.date,
    hour: h || 0,
    minute: m || 0,
    totalMinutes,
    dayProgressPct: Math.min(100, Math.max(0, (totalMinutes / 1440) * 100)),
    timeLabel: w.time
  };
}

export function getRomeWallClockFromIso(isoStr) {
  if (!isoStr || typeof isoStr !== 'string') return getRomeWallClockNow();
  if (isoStr.includes('T') && !isoStr.endsWith('Z') && isoStr.length <= 19) {
    const [dPart, tPart] = isoStr.split('T');
    return {
      date: dPart || '2026-11-30',
      time: (tPart || DEFAULT_START_TIME).slice(0, 5),
      isoMinute: `${dPart || '2026-11-30'}T${(tPart || DEFAULT_START_TIME).slice(0, 5)}`
    };
  }
  const ms = Date.parse(isoStr);
  if (Number.isNaN(ms)) return getRomeWallClockNow();
  return getRomeWallClockFromDate(new Date(ms));
}

export function timeStrToMinutes(timeStr = '00:00') {
  const [hh, mm] = String(timeStr || '00:00').slice(0, 5).split(':').map(Number);
  const h = Number.isNaN(hh) ? 0 : Math.min(23, Math.max(0, hh));
  const m = Number.isNaN(mm) ? 0 : Math.min(59, Math.max(0, mm));
  return h * 60 + m;
}

export function minutesToTimeStr(totalDayMinutes) {
  const clamped = Math.min(1439, Math.max(0, Math.round(Number(totalDayMinutes) || 0)));
  const hh = String(Math.floor(clamped / 60)).padStart(2, '0');
  const mm = String(clamped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function parseDateTimeMs(dateStr, timeStr = '00:00') {
  const [y, m, d] = (dateStr || '2026-11-30').split('-').map(Number);
  const [hh, mm] = (timeStr || '00:00').split(':').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0, 0).getTime();
}

export function parseIsoMinuteMs(isoMinute) {
  if (!isoMinute || typeof isoMinute !== 'string') {
    return parseDateTimeMs('2026-11-30', DEFAULT_START_TIME);
  }
  if (isoMinute.includes('T') && !isoMinute.endsWith('Z') && isoMinute.length <= 19) {
    const [dPart, tPart] = isoMinute.split('T');
    return parseDateTimeMs(dPart, (tPart || DEFAULT_START_TIME).slice(0, 5));
  }
  const parsed = Date.parse(isoMinute);
  return Number.isNaN(parsed) ? parseDateTimeMs('2026-11-30', DEFAULT_START_TIME) : parsed;
}

export function formatMsToDateAndTime(ms) {
  const dt = new Date(ms);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  return {
    date: `${y}-${m}-${d}`,
    time: `${hh}:${mm}`
  };
}

export function formatLocalISO(dt) {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysISO(isoDate, deltaDays) {
  const [y, m, d] = (isoDate || '2026-11-30').split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + deltaDays);
  return formatLocalISO(dt);
}

export function getMondayOfISO(isoDate) {
  const [y, m, d] = (isoDate || '2026-11-30').split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const day = dt.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  dt.setDate(dt.getDate() + diff);
  return dt;
}

function resolveMigratedType(raw) {
  const rawType = String(raw.type || 'TBT').toUpperCase();
  if (rawType === 'RBT' || rawType === 'TLT') {
    return rawType;
  }

  // Eliminazione DBT: tutte le DBT vengono convertite in TBT!
  if (rawType === 'DBT') {
    return 'TBT';
  }

  // Migrazione trasparente da UBT / UDBT (V1 & V2)
  if (rawType === 'UBT' || rawType === 'UDBT') {
    const urgTotalDays = (Number(raw.urgencyWeeks) || 0) * 7 + (Number(raw.urgencyDays) || 0);
    if (urgTotalDays >= 365 || (!raw.urgencyMaxDate && urgTotalDays === 0 && !raw.urgency)) {
      return 'TLT';
    }
    return 'TBT';
  }

  // Migrazione da TBT multi-giorno legacy -> RBT
  const sDate = raw.startDate || raw.date;
  const eDate = raw.endDate;
  if (raw.endMode === 'endDateTime' && sDate && eDate && eDate > sDate) {
    return 'RBT';
  }

  return 'TBT';
}

function extractPreservedDurationMin(raw) {
  if (typeof raw.durationMinutes === 'number' && raw.durationMinutes >= 1) {
    return Math.round(raw.durationMinutes);
  }
  if (typeof raw.duration === 'string' && LEGACY_DURATION_MIN_MAP[raw.duration]) {
    return LEGACY_DURATION_MIN_MAP[raw.duration];
  }
  return null;
}

// Normalizza e valida le 3 tipologie: RBT | TBT | TLT
export function normalizeTask(raw) {
  const id = raw.id || `tsk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const rawTypeUpper = String(raw.type || 'TBT').toUpperCase();
  const rawWasDbt = rawTypeUpper === 'DBT' || rawTypeUpper === 'UBT' || rawTypeUpper === 'UDBT';
  const type = resolveMigratedType(raw);

  const name = String(raw.name || '').trim() || 'Task senza titolo';
  const location = String(raw.location || '').trim();
  const description = String(raw.description || '').trim();

  const rawTags = Array.isArray(raw.tags) ? raw.tags.filter(Boolean) : [];
  const hasComplete = rawTags.includes(SYS_TAG_COMPLETE);
  const customTags = Array.from(
    new Set(rawTags.filter((t) => t !== SYS_TAG_COMPLETE && t !== SYS_TAG_INCOMPLETE))
  );
  const statusTag = hasComplete ? SYS_TAG_COMPLETE : SYS_TAG_INCOMPLETE;

  const nowIso = new Date().toISOString();
  const createdAt = raw.createdAt || nowIso;
  const updatedAt = raw.updatedAt || nowIso;
  const preservedDur = extractPreservedDurationMin(raw);

  // === 1. RBT: Range-Based-Task (data/ora inizio + data/ora fine o durata su ALMENO 2 giorni diversi) ===
  if (type === 'RBT') {
    const startDate = raw.startDate || raw.date || getRomeWallClockNow().date;
    const startTime = (raw.startTime || raw.time || DEFAULT_START_TIME).slice(0, 5);
    const startMs = parseDateTimeMs(startDate, startTime);
    const minNextDay = addDaysISO(startDate, 1);

    const endMode = raw.endMode === 'duration' ? 'duration' : 'endDateTime';
    let endDate;
    let endTime;
    let rbtDurationMin;

    if (endMode === 'duration') {
      const minRequiredMin = (1440 - timeStrToMinutes(startTime)) + 1;
      rbtDurationMin = Math.max(minRequiredMin, Math.round(Number(raw.rbtDurationMin || raw.durationMinutes) || 1440));
      const endObj = formatMsToDateAndTime(startMs + rbtDurationMin * MIN_MS);
      endDate = endObj.date > startDate ? endObj.date : minNextDay;
      endTime = endObj.date > startDate ? endObj.time : DEFAULT_START_TIME;
    } else {
      endDate = (raw.endDate && raw.endDate > startDate) ? raw.endDate : minNextDay;
      endTime = (raw.endTime || '18:00').slice(0, 5);
      const endMs = parseDateTimeMs(endDate, endTime);
      rbtDurationMin = Math.max(1, Math.round((endMs - startMs) / MIN_MS));
    }

    return {
      id,
      type: 'RBT',
      name,
      location,
      description,
      tags: [statusTag, ...customTags],
      allDay: false,
      startDate,
      startTime,
      endMode,
      tbtDurationMin: null,
      rbtDurationMin,
      endDate,
      endTime,
      durationMinutes: preservedDur,
      isDemo: Boolean(raw.isDemo),
      createdAt,
      updatedAt
    };
  }

  // === 2. TBT: Time-Based-Task (durata libera >= 1 min entro la stessa giornata, oppure "Tutto il giorno" 24h) ===
  if (type === 'TBT') {
    // Migrazione da DBT -> la data/ora di scadenza diventa la data/ora della TBT; la data di creazione viene eliminata!
    if (rawWasDbt) {
      let targetDate = raw.endDate || raw.urgencyMaxDate || null;
      let targetTime = (raw.endTime || raw.urgencyMaxTime || DEFAULT_START_TIME).slice(0, 5);

      if (!targetDate) {
        let totalDays = 1;
        if (typeof raw.urgencyWeeks === 'number' || typeof raw.urgencyDays === 'number') {
          totalDays = Math.max(1, (Number(raw.urgencyWeeks) || 0) * 7 + (Number(raw.urgencyDays) || 0));
        } else if (raw.urgency && LEGACY_URGENCY_MAP[raw.urgency]) {
          totalDays = LEGACY_URGENCY_MAP[raw.urgency].weeks * 7 + LEGACY_URGENCY_MAP[raw.urgency].days;
        }
        const originMs = raw.urgencyOriginIso ? parseIsoMinuteMs(raw.urgencyOriginIso) : Date.now();
        const derived = formatMsToDateAndTime(originMs + totalDays * DAY_MS);
        targetDate = derived.date;
        targetTime = derived.time;
      }

      const startMin = Math.min(1439, Math.max(0, timeStrToMinutes(targetTime)));
      const startTime = minutesToTimeStr(startMin);
      const maxSameDayMin = Math.max(1, 1440 - startMin);
      const tbtDurationMin = Math.min(maxSameDayMin, Math.max(1, preservedDur || 15));
      const endMin = startMin + tbtDurationMin;
      const endTime = endMin >= 1440 ? '23:59' : minutesToTimeStr(endMin);

      return {
        id,
        type: 'TBT',
        name,
        location,
        description,
        tags: [statusTag, ...customTags],
        allDay: false,
        startDate: targetDate,
        startTime,
        endMode: 'duration',
        tbtDurationMin,
        rbtDurationMin: null,
        endDate: targetDate,
        endTime,
        durationMinutes: preservedDur,
        isDemo: Boolean(raw.isDemo),
        updatedAt
      };
    }

    const startDate = raw.startDate || raw.date || getRomeWallClockNow().date;
    const allDay = Boolean(raw.allDay) || raw.endMode === 'allDay';

    if (allDay) {
      return {
        id,
        type: 'TBT',
        name,
        location,
        description,
        tags: [statusTag, ...customTags],
        allDay: true,
        startDate,
        startTime: '00:00',
        endMode: 'allDay',
        tbtDurationMin: 1440,
        rbtDurationMin: null,
        endDate: startDate,
        endTime: '23:59',
        durationMinutes: preservedDur,
        isDemo: Boolean(raw.isDemo),
        ...(raw.createdAt ? { createdAt: raw.createdAt } : {}),
        updatedAt
      };
    }

    // Durata libera al singolo minuto (>= 1 min, entro la stessa giornata)
    const rawStartMin = timeStrToMinutes(raw.startTime || raw.time || DEFAULT_START_TIME);
    const startMin = Math.min(1439, Math.max(0, rawStartMin));
    const startTime = minutesToTimeStr(startMin);
    const maxSameDayMin = Math.max(1, 1440 - startMin);

    const endMode = (raw.endMode === 'endTime' || (raw.endMode === 'endDateTime' && raw.endDate === startDate))
      ? 'endTime'
      : 'duration';

    let tbtDurationMin = 15;
    let endTime = minutesToTimeStr(Math.min(1439, startMin + 15));

    if (endMode === 'endTime') {
      const rawEndStr = (raw.endTime || minutesToTimeStr(Math.min(1439, startMin + 15))).slice(0, 5);
      const rawEndMin = rawEndStr === '23:59' ? 1440 : timeStrToMinutes(rawEndStr);
      const spanMin = Math.min(maxSameDayMin, Math.max(1, rawEndMin - startMin));
      const endMin = startMin + spanMin;
      endTime = endMin >= 1440 ? '23:59' : minutesToTimeStr(endMin);
      tbtDurationMin = spanMin;
    } else {
      const requestedDur = Math.max(1, Math.round(Number(raw.tbtDurationMin) || 15));
      tbtDurationMin = Math.min(maxSameDayMin, requestedDur);
      const endMin = startMin + tbtDurationMin;
      endTime = endMin >= 1440 ? '23:59' : minutesToTimeStr(endMin);
    }

    return {
      id,
      type: 'TBT',
      name,
      location,
      description,
      tags: [statusTag, ...customTags],
      allDay: false,
      startDate,
      startTime,
      endMode,
      tbtDurationMin,
      rbtDurationMin: null,
      endDate: startDate,
      endTime,
      durationMinutes: preservedDur,
      isDemo: Boolean(raw.isDemo),
      ...(raw.createdAt ? { createdAt: raw.createdAt } : {}),
      updatedAt
    };
  }

  // === 3. TLT: Time-Less-Task (nessun limite inf/sup; creazione automatica + durata massima ipotetica) ===
  const durationMinutes = preservedDur || 15;

  return {
    id,
    type: 'TLT',
    name,
    location,
    description,
    tags: [statusTag, ...customTags],
    allDay: false,
    startDate: null,
    startTime: null,
    endMode: null,
    tbtDurationMin: null,
    rbtDurationMin: null,
    endDate: null,
    endTime: null,
    durationMinutes,
    isDemo: Boolean(raw.isDemo),
    createdAt,
    updatedAt
  };
}

export function isTaskCompleted(task) {
  return Array.isArray(task.tags) && task.tags.includes(SYS_TAG_COMPLETE);
}

export function getCustomTagObjects(task, allTags) {
  const tagMap = new Map(allTags.map((t) => [t.id, t]));
  return (task.tags || [])
    .filter((id) => id !== SYS_TAG_COMPLETE && id !== SYS_TAG_INCOMPLETE)
    .map((id) => tagMap.get(id))
    .filter(Boolean);
}

export function getTaskRangeMs(task) {
  if (task.type === 'TLT') {
    return { startMs: 0, endMs: Math.max(1, Number(task.durationMinutes) || 15) * MIN_MS };
  }

  if (task.type === 'TBT') {
    const dayStartMs = parseDateTimeMs(task.startDate, '00:00');
    const dayEndMs = parseDateTimeMs(addDaysISO(task.startDate, 1), '00:00');
    if (task.allDay) {
      return { startMs: dayStartMs, endMs: dayEndMs };
    }
    const startMs = parseDateTimeMs(task.startDate, task.startTime || DEFAULT_START_TIME);
    if (task.endMode === 'duration') {
      const durMin = Math.max(1, Number(task.tbtDurationMin) || 15);
      return { startMs, endMs: Math.min(dayEndMs, startMs + durMin * MIN_MS) };
    }
    const rawEndMs = task.endTime === '23:59'
      ? dayEndMs
      : parseDateTimeMs(task.startDate, task.endTime || '08:45');
    return { startMs, endMs: Math.min(dayEndMs, Math.max(startMs + 1 * MIN_MS, rawEndMs)) };
  }

  // RBT
  const startMs = parseDateTimeMs(task.startDate, task.startTime || DEFAULT_START_TIME);
  if (task.type === 'RBT' && task.endMode === 'duration') {
    const durMin = Math.max(1, Number(task.rbtDurationMin) || 1440);
    return { startMs, endMs: startMs + durMin * MIN_MS };
  }
  const endMs = Math.max(startMs + 1 * MIN_MS, parseDateTimeMs(task.endDate || task.startDate, task.endTime || '18:00'));
  return { startMs, endMs };
}

export function doesTbtTouchDate(task, isoDate) {
  if (task.type !== 'TBT') return false;
  return task.startDate === isoDate;
}

export function doesRbtTouchDate(task, isoDate) {
  if (task.type !== 'RBT') return false;
  if (!task.startDate || !task.endDate) return false;
  return task.startDate <= isoDate && task.endDate >= isoDate;
}

export function doesRbtOverlapRange(task, rangeStartISO, rangeEndISO) {
  if (task.type !== 'RBT') return false;
  if (!task.startDate || !task.endDate) return false;
  return task.startDate <= rangeEndISO && task.endDate >= rangeStartISO;
}

export function decomposeMinutes(totalMinutes) {
  let rem = Math.max(0, Math.round(Number(totalMinutes) || 0));
  const weeks = Math.floor(rem / 10080);
  rem %= 10080;
  const days = Math.floor(rem / 1440);
  rem %= 1440;
  const hours = Math.floor(rem / 60);
  const minutes = rem % 60;
  return { weeks, days, hours, minutes };
}

export function composeMinutes({ weeks = 0, days = 0, hours = 0, minutes = 0 }) {
  return (
    Math.max(0, Math.floor(Number(weeks) || 0)) * 10080 +
    Math.max(0, Math.floor(Number(days) || 0)) * 1440 +
    Math.max(0, Math.floor(Number(hours) || 0)) * 60 +
    Math.max(0, Math.floor(Number(minutes) || 0))
  );
}

export function formatMinutesCompact(totalMinutes) {
  const { weeks, days, hours, minutes } = decomposeMinutes(totalMinutes);
  const parts = [];
  if (weeks > 0) parts.push(`${weeks}sett`);
  if (days > 0) parts.push(`${days}g`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  return parts.length > 0 ? parts.join(' ') : '1m';
}

export function formatMinutesHuman(totalMinutes) {
  const { weeks, days, hours, minutes } = decomposeMinutes(totalMinutes);
  const parts = [];
  if (weeks > 0) parts.push(weeks === 1 ? '1 settimana' : `${weeks} settimane`);
  if (days > 0) parts.push(days === 1 ? '1 giorno' : `${days} giorni`);
  if (hours > 0) parts.push(hours === 1 ? '1 ora' : `${hours} ore`);
  if (minutes > 0) parts.push(`${minutes} min`);
  return parts.length > 0 ? parts.join(', ') : '1 min';
}

export function formatShortDate(iso) {
  if (!iso) return '';
  const [, m, d] = iso.split('-').map(Number);
  return `${d} ${IT_MONTHS_3[(m || 1) - 1]}`;
}

export function formatTaskScheduleLabel(task) {
  if (task.type === 'TBT') {
    if (task.allDay) {
      return `${formatShortDate(task.startDate)} · Tutto il giorno`;
    }
    if (task.endMode === 'duration') {
      return `${formatShortDate(task.startDate)} · ${task.startTime} (${formatMinutesCompact(task.tbtDurationMin)})`;
    }
    return `${formatShortDate(task.startDate)} · ${task.startTime}–${task.endTime}`;
  }

  if (task.type === 'RBT') {
    return `${formatShortDate(task.startDate)} ${task.startTime} → ${formatShortDate(task.endDate)} ${task.endTime}`;
  }

  return `Max ${formatMinutesHuman(task.durationMinutes)}`;
}

// Etichetta compatta dentro la barra Gantt (senza ripetere il titolo task)
export function formatGanttBarTimeOnly(task) {
  if (task.type === 'TBT') {
    if (task.allDay) return 'Tutto il giorno';
    return `${task.startTime}–${task.endTime}`;
  }
  return `${formatShortDate(task.startDate)} ${task.startTime} → ${formatShortDate(task.endDate)} ${task.endTime}`;
}

export const formatTbtScheduleLabel = formatTaskScheduleLabel;

// Sistema di filtri (ricerca solo per nome + spunta "mostra completate" + filtri positivi/negativi per Tag e Luoghi)
export function filterTasks(tasks, _allTags, uiState, targetTypes) {
  const q = (uiState.searchQuery || '').trim().toLowerCase();
  const incTags = uiState.includedTagIds || [];
  const excTags = uiState.excludedTagIds || [];
  const incLocs = uiState.includedLocations || [];
  const excLocs = uiState.excludedLocations || [];
  const matchMode = uiState.tagMatchMode || 'AND';
  const showCompleted = uiState.showCompleted !== false;
  const explicitlyWantComplete = incTags.includes(SYS_TAG_COMPLETE);

  const allowedTypes = Array.isArray(targetTypes)
    ? targetTypes
    : (targetTypes ? [targetTypes] : null);

  return tasks.filter((t) => {
    if (allowedTypes && !allowedTypes.includes(t.type)) return false;

    if (!showCompleted && !explicitlyWantComplete && isTaskCompleted(t)) {
      return false;
    }

    if (q && !t.name.toLowerCase().includes(q)) {
      return false;
    }

    if (excTags.length > 0) {
      if (excTags.some((tagId) => t.tags.includes(tagId))) return false;
    }

    if (incTags.length > 0) {
      if (matchMode === 'OR') {
        if (!incTags.some((tagId) => t.tags.includes(tagId))) return false;
      } else {
        if (!incTags.every((tagId) => t.tags.includes(tagId))) return false;
      }
    }

    const locKey = (t.location || '').trim();

    if (excLocs.length > 0) {
      for (const ex of excLocs) {
        if (ex === '__EMPTY__' && locKey === '') return false;
        if (ex.toLowerCase() === locKey.toLowerCase() && locKey !== '') return false;
      }
    }

    if (incLocs.length > 0) {
      const matchesAnyLoc = incLocs.some((inc) => {
        if (inc === '__EMPTY__') return locKey === '';
        return locKey !== '' && inc.toLowerCase() === locKey.toLowerCase();
      });
      if (!matchesAnyLoc) return false;
    }

    return true;
  });
}

export function sortTasks(tasks, allTags, sortBy = 'natural', sortDir = 'asc', contextType = 'TBT') {
  const dir = sortDir === 'desc' ? -1 : 1;
  const tagMap = new Map(allTags.map((t, idx) => [t.id, { name: t.name, folderId: t.folderId || '', idx }]));

  const getFirstTagLabel = (task) => {
    const names = (task.tags || [])
      .filter((id) => id !== SYS_TAG_COMPLETE && id !== SYS_TAG_INCOMPLETE)
      .map((id) => tagMap.get(id)?.name)
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b, 'it'));
    return names[0] || '\uffff';
  };

  const getEffectiveDurationMin = (task) => {
    if (task.type === 'TLT') return Number(task.durationMinutes) || 15;
    const { startMs, endMs } = getTaskRangeMs(task);
    return Math.round((endMs - startMs) / MIN_MS);
  };

  return [...tasks].sort((a, b) => {
    // Regola TLT: le task completate stanno SEMPRE sotto a quelle da completare, qualunque sia l'ordinamento richiesto!
    if (contextType === 'TLT' || (a.type === 'TLT' && b.type === 'TLT')) {
      const doneA = isTaskCompleted(a) ? 1 : 0;
      const doneB = isTaskCompleted(b) ? 1 : 0;
      if (doneA !== doneB) return doneA - doneB;
    }

    let cmp = 0;

    switch (sortBy) {
      case 'urgency': {
        if (a.type === 'TLT' && b.type === 'TLT') {
          cmp = (Date.parse(a.createdAt || '') || 0) - (Date.parse(b.createdAt || '') || 0);
        } else {
          cmp = getTaskRangeMs(a).startMs - getTaskRangeMs(b).startMs;
        }
        break;
      }

      case 'duration': {
        cmp = getEffectiveDurationMin(a) - getEffectiveDurationMin(b);
        break;
      }

      case 'tags':
        cmp = getFirstTagLabel(a).localeCompare(getFirstTagLabel(b), 'it');
        break;

      case 'location': {
        const la = a.location || '\uffff';
        const lb = b.location || '\uffff';
        cmp = la.localeCompare(lb, 'it');
        break;
      }

      case 'status':
        cmp = (isTaskCompleted(a) ? 1 : 0) - (isTaskCompleted(b) ? 1 : 0);
        break;

      case 'alpha':
        cmp = a.name.localeCompare(b.name, 'it');
        break;

      case 'natural':
      default: {
        const effType = a.type || contextType;
        if (effType === 'TLT') {
          cmp = (Number(a.durationMinutes) || 15) - (Number(b.durationMinutes) || 15);
        } else if (effType === 'TBT') {
          const allA = a.allDay ? 0 : 1;
          const allB = b.allDay ? 0 : 1;
          cmp = allA - allB;
          if (cmp === 0) {
            const ra = getTaskRangeMs(a);
            const rb = getTaskRangeMs(b);
            cmp = ra.startMs - rb.startMs;
            if (cmp === 0) cmp = ra.endMs - rb.endMs;
          }
        } else {
          const ra = getTaskRangeMs(a);
          const rb = getTaskRangeMs(b);
          cmp = ra.startMs - rb.startMs;
          if (cmp === 0) cmp = ra.endMs - rb.endMs;
        }
        break;
      }
    }

    if (cmp === 0) {
      cmp = a.name.localeCompare(b.name, 'it');
    }
    return cmp * dir;
  });
}

// Suggerimenti Luoghi ordinati per (1) compatibilità parola + (2) frequenza di utilizzo
export function rankLocationSuggestions(query, tasks, extraUsage = {}) {
  const counts = new Map();

  for (const t of tasks) {
    const loc = (t.location || '').trim();
    if (!loc) continue;
    const key = loc.toLowerCase();
    const cur = counts.get(key);
    if (cur) {
      cur.count += 1;
      cur.display = loc;
    } else {
      counts.set(key, { display: loc, count: 1 });
    }
  }

  for (const [rawName, histCount] of Object.entries(extraUsage || {})) {
    const loc = String(rawName || '').trim();
    if (!loc) continue;
    const key = loc.toLowerCase();
    const cur = counts.get(key);
    if (cur) {
      cur.count = Math.max(cur.count, Number(histCount) || 0);
    } else if ((Number(histCount) || 0) > 0) {
      counts.set(key, { display: loc, count: Number(histCount) });
    }
  }

  const q = String(query || '').trim().toLowerCase();
  const candidates = [];

  for (const [, entry] of counts) {
    const low = entry.display.toLowerCase();
    let tier = 0;

    if (!q) {
      tier = 1;
    } else if (low === q) {
      tier = 4;
    } else if (low.startsWith(q)) {
      tier = 3;
    } else {
      const tokens = low.split(/[\s\-_/.,()]+/).filter(Boolean);
      if (tokens.some((tk) => tk.startsWith(q))) {
        tier = 2;
      } else if (low.includes(q)) {
        tier = 1;
      }
    }

    if (tier > 0) {
      candidates.push({
        location: entry.display,
        count: entry.count,
        tier
      });
    }
  }

  candidates.sort((a, b) => {
    if (b.tier !== a.tier) return b.tier - a.tier;
    if (b.count !== a.count) return b.count - a.count;
    return a.location.localeCompare(b.location, 'it');
  });

  return candidates;
}

// Suggerimenti durate TLT in base a cosa si è creato in precedenza, in ordine di utilizzo
export function getDurationSuggestions(tasks, extraDurationUsage = {}) {
  const freq = new Map();

  for (const t of tasks) {
    if ((t.type === 'TLT' || t.durationMinutes >= 1) && t.durationMinutes >= 1) {
      const m = Math.round(t.durationMinutes);
      freq.set(m, (freq.get(m) || 0) + 1);
    }
  }

  for (const [minKey, c] of Object.entries(extraDurationUsage || {})) {
    const m = Math.round(Number(minKey));
    if (m >= 1 && Number(c) > 0) {
      freq.set(m, Math.max(freq.get(m) || 0, Number(c)));
    }
  }

  return Array.from(freq.entries())
    .map(([minutes, count]) => ({
      minutes,
      count,
      label: formatMinutesCompact(minutes),
      humanLabel: formatMinutesHuman(minutes)
    }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.minutes - b.minutes;
    });
}

// Vista Mensile (6 settimane fisse = 42 giorni):
// Vince sempre il mese di cui si vedono più giorni;
// se due mesi condividono il 50% (3 settimane e 3 settimane), vince il mese NON visto in precedenza!
export function computeWinningMonth(mondayISO, prevMonthKey = null) {
  const [y, m, d] = mondayISO.split('-').map(Number);
  const dayCounts = new Map();

  for (let i = 0; i < 42; i++) {
    const dt = new Date(y, m - 1, d + i);
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    dayCounts.set(key, (dayCounts.get(key) || 0) + 1);
  }

  const ranked = Array.from(dayCounts.entries())
    .map(([key, days]) => ({ key, days }))
    .sort((a, b) => b.days - a.days);

  if (ranked.length >= 2 && ranked[0].days === ranked[1].days) {
    if (prevMonthKey === ranked[0].key) return ranked[1].key;
    if (prevMonthKey === ranked[1].key) return ranked[0].key;
  }

  return ranked[0]?.key || prevMonthKey || '2026-11';
}

export function getMonthFirstGridMondayISO(year, month1Based) {
  const firstIso = `${year}-${String(month1Based).padStart(2, '0')}-01`;
  return formatLocalISO(getMondayOfISO(firstIso));
}

export function createDemoTasks(todayISO) {
  return [
    normalizeTask({
      id: 'demo_tbt_1',
      type: 'TBT',
      name: 'Sessione di progettazione peaceofmind.exe',
      location: 'Studio',
      description: 'Esempio di task Time-Based con durata entro la giornata.',
      startDate: todayISO,
      startTime: '08:30',
      endMode: 'duration',
      tbtDurationMin: 60,
      tags: [SYS_TAG_INCOMPLETE, 'tag_lavoro'],
      isDemo: true
    }),
    normalizeTask({
      id: 'demo_rbt_1',
      type: 'RBT',
      name: 'Revisione progetto multi-giorno',
      location: 'Studio',
      description: 'Esempio di task Range-Based su più giorni (vista Gantt).',
      startDate: todayISO,
      startTime: '08:30',
      endMode: 'endDateTime',
      endDate: addDaysISO(todayISO, 4),
      endTime: '18:00',
      tags: [SYS_TAG_INCOMPLETE, 'tag_lavoro'],
      isDemo: true
    }),
    normalizeTask({
      id: 'demo_tlt_1',
      type: 'TLT',
      name: 'Sistema quel cassetto rimandato da mesi',
      location: 'Camera',
      description: 'Task Timeless ordinabile per durata massima ipotetica.',
      durationMinutes: 15,
      tags: [SYS_TAG_INCOMPLETE, 'tag_casa'],
      isDemo: true
    })
  ];
}
