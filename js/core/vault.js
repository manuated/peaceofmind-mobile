// Astrazione Storage "Vault" in stile Obsidian.
// Priorità 1: Bridge nativo C# WebView2 (peaceofmind.exe -> scrittura atomica su cartella Google Drive / Vault).
// Priorità 2: Server locale Node.js (/api/vault -> cartella Vault).
// Priorità 3: Fallback localStorage se aperto come file statico isolato.

const pendingRequests = new Map();
let reqCounter = 0;
let bridgeInitialized = false;
const writeHooks = new Set();

function hasNativeWebView() {
  return Boolean(window.chrome && window.chrome.webview);
}

function initNativeListener() {
  if (bridgeInitialized || !hasNativeWebView()) return;
  bridgeInitialized = true;

  window.chrome.webview.addEventListener('message', (event) => {
    let payload = event.data;
    if (typeof payload === 'string') {
      try {
        payload = JSON.parse(payload);
      } catch {
        return;
      }
    }
    if (!payload || !payload.requestId) return;
    const entry = pendingRequests.get(payload.requestId);
    if (!entry) return;
    pendingRequests.delete(payload.requestId);

    if (payload.ok) {
      entry.resolve(payload.data);
    } else {
      entry.reject(new Error(payload.error || 'Errore bridge nativo'));
    }
  });
}

