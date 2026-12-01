import { MobileStore } from './mobileStore.js';
import { GoogleDriveVault } from '../core/googleDriveVault.js';
import { icon } from '../core/icons.js';
import { escapeHtml } from '../core/dom.js';
import { renderMobileTasks } from './mobileTasks.js';
import { renderMobileNotes, isMobileNoteEditorOpen } from './mobileNotes.js';
import { renderMobileExpenses } from './mobileExpenses.js';
import { renderMobileSettings } from './mobileSettings.js';

const TAB_TITLES = {
  tasks: 'Task Manager',
  notes: 'Note Veloci',
  expenses: 'Bilanci Condivisi',
  settings: 'Sync & Drive'
};

function buildSyncPillMarkup() {
  const s = MobileStore.syncStatus;
  const onlineCls = s.isOnline ? 'online' : 'offline';
  const cloudCls = s.state;
  return `
    <span class="m-led ${onlineCls}" title="${s.isOnline ? 'Online' : 'Offline'}"></span>
    <span class="m-led ${cloudCls}" title="${escapeHtml(s.detail)}"></span>
    <span>${escapeHtml(s.label)}</span>
  `;
}

function updateHeaderSyncOnly() {
  const pill = document.getElementById('m-hdr-sync-pill');
  if (pill) pill.innerHTML = buildSyncPillMarkup();
  const syncBtn = document.getElementById('m-hdr-sync-btn');
  if (syncBtn) syncBtn.classList.toggle('spinning', MobileStore.isSyncing);
}

function renderApp(reason = 'update') {
  if (reason === 'notes-typing' || reason === 'sync-led') {
    updateHeaderSyncOnly();
    return;
  }

  const root = document.getElementById('mobile-root');
  if (!root) return;

  const tab = MobileStore.activeTab;
  const editorOpen = isMobileNoteEditorOpen();
  const showSetupBanner =
    MobileStore.backendMode === 'google-drive' &&
    tab !== 'settings' &&
    !editorOpen &&
    (!GoogleDriveVault.getClientId() || !GoogleDriveVault.getSelectedFolder());

  const conflict = MobileStore.conflictInfo;
  const notesCount = MobileStore.notes?.notes?.length || 0;
  const pendingTasksCount = MobileStore.tasks.filter(
    (t) => Array.isArray(t.tags) && !t.tags.includes('sys_complete')
  ).length;

  root.innerHTML = `
    <header class="m-header">
      <div class="m-header-left">
        <span class="m-brand-mark"></span>
        <span class="m-header-title">${escapeHtml(TAB_TITLES[tab] || 'peaceofmind')}</span>
      </div>
      <div class="m-header-right">
        <button type="button" class="m-sync-pill" id="m-hdr-sync-pill" title="${escapeHtml(MobileStore.syncStatus.detail)}">
          ${buildSyncPillMarkup()}
        </button>
        <button type="button" class="m-icon-btn ${MobileStore.isSyncing ? 'spinning' : ''}" id="m-hdr-sync-btn" aria-label="Sincronizza ora" title="Sincronizza ora">
          ${icon('refresh', 'icon-sm')}
        </button>
      </div>
    </header>

    ${conflict ? `
      <div class="m-banner">
        <div class="m-banner-text">
          <span class="m-banner-title">Conflitto su ${escapeHtml(conflict.filename)}</span>
          <span class="m-banner-sub">Il file è stato modificato anche dal PC. Cosa vuoi mantenere?</span>
        </div>
        <div style="display:flex; gap:6px; flex-shrink:0;">
          <button type="button" class="m-btn m-btn-sm" id="m-conflict-reload">Dal PC</button>
          <button type="button" class="m-btn m-btn-sm m-btn-primary" id="m-conflict-overwrite">Telefono</button>
        </div>
      </div>
    ` : ''}

    ${showSetupBanner ? `
      <div class="m-banner">
        <div class="m-banner-text">
          <span class="m-banner-title">Collega Google Drive</span>
          <span class="m-banner-sub">Usa il tuo Vault su Android anche a PC spento.</span>
        </div>
        <button type="button" class="m-btn m-btn-sm m-btn-primary" id="m-banner-open-setup">Configura</button>
      </div>
    ` : ''}

    <main id="m-main-view" class="m-main ${editorOpen ? 'editor-open' : ''}"></main>

    <nav class="m-tabbar" aria-label="Navigazione">
      <button type="button" class="m-tab-btn ${tab === 'tasks' ? 'active' : ''}" data-tab="tasks">
        ${icon('tasks')}
        <span>Task</span>
        ${pendingTasksCount > 0 ? `<span class="m-tab-badge">${pendingTasksCount > 99 ? '99+' : pendingTasksCount}</span>` : ''}
      </button>
      <button type="button" class="m-tab-btn ${tab === 'notes' ? 'active' : ''}" data-tab="notes">
        ${icon('note')}
        <span>Note</span>
        ${notesCount > 0 ? `<span class="m-tab-badge">${notesCount}</span>` : ''}
      </button>
      <button type="button" class="m-tab-btn ${tab === 'expenses' ? 'active' : ''}" data-tab="expenses">
        ${icon('wallet')}
        <span>Bilanci</span>
      </button>
      <button type="button" class="m-tab-btn ${tab === 'settings' ? 'active' : ''}" data-tab="settings">
        ${icon('cloud')}
        <span>Sync</span>
      </button>
    </nav>
  `;

  root.querySelector('#m-hdr-sync-pill')?.addEventListener('click', () => {
    MobileStore.activeTab = 'settings';
    MobileStore.notify('tab');
  });

  root.querySelector('#m-hdr-sync-btn')?.addEventListener('click', () => {
    MobileStore.syncNow({ interactive: true });
  });

  root.querySelector('#m-banner-open-setup')?.addEventListener('click', () => {
    MobileStore.activeTab = 'settings';
    MobileStore.notify('tab');
  });

  root.querySelector('#m-conflict-reload')?.addEventListener('click', () => {
    MobileStore.resolveConflict('reload');
  });

  root.querySelector('#m-conflict-overwrite')?.addEventListener('click', () => {
    MobileStore.resolveConflict('overwrite');
  });

  root.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      MobileStore.activeTab = btn.dataset.tab;
      if (btn.dataset.tab !== 'notes') MobileStore.notesUI.openNoteId = null;
      MobileStore.notify('tab');
    });
  });

  const mainEl = root.querySelector('#m-main-view');
  if (!mainEl) return;

  if (tab === 'tasks') {
    renderMobileTasks(mainEl);
  } else if (tab === 'notes') {
    renderMobileNotes(mainEl);
  } else if (tab === 'expenses') {
    renderMobileExpenses(mainEl);
  } else {
    renderMobileSettings(mainEl);
  }
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  MobileStore.deferredInstallPrompt = e;
  MobileStore.notify('install-ready');
});

async function bootstrapMobile() {
  registerServiceWorker();
  MobileStore.subscribe((_store, reason) => {
    renderApp(reason);
  });
  await MobileStore.init();
}

bootstrapMobile();
