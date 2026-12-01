import { mergeNotesStates } from '../modules/notes/notesModel.js';

const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive';

const VAULT_FILES = ['tasks.json', 'tags.json', 'settings.json', 'expenses.json', 'notes.json'];

const LS_KEYS = {
  CLIENT_ID: 'pom_gd_client_id',
  FOLDER_ID: 'pom_gd_folder_id',
  FOLDER_NAME: 'pom_gd_folder_name',
  TOKEN: 'pom_gd_access_token',
  TOKEN_EXP: 'pom_gd_token_exp',
  USER_EMAIL: 'pom_gd_user_email',
  META: 'pom_gd_file_meta',
  PENDING: 'pom_gd_pending_writes',
  LAST_SYNC: 'pom_gd_last_sync',
  CACHE_PREFIX: 'pom_gd_cache_'
};

let gisLoadPromise = null;
let tokenClient = null;
let tokenClientForId = null;

function readJsonLS(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJsonLS(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

function escapeDriveQuery(str) {
  return String(str || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function loadGisScript() {
  if (typeof window === 'undefined') return Promise.reject(new Error('Browser non disponibile'));
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${GIS_SCRIPT_URL}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => {
        gisLoadPromise = null;
        reject(new Error('Impossibile caricare Google Identity Services. Verifica la connessione internet.'));
      });
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisLoadPromise = null;
      reject(new Error('Impossibile caricare Google Identity Services. Verifica la connessione internet.'));
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

function base64ToUint8Array(base64) {
  const clean = String(base64 || '').includes(',') ? String(base64).split(',')[1] : String(base64 || '');
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, sub);
  }
  return btoa(binary);
}

export const GoogleDriveVault = {
  getClientId() {
    return (localStorage.getItem(LS_KEYS.CLIENT_ID) || '').trim();
  },

  setClientId(clientId) {
    const clean = String(clientId || '').trim().replace(/^https?:\/\//i, '').trim();
    if (clean) {
      localStorage.setItem(LS_KEYS.CLIENT_ID, clean);
    } else {
      localStorage.removeItem(LS_KEYS.CLIENT_ID);
    }
    tokenClient = null;
    tokenClientForId = null;
  },

  getSelectedFolder() {
    const id = (localStorage.getItem(LS_KEYS.FOLDER_ID) || '').trim();
    const name = (localStorage.getItem(LS_KEYS.FOLDER_NAME) || '').trim();
    return id ? { id, name: name || 'Cartella Vault' } : null;
  },

  setSelectedFolder(id, name) {
    if (id) {
      localStorage.setItem(LS_KEYS.FOLDER_ID, id);
      localStorage.setItem(LS_KEYS.FOLDER_NAME, name || 'Cartella Vault');
      // Pulisce i metadati fileId precedenti (appartengono a un'altra cartella)
      writeJsonLS(LS_KEYS.META, {});
    } else {
      localStorage.removeItem(LS_KEYS.FOLDER_ID);
      localStorage.removeItem(LS_KEYS.FOLDER_NAME);
      writeJsonLS(LS_KEYS.META, {});
    }
  },

  getUserEmail() {
    return (localStorage.getItem(LS_KEYS.USER_EMAIL) || '').trim();
  },

  getLastSyncIso() {
    return localStorage.getItem(LS_KEYS.LAST_SYNC) || '';
  },

  getPendingWrites() {
    const list = readJsonLS(LS_KEYS.PENDING, []);
    return Array.isArray(list) ? list : [];
  },

  markPendingWrite(filename) {
    const set = new Set(this.getPendingWrites());
    set.add(filename);
    writeJsonLS(LS_KEYS.PENDING, [...set]);
  },

  clearPendingWrite(filename) {
    const set = new Set(this.getPendingWrites());
    set.delete(filename);
    writeJsonLS(LS_KEYS.PENDING, [...set]);
  },

  getFileMetaMap() {
    return readJsonLS(LS_KEYS.META, {});
  },

  setFileMeta(filename, meta) {
    const map = this.getFileMetaMap();
    map[filename] = meta;
    writeJsonLS(LS_KEYS.META, map);
  },

  readLocalCache(filename) {
    return readJsonLS(LS_KEYS.CACHE_PREFIX + filename, null);
  },

  writeLocalCache(filename, dataObj) {
    writeJsonLS(LS_KEYS.CACHE_PREFIX + filename, dataObj);
  },

  hasLocalCache() {
    return VAULT_FILES.some((f) => this.readLocalCache(f) !== null);
  },

  getAccessToken() {
    const tok = localStorage.getItem(LS_KEYS.TOKEN) || '';
    const exp = Number(localStorage.getItem(LS_KEYS.TOKEN_EXP) || 0);
    if (!tok || Date.now() >= exp - 60000) return '';
    return tok;
  },

  isSignedIn() {
    return Boolean(this.getAccessToken());
  },

  hasStoredSession() {
    return Boolean(this.getClientId() && (this.getAccessToken() || this.getUserEmail()));
  },

  signOut() {
    const tok = localStorage.getItem(LS_KEYS.TOKEN);
    localStorage.removeItem(LS_KEYS.TOKEN);
    localStorage.removeItem(LS_KEYS.TOKEN_EXP);
    localStorage.removeItem(LS_KEYS.USER_EMAIL);
    try {
      if (tok && window.google?.accounts?.oauth2?.revoke) {
        window.google.accounts.oauth2.revoke(tok, () => {});
      }
    } catch {}
  },

  async signIn({ prompt = 'select_account' } = {}) {
    const clientId = this.getClientId();
    if (!clientId) {
      throw new Error('Inserisci prima il tuo Google Client ID nelle impostazioni.');
    }
    if (!navigator.onLine) {
      throw new Error('Sei offline: impossibile accedere a Google Drive ora.');
    }

    await loadGisScript();

    const token = await new Promise((resolve, reject) => {
      if (!tokenClient || tokenClientForId !== clientId) {
        tokenClient = window.google.accounts.oauth2.initTokenClient({
          client_id: clientId,
          scope: DRIVE_SCOPE,
          callback: () => {}
        });
        tokenClientForId = clientId;
      }

      let settled = false;
      tokenClient.callback = (resp) => {
        if (settled) return;
        settled = true;
        if (resp?.error) {
          reject(new Error(resp.error_description || resp.error || 'Accesso Google annullato'));
          return;
        }
        if (!resp?.access_token) {
          reject(new Error('Token Google non ricevuto'));
          return;
        }
        const expiresInSec = Number(resp.expires_in) || 3500;
        localStorage.setItem(LS_KEYS.TOKEN, resp.access_token);
        localStorage.setItem(LS_KEYS.TOKEN_EXP, String(Date.now() + expiresInSec * 1000));
        resolve(resp.access_token);
      };

      tokenClient.error_callback = (err) => {
        if (settled) return;
        settled = true;
        reject(new Error(err?.message || 'Popup di accesso Google chiuso o bloccato'));
      };

      try {
        tokenClient.requestAccessToken({ prompt });
      } catch (err) {
        settled = true;
        reject(err);
      }
    });

    // Recupera email utente
    try {
      const about = await this._fetchJson(`${DRIVE_API_BASE}/about?fields=user(emailAddress,displayName)`);
      if (about?.user?.emailAddress) {
        localStorage.setItem(LS_KEYS.USER_EMAIL, about.user.emailAddress);
      }
    } catch {}

    return token;
  },

  async ensureToken({ interactive = false } = {}) {
    const existing = this.getAccessToken();
    if (existing) return existing;
    if (!interactive) {
      // Prova refresh silenzioso solo se abbiamo gia fatto login una volta
      if (this.getClientId() && this.getUserEmail() && navigator.onLine) {
        try {
          return await this.signIn({ prompt: '' });
        } catch {
          return '';
        }
      }
      return '';
    }
    return this.signIn({ prompt: 'select_account' });
  },

  async _fetchRaw(url, options = {}) {
    const token = this.getAccessToken();
    if (!token) {
      const err = new Error('Sessione Google scaduta. Premi "Accedi con Google" per riconnetterti.');
      err.code = 'AUTH_REQUIRED';
      throw err;
    }

    const headers = new Headers(options.headers || {});
    headers.set('Authorization', `Bearer ${token}`);

    const res = await fetch(url, { ...options, headers });
    if (res.status === 401) {
      localStorage.removeItem(LS_KEYS.TOKEN);
      localStorage.removeItem(LS_KEYS.TOKEN_EXP);
      const err = new Error('Sessione Google scaduta. Riconnettiti in Impostazioni.');
      err.code = 'AUTH_REQUIRED';
      throw err;
    }
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Google Drive errore ${res.status}: ${text.slice(0, 180) || res.statusText}`);
    }
    return res;
  },

  async _fetchJson(url, options = {}) {
    const res = await this._fetchRaw(url, options);
    return res.json();
  },

  /**
   * Cerca automaticamente su Google Drive le cartelle che contengono `tasks.json`
   * cosi l'utente trova subito il proprio Vault (es. vault_backup_v1_2026-11-02).
   */
  async discoverVaultFolders() {
    const q = encodeURIComponent("name = 'tasks.json' and trashed = false");
    const fields = encodeURIComponent('files(id,name,parents,modifiedTime,size)');
    const data = await this._fetchJson(
      `${DRIVE_API_BASE}/files?q=${q}&fields=${fields}&orderBy=modifiedTime desc&pageSize=25`
    );

    const files = Array.isArray(data?.files) ? data.files : [];
    const seenFolderIds = new Set();
    const folders = [];

    for (const f of files) {
      const parentId = Array.isArray(f.parents) ? f.parents[0] : null;
      if (!parentId || seenFolderIds.has(parentId)) continue;
      seenFolderIds.add(parentId);

      try {
        const meta = await this._fetchJson(
          `${DRIVE_API_BASE}/files/${encodeURIComponent(parentId)}?fields=id,name,parents,modifiedTime`
        );
        let parentLabel = '';
        if (Array.isArray(meta.parents) && meta.parents[0]) {
          try {
            const grand = await this._fetchJson(
              `${DRIVE_API_BASE}/files/${encodeURIComponent(meta.parents[0])}?fields=name`
            );
            parentLabel = grand?.name || '';
          } catch {}
        }
        folders.push({
          id: meta.id,
          name: meta.name || 'Cartella senza nome',
          parentName: parentLabel,
          tasksModifiedTime: f.modifiedTime || meta.modifiedTime || '',
          tasksSize: Number(f.size) || 0
        });
      } catch {}
    }

    return folders;
  },

  async listSubFolders(parentId = 'root') {
    const q = encodeURIComponent(
      `'${escapeDriveQuery(parentId)}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
    );
    const fields = encodeURIComponent('files(id,name,modifiedTime)');
    const data = await this._fetchJson(
      `${DRIVE_API_BASE}/files?q=${q}&fields=${fields}&orderBy=name&pageSize=80`
    );
    return Array.isArray(data?.files) ? data.files : [];
  },

  async _listVaultFolderFiles(folderId) {
    const q = encodeURIComponent(`'${escapeDriveQuery(folderId)}' in parents and trashed = false`);
    const fields = encodeURIComponent('files(id,name,mimeType,modifiedTime,size)');
    const data = await this._fetchJson(`${DRIVE_API_BASE}/files?q=${q}&fields=${fields}&pageSize=100`);
    return Array.isArray(data?.files) ? data.files : [];
  },

  async _downloadJsonFile(fileId) {
    const res = await this._fetchRaw(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`);
    const text = await res.text();
    if (!text.trim()) return null;
    return JSON.parse(text);
  },

  loadCachedVaultAll() {
    const folder = this.getSelectedFolder();
    return {
      fromCache: true,
      folderName: folder?.name || 'Cache locale',
      tasks: this.readLocalCache('tasks.json'),
      tags: this.readLocalCache('tags.json'),
      settings: this.readLocalCache('settings.json'),
      expenses: this.readLocalCache('expenses.json'),
      notes: this.readLocalCache('notes.json')
    };
  },

  async loadVaultAll() {
    const folder = this.getSelectedFolder();
    if (!navigator.onLine || !this.isSignedIn() || !folder) {
      return this.loadCachedVaultAll();
    }

    const files = await this._listVaultFolderFiles(folder.id);
    const byName = new Map();
    for (const f of files) {
      // Se ci fossero duplicati col medesimo nome, vince il piu recente
      const existing = byName.get(f.name);
      if (!existing || Date.parse(f.modifiedTime || 0) > Date.parse(existing.modifiedTime || 0)) {
        byName.set(f.name, f);
      }
    }

    const pendingSet = new Set(this.getPendingWrites());
    const result = {
      fromCache: false,
      folderName: folder.name,
      tasks: null,
      tags: null,
      settings: null,
      expenses: null,
      notes: null
    };

    const keyMap = {
      'tasks.json': 'tasks',
      'tags.json': 'tags',
      'settings.json': 'settings',
      'expenses.json': 'expenses',
      'notes.json': 'notes'
    };

    await Promise.all(
      VAULT_FILES.map(async (filename) => {
        const key = keyMap[filename];
        const remoteFile = byName.get(filename);
        if (!remoteFile) {
          result[key] = this.readLocalCache(filename);
          return;
        }

        const remoteData = await this._downloadJsonFile(remoteFile.id);
        this.setFileMeta(filename, {
          id: remoteFile.id,
          modifiedTime: remoteFile.modifiedTime || ''
        });

        // Se notes.json aveva modifiche offline in sospeso, unisci automaticamente!
        if (filename === 'notes.json' && pendingSet.has('notes.json')) {
          const localCached = this.readLocalCache('notes.json');
          const merged = mergeNotesStates(localCached, remoteData);
          result[key] = merged;
          this.writeLocalCache(filename, merged);
          return;
        }

        // Se un altro file aveva modifiche offline, mantieni i dati locali finche non vengono inviati/risolti
        if (pendingSet.has(filename)) {
          const localCached = this.readLocalCache(filename);
          if (localCached !== null) {
            result[key] = localCached;
            return;
          }
        }

        result[key] = remoteData;
        if (remoteData !== null) {
          this.writeLocalCache(filename, remoteData);
        }
      })
    );

    localStorage.setItem(LS_KEYS.LAST_SYNC, new Date().toISOString());
    return result;
  },

  async _createJsonFile(folderId, filename, jsonString) {
    const boundary = `pom_boundary_${Date.now()}`;
    const metadata = JSON.stringify({
      name: filename,
      parents: [folderId],
      mimeType: 'application/json'
    });
    const body =
      `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${metadata}\r\n` +
      `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${jsonString}\r\n` +
      `--${boundary}--`;

    return this._fetchJson(
      `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,modifiedTime`,
      {
        method: 'POST',
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body
      }
    );
  },

  async _updateJsonFile(fileId, jsonString) {
    return this._fetchJson(
      `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(fileId)}?uploadType=media&fields=id,modifiedTime`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json; charset=UTF-8' },
        body: jsonString
      }
    );
  },

  async saveVaultJson(filename, dataObj, { force = false } = {}) {
    // 1. Salva sempre in cache locale per sicurezza istantanea
    this.writeLocalCache(filename, dataObj);

    const folder = this.getSelectedFolder();
    if (!navigator.onLine || !this.isSignedIn() || !folder) {
      this.markPendingWrite(filename);
      return { ok: true, savedLocal: true, syncedCloud: false };
    }

    const metaMap = this.getFileMetaMap();
    let meta = metaMap[filename];

    // Se non abbiamo il fileId in cache, controlla se nel frattempo e stato creato sul PC
    if (!meta?.id) {
      const files = await this._listVaultFolderFiles(folder.id);
      const found = files.find((f) => f.name === filename);
      if (found) {
        meta = { id: found.id, modifiedTime: found.modifiedTime || '' };
        this.setFileMeta(filename, meta);
      }
    }

    let payloadObj = dataObj;

    // 2. Controllo anti-sovrascrittura prima di scrivere
    if (meta?.id && !force) {
      const remoteMeta = await this._fetchJson(
        `${DRIVE_API_BASE}/files/${encodeURIComponent(meta.id)}?fields=id,modifiedTime`
      );
      if (meta.modifiedTime && remoteMeta?.modifiedTime && remoteMeta.modifiedTime !== meta.modifiedTime) {
        if (filename === 'notes.json') {
          const remoteData = await this._downloadJsonFile(meta.id);
          payloadObj = mergeNotesStates(dataObj, remoteData);
          this.writeLocalCache(filename, payloadObj);
        } else {
          this.markPendingWrite(filename);
          return {
            ok: false,
            conflict: true,
            filename,
            remoteModifiedTime: remoteMeta.modifiedTime
          };
        }
      }
    }

    const jsonString = JSON.stringify(payloadObj, null, 2);
    const updated = meta?.id
      ? await this._updateJsonFile(meta.id, jsonString)
      : await this._createJsonFile(folder.id, filename, jsonString);

    this.setFileMeta(filename, {
      id: updated.id,
      modifiedTime: updated.modifiedTime || new Date().toISOString()
    });
    this.clearPendingWrite(filename);
    localStorage.setItem(LS_KEYS.LAST_SYNC, new Date().toISOString());

    return {
      ok: true,
      savedLocal: true,
      syncedCloud: true,
      mergedData: payloadObj !== dataObj ? payloadObj : null
    };
  },

  async flushPendingWrites() {
    const pending = this.getPendingWrites();
    if (pending.length === 0) return { flushed: 0, conflicts: [] };
    if (!navigator.onLine || !this.isSignedIn() || !this.getSelectedFolder()) {
      return { flushed: 0, conflicts: [] };
    }

    let flushed = 0;
    const conflicts = [];
    for (const filename of pending) {
      const cached = this.readLocalCache(filename);
      if (cached === null) {
        this.clearPendingWrite(filename);
        continue;
      }
      const res = await this.saveVaultJson(filename, cached);
      if (res.conflict) {
        conflicts.push(res);
      } else if (res.syncedCloud) {
        flushed += 1;
      }
    }
    return { flushed, conflicts };
  },

  async _ensureChildFolder(parentId, folderName) {
    const q = encodeURIComponent(
      `'${escapeDriveQuery(parentId)}' in parents and name = '${escapeDriveQuery(folderName)}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
    );
    const list = await this._fetchJson(`${DRIVE_API_BASE}/files?q=${q}&fields=files(id,name)&pageSize=5`);
    if (list?.files?.length > 0) return list.files[0].id;

    const created = await this._fetchJson(`${DRIVE_API_BASE}/files?fields=id,name`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify({
        name: folderName,
        mimeType: 'application/vnd.google-apps.folder',
        parents: [parentId]
      })
    });
    return created.id;
  },

  async saveAttachment(subFolder, fileName, base64Data, mimeType = 'application/octet-stream') {
    const folder = this.getSelectedFolder();
    if (!folder) throw new Error('Seleziona prima la cartella Vault su Google Drive.');
    if (!navigator.onLine || !this.isSignedIn()) {
      throw new Error('Devi essere online e connesso a Google Drive per caricare allegati.');
    }

    const attRootId = await this._ensureChildFolder(folder.id, 'attachments');
    const cleanSub = String(subFolder || 'expenses').replace(/[^a-zA-Z0-9_-]/g, '_');
    const targetFolderId = await this._ensureChildFolder(attRootId, cleanSub);

    const bytes = base64ToUint8Array(base64Data);
    const safeName = String(fileName || 'allegato.bin').replace(/[\\/:*?"<>|]/g, '_');

    // Se esiste gia un file con lo stesso nome, aggiorna invece di duplicare
    const q = encodeURIComponent(
      `'${escapeDriveQuery(targetFolderId)}' in parents and name = '${escapeDriveQuery(safeName)}' and trashed = false`
    );
    const existing = await this._fetchJson(`${DRIVE_API_BASE}/files?q=${q}&fields=files(id)&pageSize=1`);

    if (existing?.files?.length > 0) {
      await this._fetchJson(
        `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(existing.files[0].id)}?uploadType=media&fields=id`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': mimeType || 'application/octet-stream' },
          body: bytes
        }
      );
    } else {
      const boundary = `pom_bin_${Date.now()}`;
      const metaPart = new TextEncoder().encode(
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
        JSON.stringify({ name: safeName, parents: [targetFolderId] }) +
        `\r\n--${boundary}\r\nContent-Type: ${mimeType || 'application/octet-stream'}\r\n\r\n`
      );
      const endPart = new TextEncoder().encode(`\r\n--${boundary}--`);
      const combined = new Uint8Array(metaPart.length + bytes.length + endPart.length);
      combined.set(metaPart, 0);
      combined.set(bytes, metaPart.length);
      combined.set(endPart, metaPart.length + bytes.length);

      await this._fetchJson(
        `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id`,
        {
          method: 'POST',
          headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
          body: combined
        }
      );
    }

    return {
      relativePath: `attachments/${cleanSub}/${safeName}`,
      fileName: safeName,
      size: bytes.length
    };
  },

  async readAttachment(relativePath) {
    const folder = this.getSelectedFolder();
    if (!folder || !this.isSignedIn()) {
      throw new Error('Connettiti a Google Drive per aprire gli allegati.');
    }

    const parts = String(relativePath || '').replace(/\\/g, '/').split('/').filter(Boolean);
    if (parts.length === 0) throw new Error('Percorso allegato non valido.');

    let currentParent = folder.id;
    for (let i = 0; i < parts.length - 1; i++) {
      const seg = parts[i];
      const q = encodeURIComponent(
        `'${escapeDriveQuery(currentParent)}' in parents and name = '${escapeDriveQuery(seg)}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
      );
      const res = await this._fetchJson(`${DRIVE_API_BASE}/files?q=${q}&fields=files(id)&pageSize=1`);
      if (!res?.files?.length) throw new Error(`Cartella allegati non trovata su Drive: ${seg}`);
      currentParent = res.files[0].id;
    }

    const fileName = parts[parts.length - 1];
    const qFile = encodeURIComponent(
      `'${escapeDriveQuery(currentParent)}' in parents and name = '${escapeDriveQuery(fileName)}' and trashed = false`
    );
    const list = await this._fetchJson(`${DRIVE_API_BASE}/files?q=${qFile}&fields=files(id,mimeType,name)&pageSize=1`);
    if (!list?.files?.length) throw new Error(`Allegato non trovato su Drive: ${fileName}`);

    const file = list.files[0];
    const raw = await this._fetchRaw(`${DRIVE_API_BASE}/files/${encodeURIComponent(file.id)}?alt=media`);
    const buf = await raw.arrayBuffer();
    const mime = file.mimeType || raw.headers.get('content-type') || 'application/octet-stream';
    const b64 = arrayBufferToBase64(buf);
    return {
      fileName: file.name,
      mime,
      dataUrl: `data:${mime};base64,${b64}`
    };
  }
};
