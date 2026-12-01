import { GoogleDriveVault } from '../core/googleDriveVault.js';
import { createDefaultSettings, applySettingsToDOM, THEME_PRESETS, normalizeThemePresetKey } from '../core/theme.js';
import {
  normalizeTask,
  createDefaultTags,
  formatLocalISO,
  isTaskCompleted,
  SYS_TAG_COMPLETE,
  SYS_TAG_INCOMPLETE
} from '../modules/tasks/taskModel.js';
import { normalizeNotesState } from '../modules/notes/notesModel.js';
import { playTaskCompleteSound, triggerTaskCompleteBurst } from '../core/feedback.js';

const listeners = new Set();
const saveTimers = new Map();

function createDefaultExpenses() {
  return { version: 1, activeLedgerId: null, ledgers: [] };
}

function isLocalhostHost() {
  const h = window.location.hostname;
  return h === 'localhost' || h === '127.0.0.1' || h === '[::1]';
}

export function showMobileToast(message, durationMs = 2400) {
  const host = document.getElementById('mobile-toast-layer');
  if (!host) return;
  const el = document.createElement('div');
  el.className = 'm-toast';
  el.textContent = message;
  host.appendChild(el);
  setTimeout(() => el.remove(), durationMs);
}

export const MobileStore = {
  backendMode: 'google-drive', // 'google-drive' | 'local-server'
  activeTab: 'tasks',          // 'tasks' | 'notes' | 'expenses' | 'settings'
  isSyncing: false,
  deferredInstallPrompt: null,
  conflictInfo: null,          // { filename, remoteModifiedTime } | null

  tasks: [],
  tags: createDefaultTags(),
  tagFolders: [],
  settings: createDefaultSettings(),
  expenses: createDefaultExpenses(),
  notes: normalizeNotesState(null),

  // UI Task state
  taskUI: {
    typeMode: 'OVERALL', // 'TBT' | 'RBT' | 'OVERALL' | 'TLT'
    view: 'day',         // 'day' | 'week' | 'month' | 'list'
    selectedDate: formatLocalISO(new Date()),
    search: '',
    showCompleted: false,
    filterLocations: [],
    filterTags: []
  },

  // UI Notes state
  notesUI: {
    search: '',
    openNoteId: null
  },

  // UI Expenses state
  expensesUI: {
    search: '',
    paidBy: 'ALL',
    expandedIds: new Set()
  },

  syncStatus: {
    isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
    state: 'idle', // 'synced' | 'syncing' | 'local' | 'idle'
    label: 'Non connesso',
    detail: 'Collega Google Drive in Sync'
  },

  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },

  notify(reason = 'update') {
    for (const fn of listeners) fn(this, reason);
  },

  _applyLoadedVault(data) {
    if (data?.settings && typeof data.settings === 'object') {
      this.settings = { ...createDefaultSettings(), ...data.settings };
      applySettingsToDOM({ ...this.settings, zoomLevel: 1.0 });
      this._updateMetaThemeColor();
    } else {
      applySettingsToDOM({ ...this.settings, zoomLevel: 1.0 });
      this._updateMetaThemeColor();
    }

    if (data?.tags && typeof data.tags === 'object') {
      const custom = Array.isArray(data.tags.tags) ? data.tags.tags : [];
      this.tags = custom.length > 0 ? custom : createDefaultTags();
      this.tagFolders = Array.isArray(data.tags.folders) ? data.tags.folders : [];
    } else {
      this.tags = createDefaultTags();
      this.tagFolders = [];
    }

    if (Array.isArray(data?.tasks?.tasks)) {
      this.tasks = data.tasks.tasks.map((t) => normalizeTask(t));
    } else if (Array.isArray(data?.tasks)) {
      this.tasks = data.tasks.map((t) => normalizeTask(t));
    } else {
      this.tasks = [];
    }

    if (data?.expenses && Array.isArray(data.expenses.ledgers)) {
      this.expenses = {
        version: 1,
        activeLedgerId: data.expenses.activeLedgerId || data.expenses.ledgers[0]?.id || null,
        ledgers: data.expenses.ledgers
      };
    } else {
      this.expenses = createDefaultExpenses();
    }

    this.notes = normalizeNotesState(data?.notes || null);
  },

  _updateMetaThemeColor() {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) return;
    const key = normalizeThemePresetKey(this.settings.themePreset);
    const preset = THEME_PRESETS[key] || THEME_PRESETS.tema_chiaro;
    meta.setAttribute('content', preset.bgSurface || '#18181B');
  },

  refreshSyncStatus() {
    const isOnline = navigator.onLine;
    if (this.backendMode === 'local-server') {
      this.syncStatus = {
        isOnline,
        state: 'synced',
        label: 'Server locale',
        detail: 'Connesso al Vault locale del PC'
      };
      return;
    }

    const pending = GoogleDriveVault.getPendingWrites();
    const clientId = GoogleDriveVault.getClientId();
    const folder = GoogleDriveVault.getSelectedFolder();
    const signedIn = GoogleDriveVault.isSignedIn();

    if (this.isSyncing) {
      this.syncStatus = {
        isOnline,
        state: 'syncing',
        label: 'Sincronizzo…',
        detail: 'Scambio dati con Google Drive…'
      };
      return;
    }

    if (!clientId || !folder) {
      this.syncStatus = {
        isOnline,
        state: 'idle',
        label: 'Da collegare',
        detail: 'Configura Google Drive nella scheda Sync'
      };
      return;
    }

    if (!isOnline) {
      this.syncStatus = {
        isOnline: false,
        state: 'local',
        label: pending.length > 0 ? `Offline (${pending.length})` : 'Offline',
        detail: pending.length > 0
          ? `${pending.length} file salvati solo sul telefono, in attesa di rete`
          : 'Modalità offline (cache locale)'
      };
      return;
    }

    if (!signedIn) {
      this.syncStatus = {
        isOnline: true,
        state: 'local',
        label: 'Accedi Drive',
        detail: 'Sessione Google scaduta: tocca Sync per riconnetterti'
      };
      return;
    }

    if (pending.length > 0) {
      this.syncStatus = {
        isOnline: true,
        state: 'local',
        label: `In coda (${pending.length})`,
        detail: 'Modifiche locali in attesa di invio su Drive'
      };
      return;
    }

    this.syncStatus = {
      isOnline: true,
      state: 'synced',
      label: 'Drive OK',
      detail: `Sincronizzato con "${folder.name}"`
    };
  },

  async init() {
    applySettingsToDOM(this.settings);

    // 1. Verifica se siamo in locale (server.js) per test immediati sul PC
    if (isLocalhostHost()) {
      try {
        const res = await fetch('/api/vault/load', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          this.backendMode = 'local-server';
          this._applyLoadedVault(data);
          this.refreshSyncStatus();
          this.notify('init');
          return;
        }
      } catch {}
    }

    this.backendMode = 'google-drive';

    // 2. Carica subito la cache locale così l'app si apre istantaneamente anche offline!
    if (GoogleDriveVault.hasLocalCache()) {
      this._applyLoadedVault(GoogleDriveVault.loadCachedVaultAll());
    }
    this.refreshSyncStatus();
    this.notify('init');

    // 3. Listener rete online/offline
    window.addEventListener('online', async () => {
      this.refreshSyncStatus();
      this.notify('sync');
      if (GoogleDriveVault.isSignedIn() && GoogleDriveVault.getSelectedFolder()) {
        await this.syncNow({ interactive: false, quiet: true });
      }
    });

    window.addEventListener('offline', () => {
      this.refreshSyncStatus();
      this.notify('sync');
    });

    // 4. Sincronizzazione automatica iniziale se configurato e online
    if (navigator.onLine && GoogleDriveVault.getClientId() && GoogleDriveVault.getSelectedFolder()) {
      const tok = await GoogleDriveVault.ensureToken({ interactive: false });
      if (tok) {
        await this.syncNow({ interactive: false, quiet: true });
      } else {
        this.refreshSyncStatus();
        this.notify('sync');
      }
    }
  },

  async syncNow({ interactive = true, quiet = false } = {}) {
    if (this.backendMode === 'local-server') {
      try {
        this.isSyncing = true;
        this.refreshSyncStatus();
        this.notify('sync');
        const res = await fetch('/api/vault/load', { cache: 'no-store' });
        if (res.ok) {
          this._applyLoadedVault(await res.json());
          if (!quiet) showMobileToast('Vault locale aggiornato');
        }
      } finally {
        this.isSyncing = false;
        this.refreshSyncStatus();
        this.notify('sync');
      }
      return;
    }

    if (!navigator.onLine) {
      if (!quiet) showMobileToast('Sei offline: stai usando i dati in cache');
      this.refreshSyncStatus();
      this.notify('sync');
      return;
    }

    if (!GoogleDriveVault.getClientId()) {
      this.activeTab = 'settings';
      if (!quiet) showMobileToast('Configura prima Google Drive in Sync');
      this.notify('tab');
      return;
    }

    this.isSyncing = true;
    this.refreshSyncStatus();
    this.notify('sync');

    try {
      const tok = await GoogleDriveVault.ensureToken({ interactive });
      if (!tok) {
        if (!quiet) showMobileToast('Premi "Accedi con Google" in Sync');
        return;
      }

      if (!GoogleDriveVault.getSelectedFolder()) {
        this.activeTab = 'settings';
        if (!quiet) showMobileToast('Seleziona la tua cartella Vault su Drive');
        this.notify('tab');
        return;
      }

      // 1. Invia eventuali scritture offline in coda
      const flushRes = await GoogleDriveVault.flushPendingWrites();
      if (flushRes.conflicts.length > 0) {
        this.conflictInfo = flushRes.conflicts[0];
        this.notify('conflict');
        return;
      }

      // 2. Scarica stato aggiornato da Drive
      const loaded = await GoogleDriveVault.loadVaultAll();
      this._applyLoadedVault(loaded);
      if (!quiet) showMobileToast('Sincronizzato con Google Drive');
    } catch (err) {
      if (!quiet) showMobileToast(err?.message || 'Errore sincronizzazione Drive');
    } finally {
      this.isSyncing = false;
      this.refreshSyncStatus();
      this.notify('sync');
    }
  },

  _scheduleSave(filename, getPayload, delayMs = 350) {
    if (saveTimers.has(filename)) clearTimeout(saveTimers.get(filename));
    saveTimers.set(
      filename,
      setTimeout(async () => {
        saveTimers.delete(filename);
        await this._writeFileNow(filename, getPayload());
      }, delayMs)
    );
  },

  async _writeFileNow(filename, payload, { force = false } = {}) {
    if (this.backendMode === 'local-server') {
      try {
        await fetch('/api/vault/save', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filename, data: payload })
        });
      } catch (err) {
        showMobileToast(`Errore salvataggio locale: ${err.message}`);
      }
      return;
    }

    try {
      this.isSyncing = true;
      this.refreshSyncStatus();
      this.notify('sync-led');

      const res = await GoogleDriveVault.saveVaultJson(filename, payload, { force });
      if (res.conflict) {
        this.conflictInfo = {
          filename,
          remoteModifiedTime: res.remoteModifiedTime
        };
        this.notify('conflict');
      } else if (res.mergedData && filename === 'notes.json') {
        this.notes = normalizeNotesState(res.mergedData);
        showMobileToast('Note unite automaticamente con quelle del PC');
      } else if (!res.syncedCloud) {
        // Salvato offline in cache
      }
    } catch (err) {
      GoogleDriveVault.markPendingWrite(filename);
      if (err?.code === 'AUTH_REQUIRED') {
        showMobileToast('Salvato sul telefono · Accedi a Drive per sincronizzare');
      } else {
        showMobileToast(`Salvato solo in locale (${err?.message || 'errore rete'})`);
      }
    } finally {
      this.isSyncing = false;
      this.refreshSyncStatus();
      this.notify('sync-led');
    }
  },

  async resolveConflict(resolution) {
    const info = this.conflictInfo;
    if (!info) return;
    this.conflictInfo = null;

    if (resolution === 'reload') {
      GoogleDriveVault.clearPendingWrite(info.filename);
      await this.syncNow({ interactive: false, quiet: false });
      return;
    }

    if (resolution === 'overwrite') {
      const payloadMap = {
        'tasks.json': { version: 2, tasks: this.tasks },
        'tags.json': { version: 2, folders: this.tagFolders, tags: this.tags },
        'expenses.json': this.expenses,
        'notes.json': this.notes,
        'settings.json': this.settings
      };
      const payload = payloadMap[info.filename];
      if (payload) {
        await this._writeFileNow(info.filename, payload, { force: true });
        showMobileToast('Versione del telefono salvata su Drive');
      }
      this.notify('sync');
    }
  },

  saveTasks(reason = 'tasks') {
    this._scheduleSave('tasks.json', () => ({ version: 2, tasks: this.tasks }), 250);
    this.notify(reason);
  },

  saveTags(reason = 'tags') {
    this._scheduleSave('tags.json', () => ({ version: 2, folders: this.tagFolders, tags: this.tags }), 250);
    this.notify(reason);
  },

  saveExpenses(reason = 'expenses') {
    this._scheduleSave('expenses.json', () => this.expenses, 250);
    this.notify(reason);
  },

  saveNotes(reason = 'notes') {
    const delay = reason === 'notes-typing' ? 850 : 250;
    this._scheduleSave('notes.json', () => this.notes, delay);
    this.notify(reason);
  },

  saveSettings(reason = 'settings') {
    applySettingsToDOM({ ...this.settings, zoomLevel: 1.0 });
    this._updateMetaThemeColor();
    this._scheduleSave('settings.json', () => this.settings, 300);
    this.notify(reason);
  },

  toggleTaskCompleted(taskId, anchorEl = null) {
    const task = this.tasks.find((t) => t.id === taskId);
    if (!task) return;
    const wasDone = isTaskCompleted(task);
    const customTags = (task.tags || []).filter((id) => id !== SYS_TAG_COMPLETE && id !== SYS_TAG_INCOMPLETE);
    task.tags = [wasDone ? SYS_TAG_INCOMPLETE : SYS_TAG_COMPLETE, ...customTags];
    task.updatedAt = new Date().toISOString();
    if (!wasDone) {
      playTaskCompleteSound();
      if (anchorEl) triggerTaskCompleteBurst(anchorEl);
    }
    this.saveTasks('tasks');
  },

  async saveAttachment(subFolder, fileName, base64Data, mimeType) {
    if (this.backendMode === 'local-server') {
      const res = await fetch('/api/vault/attachment/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subFolder, fileName, base64Data })
      });
      if (!res.ok) throw new Error('Errore upload allegato sul server locale');
      return res.json();
    }
    return GoogleDriveVault.saveAttachment(subFolder, fileName, base64Data, mimeType);
  },

  async readAttachment(relativePath) {
    if (this.backendMode === 'local-server') {
      const res = await fetch(`/api/vault/attachment/read?path=${encodeURIComponent(relativePath)}`);
      if (!res.ok) throw new Error('Allegato non trovato');
      const data = await res.json();
      const mime = data.mime || 'application/octet-stream';
      return {
        fileName: relativePath.split('/').pop(),
        mime,
        dataUrl: `data:${mime};base64,${data.base64Data}`
      };
    }
    return GoogleDriveVault.readAttachment(relativePath);
  }
};
