import { MobileStore, showMobileToast } from './mobileStore.js';
import { icon } from '../core/icons.js';
import { escapeHtml } from '../core/dom.js';
import { DEFAULT_START_TIME, IT_MONTHS_3, TBT_QUICK_DURATIONS } from '../modules/tasks/constants.js';
import {
  SYS_TAG_COMPLETE,
  SYS_TAG_INCOMPLETE,
  normalizeTask,
  isTaskCompleted,
  getCustomTagObjects,
  getTaskRangeMs,
  sortTasks,
  formatLocalISO,
  addDaysISO,
  getMondayOfISO,
  parseDateTimeMs,
  rankLocationSuggestions
} from '../modules/tasks/taskModel.js';

const DOW_SHORT = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];
const IT_MONTHS_FULL = [
  'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno',
  'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'
];

function formatItalianDayHeader(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const dow = dt.toLocaleDateString('it-IT', { weekday: 'short' });
  return `${dow} ${d} ${IT_MONTHS_3[(m || 1) - 1]} ${y}`;
}

function formatShortISO(iso) {
  if (!iso) return '';
  const [y, m, d] = String(iso).split('-').map(Number);
  return `${d} ${IT_MONTHS_3[(m || 1) - 1]}`;
}

function formatDurationCompact(mins) {
  const m = Math.max(1, Math.round(Number(mins) || 15));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem ? `${h}h ${rem}m` : `${h}h`;
}

function getBaseFilteredTasks() {
  const ui = MobileStore.taskUI;
  const q = String(ui.search || '').trim().toLowerCase();
  const locSet = new Set(ui.filterLocations || []);
  const tagSet = new Set(ui.filterTags || []);
  const tagMap = new Map(MobileStore.tags.map((t) => [t.id, t.name.toLowerCase()]));

  return MobileStore.tasks.filter((t) => {
    if (!ui.showCompleted && isTaskCompleted(t)) return false;

    if (locSet.size > 0) {
      const loc = (t.location || '').trim();
      if (!locSet.has(loc)) return false;
    }

    if (tagSet.size > 0) {
      const taskTagIds = new Set(t.tags || []);
      let hit = false;
      for (const req of tagSet) {
        if (taskTagIds.has(req)) { hit = true; break; }
      }
      if (!hit) return false;
    }

    if (q) {
      const inName = (t.name || '').toLowerCase().includes(q);
      const inLoc = (t.location || '').toLowerCase().includes(q);
      const inDesc = (t.description || '').toLowerCase().includes(q);
      const inTags = (t.tags || []).some((id) => (tagMap.get(id) || '').includes(q));
      if (!inName && !inLoc && !inDesc && !inTags) return false;
    }

    return true;
  });
}

function taskCoversDate(task, isoDate) {
  if (task.type === 'TBT') {
    return task.startDate === isoDate;
  }
  if (task.type === 'RBT') {
    const start = task.startDate || '';
    const end = task.endDate || start;
    return isoDate >= start && isoDate <= end;
  }
  return false;
}

function getTimeBadgeForTask(task) {
  if (task.type === 'TLT') {
    return formatDurationCompact(task.durationMinutes || 15);
  }
  if (task.type === 'TBT') {
    if (task.allDay) return 'Tutto il giorno';
    const { startMs, endMs } = getTaskRangeMs(task);
    const durMin = Math.max(1, Math.round((endMs - startMs) / 60000));
    const endDt = new Date(endMs);
    const endH = String(endDt.getHours()).padStart(2, '0');
    const endM = String(endDt.getMinutes()).padStart(2, '0');
    const endLabel = endMs % 86400000 === 0 && task.endTime === '23:59' ? '23:59' : `${endH}:${endM}`;
    return `${task.startTime || DEFAULT_START_TIME}–${endLabel} · ${formatDurationCompact(durMin)}`;
  }
  // RBT
  return `${formatShortISO(task.startDate)} → ${formatShortISO(task.endDate)}`;
}