function callNative(action, payload = {}) {
  initNativeListener();
  return new Promise((resolve, reject) => {
    const requestId = `req_${++reqCounter}_${Date.now()}`;
    const timer = setTimeout(() => {
      if (pendingRequests.has(requestId)) {
        pendingRequests.delete(requestId);
        reject(new Error(`Timeout operazione nativa: ${action}`));
      }
    }, 30000);

    pendingRequests.set(requestId, {
      resolve: (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      reject: (err) => {
        clearTimeout(timer);
        reject(err);
      }
    });

    window.chrome.webview.postMessage({ requestId, action, payload });
  });
}

let serverAvailable = null;

async function checkLocalServer() {
  if (serverAvailable !== null) return serverAvailable;
  if (hasNativeWebView()) {
    serverAvailable = false;
    return false;
  }
  try {
    const res = await fetch('/api/vault/info', { method: 'GET' });
    serverAvailable = res.ok;
  } catch {
    serverAvailable = false;
  }
  return serverAvailable;
}

function notifyWriteActivity() {
  for (const fn of writeHooks) {
    try { fn(); } catch { }
  }
}

export const Vault = {
  isNative() {
    return hasNativeWebView();
  },

  onWrite(fn) {
    writeHooks.add(fn);
    return () => writeHooks.delete(fn);
  },

  async loadAll() {
    if (hasNativeWebView()) {
      const raw = await callNative('vault:loadAll');
      return {
        mode: 'native',
        vaultPath: raw.vaultPath,
        tasks: raw.tasks ? JSON.parse(raw.tasks) : null,
        tags: raw.tags ? JSON.parse(raw.tags) : null,
        settings: raw.settings ? JSON.parse(raw.settings) : null,
        expenses: raw.expenses ? JSON.parse(raw.expenses) : null,
        notes: raw.notes ? JSON.parse(raw.notes) : null
      };
    }

    if (await checkLocalServer()) {
      const res = await fetch('/api/vault/load');
      const raw = await res.json();
      return {
        mode: 'server',
        vaultPath: raw.vaultPath,
        tasks: raw.tasks,
        tags: raw.tags,
        settings: raw.settings,
        expenses: raw.expenses,
        notes: raw.notes
      };
    }

    const lsTasks = localStorage.getItem('pom_vault_tasks');
    const lsTags = localStorage.getItem('pom_vault_tags');
    const lsSettings = localStorage.getItem('pom_vault_settings');
    const lsExpenses = localStorage.getItem('pom_vault_expenses');
    const lsNotes = localStorage.getItem('pom_vault_notes');
    return {
      mode: 'browser',
      vaultPath: 'Memoria Locale Browser (Esporta JSON)',
      tasks: lsTasks ? JSON.parse(lsTasks) : null,
      tags: lsTags ? JSON.parse(lsTags) : null,
      settings: lsSettings ? JSON.parse(lsSettings) : null,
      expenses: lsExpenses ? JSON.parse(lsExpenses) : null,
      notes: lsNotes ? JSON.parse(lsNotes) : null
    };
  },

  async saveFile(filename, dataObj) {
    const content = JSON.stringify(dataObj, null, 2);

    if (hasNativeWebView()) {
      const res = await callNative('vault:saveFile', { filename, content });
      notifyWriteActivity();
      return res;
    }

    if (await checkLocalServer()) {
      const res = await fetch('/api/vault/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename, content })
      });
      const json = await res.json();
      notifyWriteActivity();
      return json;
    }

    const keyMap = {
      'tasks.json': 'pom_vault_tasks',
      'tags.json': 'pom_vault_tags',
      'settings.json': 'pom_vault_settings',
      'expenses.json': 'pom_vault_expenses',
      'notes.json': 'pom_vault_notes'
    };
    if (keyMap[filename]) {
      localStorage.setItem(keyMap[filename], content);
    }
    notifyWriteActivity();
    return { saved: true };
  },

  async saveAttachment(subFolder, fileName, base64Data) {
    if (hasNativeWebView()) {
      const res = await callNative('vault:saveAttachment', { subFolder, fileName, base64Data });
      notifyWriteActivity();
      return res;
    }
    if (await checkLocalServer()) {
      const res = await fetch('/api/vault/attachment/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subFolder, fileName, base64Data })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Errore salvataggio allegato');
      notifyWriteActivity();
      return json;
    }
    // Fallback browser localStorage (piccoli file)
    const relativePath = `attachments/${subFolder}/${fileName}`;
    try {
      localStorage.setItem(`pom_att_${relativePath}`, base64Data);
    } catch {
      throw new Error('Spazio browser esaurito: usa peaceofmind.exe per salvare allegati sul Vault.');
    }
    notifyWriteActivity();
    return { saved: true, relativePath, size: Math.round(base64Data.length * 0.75) };
  },

  async readAttachment(relativePath) {
    if (hasNativeWebView()) {
      return callNative('vault:readAttachment', { relativePath });
    }
    if (await checkLocalServer()) {
      const res = await fetch('/api/vault/attachment/read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ relativePath })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Allegato non trovato');
      return json;
    }
    const base64Data = localStorage.getItem(`pom_att_${relativePath}`);
    if (!base64Data) throw new Error('Allegato non trovato');
    return { fileName: relativePath.split('/').pop(), base64Data };
  },

  async openAttachment(relativePath) {
    if (hasNativeWebView()) {
      return callNative('vault:openAttachment', { relativePath });
    }
    if (await checkLocalServer()) {
      const res = await fetch('/api/vault/attachment/open', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ relativePath })
      });
      return res.json();
    }
    return { opened: false };
  },

  async deleteAttachment(relativePath) {
    if (hasNativeWebView()) {
      const res = await callNative('vault:deleteAttachment', { relativePath });
      notifyWriteActivity();
      return res;
    }
    if (await checkLocalServer()) {
      const res = await fetch('/api/vault/attachment/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ relativePath })
      });
      notifyWriteActivity();
      return res.json();
    }
    localStorage.removeItem(`pom_att_${relativePath}`);
    return { deleted: true };
  },

  async renameAttachment(oldRelativePath, newSubFolder, newFileName) {
    if (hasNativeWebView()) {
      const res = await callNative('vault:renameAttachment', { oldRelativePath, newSubFolder, newFileName });
      notifyWriteActivity();
      return res;
    }
    if (await checkLocalServer()) {
      const res = await fetch('/api/vault/attachment/rename', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ oldRelativePath, newSubFolder, newFileName })
      });
      notifyWriteActivity();
      return res.json();
    }
    const nextRel = `attachments/${newSubFolder}/${newFileName}`;
    const data = localStorage.getItem(`pom_att_${oldRelativePath}`);
    if (data && oldRelativePath !== nextRel) {
      localStorage.setItem(`pom_att_${nextRel}`, data);
      localStorage.removeItem(`pom_att_${oldRelativePath}`);
    }
    return { renamed: true, relativePath: nextRel };
  },

  async getSyncStatus(force = false) {
    const navOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
    if (hasNativeWebView()) {
      try {
        const res = await callNative('system:getSyncStatus', { force });
        return { ...res, isOnline: Boolean(res.isOnline && navOnline) };
      } catch {
        // Fallback se host non aggiornato
      }
    }
    if (await checkLocalServer()) {
      try {
        const res = await fetch('/api/system/sync-status');
        const json = await res.json();
        return {
          ...json,
          isOnline: navOnline,
          syncState: navOnline ? json.syncState : 'local_only',
          label: navOnline ? json.label : 'Solo locale',
          detail: navOnline ? json.detail : 'Sei offline: modifiche salvate solo in locale.'
        };
      } catch { }
    }
    return {
      isOnline: navOnline,
      isCloudVault: false,
      cloudProvider: 'Locale',
      isClientRunning: false,
      syncState: 'local_only',
      label: 'Solo locale',
      detail: navOnline
        ? 'Online · Dati salvati solo in locale nel browser.'
        : 'Offline · Dati salvati solo in locale.'
    };
  },

  async setWindowFullscreen(enabled) {
    if (hasNativeWebView()) {
      try {
        return await callNative('window:setFullscreen', { enabled: Boolean(enabled) });
      } catch { }
    }
    return { fullscreen: false };
  },

  async pickVaultFolder() {
    if (hasNativeWebView()) {
      return callNative('vault:pickFolder');
    }
    throw new Error('La selezione cartella nativa richiede peaceofmind.exe.');
  },

  async openInExplorer() {
    if (hasNativeWebView()) {
      return callNative('vault:openInExplorer');
    }
    if (await checkLocalServer()) {
      await fetch('/api/vault/open', { method: 'POST' });
      return { opened: true };
    }
    return { opened: false };
  },

  async forceBackup() {
    if (hasNativeWebView()) {
      return callNative('vault:forceBackup');
    }
    if (await checkLocalServer()) {
      const res = await fetch('/api/vault/backup', { method: 'POST' });
      return res.json();
    }
    return { backupDir: null };
  },

  async exportCleanCopy() {
    if (hasNativeWebView()) {
      return callNative('vault:exportCleanCopy');
    }
    throw new Error('Funzione disponibile nell\'app desktop peaceofmind.exe.');
  },

  async syncNativeWindowTheme(isDark, bgHex, textHex) {
    if (hasNativeWebView()) {
      try {
        await callNative('window:setTheme', { isDark, bgHex, textHex });
      } catch { }
    }
  },

  async syncNativeZoom(zoomFactor) {
    const z = Math.min(2.0, Math.max(0.5, Number(zoomFactor) || 1.0));
    if (hasNativeWebView()) {
      try {
        await callNative('window:setZoom', { zoom: z });
        if (typeof document !== 'undefined' && document.documentElement) {
          document.documentElement.style.zoom = '';
        }
        return;
      } catch { }
    }
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.style.zoom = z === 1 ? '' : String(z);
    }
  }
};