function renderTaskCardHtml(task) {
  const done = isTaskCompleted(task);
  const customTags = getCustomTagObjects(task, MobileStore.tags);
  const timeBadge = getTimeBadgeForTask(task);
  const isRbt = task.type === 'RBT';

  return `
    <div class="m-task-card ${done ? 'completed' : ''} ${isRbt ? 'rbt-card' : ''}" data-task-id="${escapeHtml(task.id)}">
      <button type="button" class="m-task-check ${done ? 'checked' : ''}" data-toggle-task="${escapeHtml(task.id)}" aria-label="Completa task">
        ${done ? icon('check', 'icon-sm') : ''}
      </button>
      <div class="m-task-body">
        <div class="m-task-title">${escapeHtml(task.name)}</div>
        <div class="m-task-meta">
          <span class="m-task-time">${escapeHtml(timeBadge)}</span>
          ${task.location ? `<span>${icon('pin', 'icon-sm')} ${escapeHtml(task.location)}</span>` : ''}
          ${customTags.slice(0, 3).map((tg) => `<span class="m-tag-chip">#${escapeHtml(tg.name)}</span>`).join('')}
          ${customTags.length > 3 ? `<span class="m-tag-chip">+${customTags.length - 3}</span>` : ''}
        </div>
      </div>
    </div>
  `;
}

function renderDayTasksContent(dateISO, baseTasks, typeMode) {
  const showTbt = typeMode === 'TBT' || typeMode === 'OVERALL';
  const showRbt = typeMode === 'RBT' || typeMode === 'OVERALL';

  const tbtToday = showTbt
    ? sortTasks(baseTasks.filter((t) => t.type === 'TBT' && taskCoversDate(t, dateISO)), MobileStore.tags, 'natural', 'asc', 'TBT')
    : [];
  const rbtToday = showRbt
    ? sortTasks(baseTasks.filter((t) => t.type === 'RBT' && taskCoversDate(t, dateISO)), MobileStore.tags, 'natural', 'asc', 'RBT')
    : [];

  const allDayTasks = tbtToday.filter((t) => t.allDay);
  const timedTasks = tbtToday.filter((t) => !t.allDay);

  if (tbtToday.length === 0 && rbtToday.length === 0) {
    return `
      <div class="m-empty">
        <div>${icon('calendar', 'icon-lg')}</div>
        <div>Nessuna task per questa giornata.</div>
      </div>
    `;
  }

  let html = '';

  if (showTbt && (allDayTasks.length > 0 || timedTasks.length > 0)) {
    if (allDayTasks.length > 0) {
      html += `<div class="m-allday-divider">Tutto il giorno (${allDayTasks.length})</div>`;
      html += `<div class="m-task-list">${allDayTasks.map(renderTaskCardHtml).join('')}</div>`;
      if (timedTasks.length > 0) {
        html += `<div class="m-allday-divider">Con orario (${timedTasks.length})</div>`;
      }
    }
    if (timedTasks.length > 0) {
      html += `<div class="m-task-list">${timedTasks.map(renderTaskCardHtml).join('')}</div>`;
    }
  }

  if (showRbt && rbtToday.length > 0) {
    html += `<div class="m-allday-divider">Range-Based (${rbtToday.length})</div>`;
    html += `<div class="m-task-list">${rbtToday.map(renderTaskCardHtml).join('')}</div>`;
  }

  return html;
}

export function renderMobileTasks(container) {
  const ui = MobileStore.taskUI;
  const todayISO = formatLocalISO(new Date());
  const baseTasks = getBaseFilteredTasks();
  const activeFiltersCount = (ui.filterLocations?.length || 0) + (ui.filterTags?.length || 0);

  // TLT ha solo vista Lista; RBT ha Lista o Giorno/Settimana
  const isTLT = ui.typeMode === 'TLT';
  const effectiveView = isTLT ? 'list' : (ui.typeMode === 'RBT' && ui.view === 'month' ? 'list' : ui.view);

  let bodyHtml = '';

  if (isTLT) {
    const tltTasks = sortTasks(
      baseTasks.filter((t) => t.type === 'TLT'),
      MobileStore.tags,
      'natural',
      'asc',
      'TLT'
    );
    bodyHtml = tltTasks.length === 0
      ? `<div class="m-empty"><div>${icon('tasks', 'icon-lg')}</div><div>Nessuna task Timeless trovata.</div></div>`
      : `<div class="m-task-list">${tltTasks.map(renderTaskCardHtml).join('')}</div>`;
  } else if (ui.typeMode === 'RBT' && effectiveView === 'list') {
    const rbtTasks = sortTasks(
      baseTasks.filter((t) => t.type === 'RBT'),
      MobileStore.tags,
      'natural',
      'asc',
      'RBT'
    );
    bodyHtml = rbtTasks.length === 0
      ? `<div class="m-empty"><div>${icon('calendar', 'icon-lg')}</div><div>Nessuna task Range-Based trovata.</div></div>`
      : `<div class="m-task-list">${rbtTasks.map(renderTaskCardHtml).join('')}</div>`;
  } else if (effectiveView === 'day') {
    bodyHtml = `
      <div class="m-date-nav">
        <button type="button" class="m-icon-btn ghost" id="m-day-prev" aria-label="Giorno precedente">${icon('chevronLeft')}</button>
        <div class="m-date-nav-label">${escapeHtml(formatItalianDayHeader(ui.selectedDate))}</div>
        ${ui.selectedDate !== todayISO ? `<button type="button" class="m-btn m-btn-sm" id="m-day-today">Oggi</button>` : ''}
        <button type="button" class="m-icon-btn ghost" id="m-day-next" aria-label="Giorno successivo">${icon('chevronRight')}</button>
      </div>
      ${renderDayTasksContent(ui.selectedDate, baseTasks, ui.typeMode)}
    `;
  } else if (effectiveView === 'week') {
    const monday = getMondayOfISO(ui.selectedDate);
    const weekDays = [];
    for (let i = 0; i < 7; i++) {
      const dt = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
      const iso = formatLocalISO(dt);
      const count = baseTasks.filter((t) => {
        if (ui.typeMode === 'TBT' && t.type !== 'TBT') return false;
        if (ui.typeMode === 'RBT' && t.type !== 'RBT') return false;
        if (ui.typeMode === 'OVERALL' && t.type !== 'TBT' && t.type !== 'RBT') return false;
        return taskCoversDate(t, iso);
      }).length;
      weekDays.push({ iso, dayNum: dt.getDate(), dow: DOW_SHORT[i], count });
    }
    const weekLabel = `${formatShortISO(weekDays[0].iso)} – ${formatShortISO(weekDays[6].iso)}`;

    bodyHtml = `
      <div class="m-date-nav">
        <button type="button" class="m-icon-btn ghost" id="m-week-prev">${icon('chevronLeft')}</button>
        <div class="m-date-nav-label">${escapeHtml(weekLabel)}</div>
        ${!weekDays.some((d) => d.iso === todayISO) ? `<button type="button" class="m-btn m-btn-sm" id="m-day-today">Oggi</button>` : ''}
        <button type="button" class="m-icon-btn ghost" id="m-week-next">${icon('chevronRight')}</button>
      </div>

      <div class="m-week-strip">
        ${weekDays.map((d) => `
          <button type="button" class="m-week-day-btn ${d.iso === todayISO ? 'today' : ''} ${d.iso === ui.selectedDate ? 'selected' : ''}" data-pick-date="${d.iso}">
            <span class="m-week-dow">${d.dow}</span>
            <span class="m-week-num">${d.dayNum}</span>
            <span class="m-week-count">${d.count > 0 ? d.count : '·'}</span>
          </button>
        `).join('')}
      </div>

      ${renderDayTasksContent(ui.selectedDate, baseTasks, ui.typeMode)}
    `;
  } else {
    // Vista Mensile (in Overall mostra solo TBT come da specifica)
    const [year, month] = ui.selectedDate.split('-').map(Number);
    const firstOfMonth = new Date(year, (month || 1) - 1, 1);
    const firstDow = firstOfMonth.getDay();
    const startOffset = firstDow === 0 ? -6 : 1 - firstDow;
    const gridStart = new Date(year, (month || 1) - 1, 1 + startOffset);

    const cells = [];
    for (let i = 0; i < 42; i++) {
      const dt = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
      const iso = formatLocalISO(dt);
      const inMonth = dt.getMonth() === (month - 1);
      const dayCount = baseTasks.filter((t) => t.type === 'TBT' && t.startDate === iso).length;
      cells.push({ iso, num: dt.getDate(), inMonth, dayCount });
    }

    bodyHtml = `
      <div class="m-date-nav">
        <button type="button" class="m-icon-btn ghost" id="m-month-prev">${icon('chevronLeft')}</button>
        <div class="m-date-nav-label">${IT_MONTHS_FULL[(month || 1) - 1]} ${year}</div>
        <button type="button" class="m-btn m-btn-sm" id="m-day-today">Oggi</button>
        <button type="button" class="m-icon-btn ghost" id="m-month-next">${icon('chevronRight')}</button>
      </div>

      <div class="m-month-grid">
        ${DOW_SHORT.map((d) => `<div class="m-month-dow">${d}</div>`).join('')}
        ${cells.map((c) => `
          <button type="button" class="m-month-cell ${c.inMonth ? '' : 'other-month'} ${c.iso === todayISO ? 'today' : ''} ${c.iso === ui.selectedDate ? 'selected' : ''}" data-pick-date="${c.iso}">
            <span class="m-month-num">${c.num}</span>
            <span class="m-month-dots">
              ${c.dayCount > 0 ? '<span class="m-month-dot"></span>'.repeat(Math.min(3, c.dayCount)) : ''}
            </span>
          </button>
        `).join('')}
      </div>

      <div class="m-section-label">
        <span>${escapeHtml(formatItalianDayHeader(ui.selectedDate))}</span>
        <span>Solo Time-Based</span>
      </div>
      ${renderDayTasksContent(ui.selectedDate, baseTasks, 'TBT')}
    `;
  }

  container.innerHTML = `
    <div class="m-segmented" role="tablist">
      <button type="button" class="m-seg-btn ${ui.typeMode === 'TBT' ? 'active' : ''}" data-type-mode="TBT">TB</button>
      <button type="button" class="m-seg-btn ${ui.typeMode === 'RBT' ? 'active' : ''}" data-type-mode="RBT">RB</button>
      <button type="button" class="m-seg-btn ${ui.typeMode === 'OVERALL' ? 'active' : ''}" data-type-mode="OVERALL">Overall</button>
      <button type="button" class="m-seg-btn ${ui.typeMode === 'TLT' ? 'active' : ''}" data-type-mode="TLT">TL</button>
    </div>

    ${!isTLT ? `
      <div class="m-segmented">
        <button type="button" class="m-seg-btn ${effectiveView === 'day' ? 'active' : ''}" data-task-view="day">Giorno</button>
        <button type="button" class="m-seg-btn ${effectiveView === 'week' ? 'active' : ''}" data-task-view="week">Settimana</button>
        ${ui.typeMode === 'RBT'
          ? `<button type="button" class="m-seg-btn ${effectiveView === 'list' ? 'active' : ''}" data-task-view="list">Elenco RB</button>`
          : `<button type="button" class="m-seg-btn ${effectiveView === 'month' ? 'active' : ''}" data-task-view="month">Mese</button>`
        }
      </div>
    ` : ''}

    <div class="m-search-row">
      <div class="m-search-box">
        <span class="m-search-ic">${icon('search', 'icon-sm')}</span>
        <input type="text" class="m-input" id="m-task-search" placeholder="Cerca task, luoghi, tag..." value="${escapeHtml(ui.search)}" />
        ${ui.search ? `<button type="button" class="m-search-clear" id="m-task-search-clear">${icon('close', 'icon-sm')}</button>` : ''}
      </div>
      <button type="button" class="m-btn m-btn-sm ${activeFiltersCount > 0 ? 'm-btn-primary' : ''}" id="m-task-filters-btn">
        ${icon('filter', 'icon-sm')}
        <span>${activeFiltersCount > 0 ? `Filtri (${activeFiltersCount})` : 'Filtri'}</span>
      </button>
    </div>

    <div class="m-toolbar-strip">
      <label class="m-check-inline">
        <input type="checkbox" id="m-task-show-done" ${ui.showCompleted ? 'checked' : ''} />
        <span>Mostra task completate</span>
      </label>
      ${activeFiltersCount > 0 ? `<button type="button" class="m-btn m-btn-sm m-btn-ghost" id="m-task-clear-filters">Azzera filtri</button>` : ''}
    </div>

    ${bodyHtml}

    <button type="button" class="m-fab" id="m-fab-new-task" aria-label="Nuova task">
      ${icon('plus', 'icon-lg')}
    </button>
  `;

  // Eventi Switch Tipologia
  container.querySelectorAll('[data-type-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.typeMode = btn.dataset.typeMode;
      if (ui.typeMode === 'RBT' && ui.view === 'month') ui.view = 'list';
      if (ui.typeMode !== 'RBT' && ui.view === 'list') ui.view = 'day';
      MobileStore.notify('task-ui');
    });
  });

  // Eventi Vista
  container.querySelectorAll('[data-task-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.view = btn.dataset.taskView;
      MobileStore.notify('task-ui');
    });
  });

  // Ricerca
  const searchInp = container.querySelector('#m-task-search');
  searchInp?.addEventListener('input', (e) => {
    ui.search = e.target.value;
    const caret = e.target.selectionStart;
    renderMobileTasks(container);
    const nextInp = container.querySelector('#m-task-search');
    if (nextInp) {
      nextInp.focus();
      try { nextInp.setSelectionRange(caret, caret); } catch {}
    }
  });

  container.querySelector('#m-task-search-clear')?.addEventListener('click', () => {
    ui.search = '';
    MobileStore.notify('task-ui');
  });

  container.querySelector('#m-task-show-done')?.addEventListener('change', (e) => {
    ui.showCompleted = e.target.checked;
    MobileStore.notify('task-ui');
  });

  container.querySelector('#m-task-filters-btn')?.addEventListener('click', () => {
    openMobileTaskFilterSheet();
  });

  container.querySelector('#m-task-clear-filters')?.addEventListener('click', () => {
    ui.filterLocations = [];
    ui.filterTags = [];
    MobileStore.notify('task-ui');
  });

  // Navigazione date
  container.querySelector('#m-day-prev')?.addEventListener('click', () => {
    ui.selectedDate = addDaysISO(ui.selectedDate, -1);
    MobileStore.notify('task-ui');
  });
  container.querySelector('#m-day-next')?.addEventListener('click', () => {
    ui.selectedDate = addDaysISO(ui.selectedDate, 1);
    MobileStore.notify('task-ui');
  });
  container.querySelector('#m-week-prev')?.addEventListener('click', () => {
    ui.selectedDate = addDaysISO(ui.selectedDate, -7);
    MobileStore.notify('task-ui');
  });
  container.querySelector('#m-week-next')?.addEventListener('click', () => {
    ui.selectedDate = addDaysISO(ui.selectedDate, 7);
    MobileStore.notify('task-ui');
  });
  container.querySelector('#m-month-prev')?.addEventListener('click', () => {
    const [y, m] = ui.selectedDate.split('-').map(Number);
    const prev = new Date(y, (m || 1) - 2, 1);
    ui.selectedDate = formatLocalISO(prev);
    MobileStore.notify('task-ui');
  });
  container.querySelector('#m-month-next')?.addEventListener('click', () => {
    const [y, m] = ui.selectedDate.split('-').map(Number);
    const next = new Date(y, m || 1, 1);
    ui.selectedDate = formatLocalISO(next);
    MobileStore.notify('task-ui');
  });
  container.querySelector('#m-day-today')?.addEventListener('click', () => {
    ui.selectedDate = todayISO;
    MobileStore.notify('task-ui');
  });

  container.querySelectorAll('[data-pick-date]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.selectedDate = btn.dataset.pickDate;
      MobileStore.notify('task-ui');
    });
  });

  // Completamento task
  container.querySelectorAll('[data-toggle-task]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      MobileStore.toggleTaskCompleted(btn.dataset.toggleTask, btn);
    });
  });

  // Modifica task
  container.querySelectorAll('.m-task-card').forEach((card) => {
    card.addEventListener('click', () => {
      const task = MobileStore.tasks.find((t) => t.id === card.dataset.taskId);
      if (task) openMobileTaskEditor(task);
    });
  });

  // Nuova task
  container.querySelector('#m-fab-new-task')?.addEventListener('click', () => {
    openMobileTaskEditor(null);
  });
}

function openMobileTaskFilterSheet() {
  const host = document.getElementById('mobile-modal-layer');
  if (!host) return;
  const ui = MobileStore.taskUI;

  const locSet = new Set(ui.filterLocations || []);
  const tagSet = new Set(ui.filterTags || []);
  const locations = Array.from(
    new Set(MobileStore.tasks.map((t) => (t.location || '').trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, 'it'));
  const customTags = MobileStore.tags.filter((t) => !t.system);

  const renderSheet = () => {
    host.innerHTML = `
      <div class="m-sheet-backdrop" id="m-filter-backdrop">
        <div class="m-sheet">
          <div class="m-sheet-header">
            <span class="m-sheet-title">Filtri Task</span>
            <button type="button" class="m-icon-btn ghost" id="m-filter-close">${icon('close')}</button>
          </div>
          <div class="m-sheet-body">
            <div class="m-field">
              <span class="m-field-label">Luoghi</span>
              <div class="m-chip-wrap">
                ${locations.length === 0 ? '<span style="font-size:0.78rem; color:var(--fg-muted);">Nessun luogo registrato</span>' : locations.map((loc) => `
                  <button type="button" class="m-chip ${locSet.has(loc) ? 'active' : ''}" data-floc="${escapeHtml(loc)}">${escapeHtml(loc)}</button>
                `).join('')}
              </div>
            </div>
            <div class="m-field">
              <span class="m-field-label">Tag</span>
              <div class="m-chip-wrap">
                ${customTags.map((tg) => `
                  <button type="button" class="m-chip ${tagSet.has(tg.id) ? 'active' : ''}" data-ftag="${escapeHtml(tg.id)}">#${escapeHtml(tg.name)}</button>
                `).join('')}
              </div>
            </div>
          </div>
          <div class="m-sheet-footer">
            <button type="button" class="m-btn m-btn-ghost" id="m-filter-reset">Pulisci</button>
            <button type="button" class="m-btn m-btn-primary" id="m-filter-apply">Applica</button>
          </div>
        </div>
      </div>
    `;

    host.querySelector('#m-filter-backdrop')?.addEventListener('click', (e) => {
      if (e.target.id === 'm-filter-backdrop') host.innerHTML = '';
    });
    host.querySelector('#m-filter-close')?.addEventListener('click', () => { host.innerHTML = ''; });
    host.querySelectorAll('[data-floc]').forEach((b) => {
      b.addEventListener('click', () => {
        const v = b.dataset.floc;
        if (locSet.has(v)) locSet.delete(v); else locSet.add(v);
        renderSheet();
      });
    });
    host.querySelectorAll('[data-ftag]').forEach((b) => {
      b.addEventListener('click', () => {
        const v = b.dataset.ftag;
        if (tagSet.has(v)) tagSet.delete(v); else tagSet.add(v);
        renderSheet();
      });
    });
    host.querySelector('#m-filter-reset')?.addEventListener('click', () => {
      locSet.clear();
      tagSet.clear();
      renderSheet();
    });
    host.querySelector('#m-filter-apply')?.addEventListener('click', () => {
      ui.filterLocations = [...locSet];
      ui.filterTags = [...tagSet];
      host.innerHTML = '';
      MobileStore.notify('task-ui');
    });
  };

  renderSheet();
}

function openMobileTaskEditor(existingTask) {
  const host = document.getElementById('mobile-modal-layer');
  if (!host) return;
  const ui = MobileStore.taskUI;
  const isEdit = Boolean(existingTask);

  const defaultType = isEdit
    ? existingTask.type
    : (ui.typeMode === 'RBT' ? 'RBT' : (ui.typeMode === 'TLT' ? 'TLT' : 'TBT'));

  const draft = {
    type: defaultType,
    name: existingTask?.name || '',
    completed: existingTask ? isTaskCompleted(existingTask) : false,
    startDate: existingTask?.startDate || ui.selectedDate || formatLocalISO(new Date()),
    startTime: existingTask?.startTime || DEFAULT_START_TIME,
    allDay: Boolean(existingTask?.allDay),
    tbtDurationMin: Number(existingTask?.tbtDurationMin) || 30,
    endDate: existingTask?.endDate || addDaysISO(existingTask?.startDate || ui.selectedDate || formatLocalISO(new Date()), 2),
    endTime: existingTask?.endTime || '18:00',
    durationMinutes: Number(existingTask?.durationMinutes) || 30,
    location: existingTask?.location || (!isEdit && ui.filterLocations?.[0] ? ui.filterLocations[0] : ''),
    description: existingTask?.description || '',
    selectedTags: new Set(
      existingTask
        ? (existingTask.tags || []).filter((id) => id !== SYS_TAG_COMPLETE && id !== SYS_TAG_INCOMPLETE)
        : (ui.filterTags || [])
    )
  };

  const customTags = MobileStore.tags.filter((t) => !t.system);
  const topLocations = rankLocationSuggestions('', MobileStore.tasks, MobileStore.settings?.locationUsage).slice(0, 6);

  const close = (cancelled = false) => {
    host.innerHTML = '';
    if (cancelled) showMobileToast(isEdit ? 'Modifiche annullate' : 'Task annullata');
  };

  const renderEditor = () => {
    host.innerHTML = `
      <div class="m-sheet-backdrop" id="m-task-ed-backdrop">
        <div class="m-sheet">
          <div class="m-sheet-header">
            <span class="m-sheet-title">${isEdit ? 'Modifica Task' : 'Nuova Task'}</span>
            <button type="button" class="m-icon-btn ghost" id="m-ed-close">${icon('close')}</button>
          </div>
          <div class="m-sheet-body">
            <div class="m-segmented">
              <button type="button" class="m-seg-btn ${draft.type === 'TBT' ? 'active' : ''}" data-ed-type="TBT">Time-Based</button>
              <button type="button" class="m-seg-btn ${draft.type === 'RBT' ? 'active' : ''}" data-ed-type="RBT">Range-Based</button>
              <button type="button" class="m-seg-btn ${draft.type === 'TLT' ? 'active' : ''}" data-ed-type="TLT">Timeless</button>
            </div>

            <div class="m-field">
              <label class="m-field-label" for="m-ed-name">Nome *</label>
              <input type="text" class="m-input" id="m-ed-name" placeholder="Titolo della task..." value="${escapeHtml(draft.name)}" />
            </div>

            ${draft.type === 'TBT' ? `
              <div class="m-grid-2">
                <div class="m-field">
                  <label class="m-field-label" for="m-ed-date">Giornata</label>
                  <input type="date" class="m-input" id="m-ed-date" value="${escapeHtml(draft.startDate)}" />
                </div>
                <div class="m-field" style="justify-content:flex-end;">
                  <label class="m-check-inline" style="min-height:40px;">
                    <input type="checkbox" id="m-ed-allday" ${draft.allDay ? 'checked' : ''} />
                    <span>Tutto il giorno</span>
                  </label>
                </div>
              </div>

              ${!draft.allDay ? `
                <div class="m-grid-2">
                  <div class="m-field">
                    <label class="m-field-label" for="m-ed-time">Ora inizio</label>
                    <input type="time" class="m-input" id="m-ed-time" value="${escapeHtml(draft.startTime)}" />
                  </div>
                  <div class="m-field">
                    <label class="m-field-label" for="m-ed-dur">Durata (minuti)</label>
                    <input type="number" min="1" max="1440" class="m-input" id="m-ed-dur" value="${draft.tbtDurationMin}" />
                  </div>
                </div>
                <div class="m-chip-wrap">
                  ${TBT_QUICK_DURATIONS.slice(0, 7).map((d) => `
                    <button type="button" class="m-chip ${draft.tbtDurationMin === d.minutes ? 'active' : ''}" data-qdur="${d.minutes}">${d.label}</button>
                  `).join('')}
                </div>
              ` : ''}
            ` : ''}

            ${draft.type === 'RBT' ? `
              <div class="m-grid-2">
                <div class="m-field">
                  <label class="m-field-label" for="m-ed-rbt-sd">Data inizio</label>
                  <input type="date" class="m-input" id="m-ed-rbt-sd" value="${escapeHtml(draft.startDate)}" />
                </div>
                <div class="m-field">
                  <label class="m-field-label" for="m-ed-rbt-st">Ora inizio</label>
                  <input type="time" class="m-input" id="m-ed-rbt-st" value="${escapeHtml(draft.startTime)}" />
                </div>
              </div>
              <div class="m-grid-2">
                <div class="m-field">
                  <label class="m-field-label" for="m-ed-rbt-ed">Data fine</label>
                  <input type="date" class="m-input" id="m-ed-rbt-ed" value="${escapeHtml(draft.endDate)}" />
                </div>
                <div class="m-field">
                  <label class="m-field-label" for="m-ed-rbt-et">Ora fine</label>
                  <input type="time" class="m-input" id="m-ed-rbt-et" value="${escapeHtml(draft.endTime)}" />
                </div>
              </div>
            ` : ''}

            ${draft.type === 'TLT' ? `
              <div class="m-field">
                <label class="m-field-label" for="m-ed-tlt-dur">Durata stimata (minuti)</label>
                <input type="number" min="1" max="10080" class="m-input" id="m-ed-tlt-dur" value="${draft.durationMinutes}" />
              </div>
            ` : ''}

            <div class="m-field">
              <label class="m-field-label" for="m-ed-loc">Luogo</label>
              <input type="text" class="m-input" id="m-ed-loc" placeholder="Casa, Università, Ufficio..." value="${escapeHtml(draft.location)}" />
              ${topLocations.length > 0 ? `
                <div class="m-chip-wrap">
                  ${topLocations.map((l) => `
                    <button type="button" class="m-chip ${draft.location === l.location ? 'active' : ''}" data-pick-loc="${escapeHtml(l.location)}">${escapeHtml(l.location)}</button>
                  `).join('')}
                </div>
              ` : ''}
            </div>

            <div class="m-field">
              <span class="m-field-label">Tag (${draft.selectedTags.size} selezionati)</span>
              <div class="m-chip-wrap">
                ${customTags.map((tg) => `
                  <button type="button" class="m-chip ${draft.selectedTags.has(tg.id) ? 'active' : ''}" data-ed-tag="${escapeHtml(tg.id)}">#${escapeHtml(tg.name)}</button>
                `).join('')}
              </div>
            </div>

            <div class="m-field">
              <label class="m-field-label" for="m-ed-desc">Descrizione</label>
              <textarea class="m-textarea" id="m-ed-desc" placeholder="Note opzionali...">${escapeHtml(draft.description)}</textarea>
            </div>
          </div>
          <div class="m-sheet-footer">
            ${isEdit ? `<button type="button" class="m-btn m-btn-danger" id="m-ed-delete" style="margin-right:auto;">${icon('trash', 'icon-sm')}</button>` : ''}
            <button type="button" class="m-btn m-btn-ghost" id="m-ed-cancel">Annulla</button>
            <button type="button" class="m-btn m-btn-primary" id="m-ed-save">${isEdit ? 'Salva modifiche' : 'Crea task'}</button>
          </div>
        </div>
      </div>
    `;

    const syncInputs = () => {
      const n = host.querySelector('#m-ed-name'); if (n) draft.name = n.value;
      const loc = host.querySelector('#m-ed-loc'); if (loc) draft.location = loc.value;
      const desc = host.querySelector('#m-ed-desc'); if (desc) draft.description = desc.value;
      const d = host.querySelector('#m-ed-date'); if (d) draft.startDate = d.value || draft.startDate;
      const t = host.querySelector('#m-ed-time'); if (t) draft.startTime = t.value || DEFAULT_START_TIME;
      const dur = host.querySelector('#m-ed-dur'); if (dur) draft.tbtDurationMin = Math.max(1, Number(dur.value) || 15);
      const rsd = host.querySelector('#m-ed-rbt-sd'); if (rsd) draft.startDate = rsd.value || draft.startDate;
      const rst = host.querySelector('#m-ed-rbt-st'); if (rst) draft.startTime = rst.value || DEFAULT_START_TIME;
      const red = host.querySelector('#m-ed-rbt-ed'); if (red) draft.endDate = red.value || draft.endDate;
      const ret = host.querySelector('#m-ed-rbt-et'); if (ret) draft.endTime = ret.value || '18:00';
      const tdur = host.querySelector('#m-ed-tlt-dur'); if (tdur) draft.durationMinutes = Math.max(1, Number(tdur.value) || 15);
    };

    host.querySelector('#m-task-ed-backdrop')?.addEventListener('click', (e) => {
      if (e.target.id === 'm-task-ed-backdrop') close(true);
    });
    host.querySelector('#m-ed-close')?.addEventListener('click', () => close(true));
    host.querySelector('#m-ed-cancel')?.addEventListener('click', () => close(true));

    host.querySelectorAll('[data-ed-type]').forEach((b) => {
      b.addEventListener('click', () => {
        syncInputs();
        draft.type = b.dataset.edType;
        if (draft.type === 'RBT' && (!draft.endDate || draft.endDate <= draft.startDate)) {
          draft.endDate = addDaysISO(draft.startDate, 2);
        }
        renderEditor();
      });
    });

    host.querySelector('#m-ed-allday')?.addEventListener('change', (e) => {
      syncInputs();
      draft.allDay = e.target.checked;
      renderEditor();
    });

    host.querySelectorAll('[data-qdur]').forEach((b) => {
      b.addEventListener('click', () => {
        syncInputs();
        draft.tbtDurationMin = Number(b.dataset.qdur) || 30;
        renderEditor();
      });
    });

    host.querySelectorAll('[data-pick-loc]').forEach((b) => {
      b.addEventListener('click', () => {
        syncInputs();
        draft.location = b.dataset.pickLoc;
        renderEditor();
      });
    });

    host.querySelectorAll('[data-ed-tag]').forEach((b) => {
      b.addEventListener('click', () => {
        syncInputs();
        const id = b.dataset.edTag;
        if (draft.selectedTags.has(id)) draft.selectedTags.delete(id);
        else draft.selectedTags.add(id);
        renderEditor();
      });
    });

    host.querySelector('#m-ed-delete')?.addEventListener('click', () => {
      if (!window.confirm(`Eliminare "${existingTask.name}"?`)) return;
      MobileStore.tasks = MobileStore.tasks.filter((t) => t.id !== existingTask.id);
      MobileStore.saveTasks('tasks');
      close(false);
      showMobileToast('Task eliminata');
    });

    host.querySelector('#m-ed-save')?.addEventListener('click', () => {
      syncInputs();
      if (!draft.name.trim()) {
        showMobileToast('Inserisci un nome per la task');
        return;
      }

      if (draft.type === 'RBT' && draft.endDate <= draft.startDate) {
        draft.endDate = addDaysISO(draft.startDate, 1);
      }

      const raw = {
        ...(existingTask || {}),
        type: draft.type,
        name: draft.name.trim(),
        location: draft.location.trim(),
        description: draft.description.trim(),
        tags: [draft.completed ? SYS_TAG_COMPLETE : SYS_TAG_INCOMPLETE, ...draft.selectedTags],
        allDay: draft.type === 'TBT' ? draft.allDay : false,
        startDate: draft.type === 'TLT' ? null : draft.startDate,
        startTime: draft.type === 'TLT' ? null : draft.startTime,
        endMode: draft.type === 'TBT' ? 'duration' : (draft.type === 'RBT' ? 'endDateTime' : null),
        tbtDurationMin: draft.type === 'TBT' ? draft.tbtDurationMin : null,
        endDate: draft.type === 'RBT' ? draft.endDate : null,
        endTime: draft.type === 'RBT' ? draft.endTime : null,
        durationMinutes: draft.type === 'TLT' ? draft.durationMinutes : null,
        updatedAt: new Date().toISOString()
      };

      const normalized = normalizeTask(raw);
      if (isEdit) {
        const idx = MobileStore.tasks.findIndex((t) => t.id === existingTask.id);
        if (idx >= 0) MobileStore.tasks[idx] = normalized;
      } else {
        MobileStore.tasks.push(normalized);
      }

      MobileStore.saveTasks('tasks');
      close(false);
      showMobileToast(isEdit ? 'Modifiche salvate' : 'Task creata');
    });
  };

  renderEditor();
}
