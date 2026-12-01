import { MobileStore, showMobileToast } from './mobileStore.js';
import { GoogleDriveVault } from '../core/googleDriveVault.js';
import { THEME_PRESETS, normalizeThemePresetKey } from '../core/theme.js';
import { icon } from '../core/icons.js';
import { escapeHtml } from '../core/dom.js';

let discoveredFolders = null;
let manualFolders = null;
let manualParentStack = [];

export function renderMobileSettings(container) {
  const clientId = GoogleDriveVault.getClientId();
  const folder = GoogleDriveVault.getSelectedFolder();
  const signedIn = GoogleDriveVault.isSignedIn();
  const email = GoogleDriveVault.getUserEmail();
  const pending = GoogleDriveVault.getPendingWrites();
  const lastSync = GoogleDriveVault.getLastSyncIso();
  const normPreset = normalizeThemePresetKey(MobileStore.settings.themePreset);
  const currentOrigin = window.location.origin;

  const lastSyncLabel = lastSync
    ? new Date(lastSync).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    : 'Mai sincronizzato';

  container.innerHTML = `
    ${MobileStore.backendMode === 'local-server' ? `
      <div class="m-card">
        <div class="m-section-label">Modalità Server Locale</div>
        <p style="margin:6px 0 0; font-size:0.82rem; color:var(--fg-secondary);">
          Stai usando la versione mobile collegata al server locale <code>server.js</code>. Quando la pubblicherai su GitHub Pages si collegherà direttamente al tuo Google Drive anche a PC spento!
        </p>
      </div>
    ` : `
      <div class="m-card" style="display:flex; flex-direction:column; gap:10px;">
        <div class="m-section-label">
          <span>1. Google Cloud Client ID</span>
          <span>${clientId ? 'Configurato' : 'Richiesto'}</span>
        </div>
        <div style="font-size:0.78rem; color:var(--fg-secondary); line-height:1.45;">
          Il Client ID rimane salvato <strong>solo</strong> sul tuo telefono. Su Google Cloud Console aggiungi questa origine autorizzata:
        </div>
        <div style="display:flex; align-items:center; gap:6px;">
          <div class="m-code-box" style="flex:1;">${escapeHtml(currentOrigin)}</div>
          <button type="button" class="m-btn m-btn-sm" id="m-set-copy-origin">${icon('copy', 'icon-sm')}</button>
        </div>
        <div style="display:flex; gap:6px;">
          <input type="text" class="m-input" id="m-set-client-id" placeholder="xxxxx.apps.googleusercontent.com" value="${escapeHtml(clientId)}" />
          <button type="button" class="m-btn m-btn-primary" id="m-set-save-cid">Salva</button>
        </div>
      </div>

      <div class="m-card" style="display:flex; flex-direction:column; gap:10px;">
        <div class="m-section-label">
          <span>2. Account Google Drive</span>
          <span>${signedIn ? 'Connesso' : 'Disconnesso'}</span>
        </div>
        ${email ? `<div style="font-size:0.82rem; color:var(--fg-secondary);">Account: <strong>${escapeHtml(email)}</strong></div>` : ''}
        <div style="display:flex; flex-wrap:wrap; gap:8px;">
          <button type="button" class="m-btn m-btn-primary" id="m-set-signin">
            ${icon('cloud', 'icon-sm')}
            <span>${signedIn ? 'Rinnova accesso Google' : 'Accedi con Google'}</span>
          </button>
          ${(signedIn || email) ? `<button type="button" class="m-btn m-btn-ghost" id="m-set-signout">Disconnetti</button>` : ''}
        </div>
      </div>

      <div class="m-card" style="display:flex; flex-direction:column; gap:10px;">
        <div class="m-section-label">
          <span>3. Cartella Vault su Google Drive</span>
          <span>${folder ? 'Attiva' : 'Da scegliere'}</span>
        </div>
        ${folder ? `
          <div class="m-code-box">
            <strong>${escapeHtml(folder.name)}</strong>
          </div>
        ` : `
          <div style="font-size:0.8rem; color:var(--fg-secondary);">
            Scegli la stessa cartella che usi su PC (es. <code>vault_backup_v1_2026-11-02</code>).
          </div>
        `}
        <div style="display:flex; flex-wrap:wrap; gap:8px;">
          <button type="button" class="m-btn" id="m-set-discover">
            ${icon('search', 'icon-sm')}
            <span>Trova il mio Vault</span>
          </button>
          <button type="button" class="m-btn m-btn-ghost" id="m-set-browse">
            ${icon('folder', 'icon-sm')}
            <span>Sfoglia Drive</span>
          </button>
        </div>

        ${Array.isArray(discoveredFolders) ? `
          <div style="display:flex; flex-direction:column; gap:6px; padding-top:4px; border-top:1px solid var(--border-hairline);">
            <span class="m-field-label">Cartelle trovate con tasks.json (${discoveredFolders.length})</span>
            ${discoveredFolders.length === 0 ? `
              <div style="font-size:0.78rem; color:var(--fg-muted);">Nessun file tasks.json trovato. Usa "Sfoglia Drive".</div>
            ` : discoveredFolders.map((f) => `
              <button type="button" class="m-btn" style="justify-content:space-between; width:100%;" data-pick-folder="${escapeHtml(f.id)}" data-pick-fname="${escapeHtml(f.name)}">
                <span style="overflow:hidden; text-overflow:ellipsis;">${escapeHtml(f.parentName ? `${f.parentName} / ${f.name}` : f.name)}</span>
                <span style="font-size:0.7rem; opacity:0.7;">Seleziona</span>
              </button>
            `).join('')}
          </div>
        ` : ''}

        ${Array.isArray(manualFolders) ? `
          <div style="display:flex; flex-direction:column; gap:6px; padding-top:4px; border-top:1px solid var(--border-hairline);">
            <div style="display:flex; align-items:center; justify-content:space-between;">
              <span class="m-field-label">Sfoglia cartelle Drive</span>
              ${manualParentStack.length > 0 ? `<button type="button" class="m-btn m-btn-sm m-btn-ghost" id="m-set-browse-up">← Indietro</button>` : ''}
            </div>
            ${manualFolders.length === 0 ? `<div style="font-size:0.78rem; color:var(--fg-muted);">Nessuna sottocartella.</div>` : manualFolders.map((f) => `
              <div style="display:flex; gap:6px;">
                <button type="button" class="m-btn" style="flex:1; justify-content:flex-start; overflow:hidden; text-overflow:ellipsis;" data-browse-into="${escapeHtml(f.id)}" data-browse-name="${escapeHtml(f.name)}">
                  ${icon('folder', 'icon-sm')} ${escapeHtml(f.name)}
                </button>
                <button type="button" class="m-btn m-btn-sm m-btn-primary" data-pick-folder="${escapeHtml(f.id)}" data-pick-fname="${escapeHtml(f.name)}">Usa</button>
              </div>
            `).join('')}
          </div>
        ` : ''}
      </div>

      <div class="m-card" style="display:flex; flex-direction:column; gap:8px;">
        <div class="m-section-label">
          <span>Stato Sincronizzazione</span>
          <span>${escapeHtml(MobileStore.syncStatus.label)}</span>
        </div>
        <div style="font-size:0.8rem; color:var(--fg-secondary);">
          ${escapeHtml(MobileStore.syncStatus.detail)}<br/>
          Ultimo sync: <strong>${escapeHtml(lastSyncLabel)}</strong>
          ${pending.length > 0 ? `<br/>In coda offline: <strong>${escapeHtml(pending.join(', '))}</strong>` : ''}
        </div>
        <button type="button" class="m-btn m-btn-primary" id="m-set-sync-now">
          ${icon('refresh', 'icon-sm')}
          <span>Sincronizza adesso</span>
        </button>
      </div>
    `}

    <div class="m-card" style="display:flex; flex-direction:column; gap:10px;">
      <div class="m-section-label">Tema Visivo</div>
      <div class="m-grid-2">
        ${Object.entries(THEME_PRESETS).map(([key, p]) => `
          <button type="button" class="m-btn ${normPreset === key ? 'm-btn-primary' : ''}" data-m-theme="${key}" style="justify-content:flex-start;">
            <span style="width:12px; height:12px; border-radius:50%; background:${p.bgApp}; border:1.5px solid ${p.fgPrimary}; flex-shrink:0;"></span>
            <span>${escapeHtml(p.label)}</span>
          </button>
        `).join('')}
      </div>
    </div>

    ${MobileStore.deferredInstallPrompt ? `
      <div class="m-card" style="display:flex; flex-direction:column; gap:8px;">
        <div class="m-section-label">App Android</div>
        <div style="font-size:0.8rem; color:var(--fg-secondary);">
          Installa peaceofmind sulla schermata Home del telefono come vera app a schermo intero.
        </div>
        <button type="button" class="m-btn m-btn-primary" id="m-set-install-pwa">
          ${icon('smartphone', 'icon-sm')}
          <span>Installa sulla schermata Home</span>
        </button>
      </div>
    ` : ''}
  `;

  container.querySelector('#m-set-copy-origin')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(currentOrigin);
      showMobileToast('Origine copiata negli appunti');
    } catch {
      showMobileToast(currentOrigin);
    }
  });

  container.querySelector('#m-set-save-cid')?.addEventListener('click', () => {
    const val = container.querySelector('#m-set-client-id')?.value || '';
    GoogleDriveVault.setClientId(val);
    MobileStore.refreshSyncStatus();
    MobileStore.notify('settings');
    showMobileToast(val.trim() ? 'Client ID salvato' : 'Client ID rimosso');
  });

  container.querySelector('#m-set-signin')?.addEventListener('click', async () => {
    const inpVal = container.querySelector('#m-set-client-id')?.value?.trim();
    if (inpVal) GoogleDriveVault.setClientId(inpVal);
    try {
      await GoogleDriveVault.signIn({ prompt: 'select_account' });
      showMobileToast('Accesso Google riuscito');
      MobileStore.refreshSyncStatus();
      if (GoogleDriveVault.getSelectedFolder()) {
        await MobileStore.syncNow({ interactive: false });
      } else {
        discoveredFolders = await GoogleDriveVault.discoverVaultFolders();
        MobileStore.notify('settings');
      }
    } catch (err) {
      showMobileToast(err?.message || 'Accesso Google fallito');
    }
  });

  container.querySelector('#m-set-signout')?.addEventListener('click', () => {
    GoogleDriveVault.signOut();
    discoveredFolders = null;
    manualFolders = null;
    MobileStore.refreshSyncStatus();
    MobileStore.notify('settings');
    showMobileToast('Disconnesso da Google Drive');
  });

  container.querySelector('#m-set-discover')?.addEventListener('click', async () => {
    try {
      const tok = await GoogleDriveVault.ensureToken({ interactive: true });
      if (!tok) return;
      showMobileToast('Cerco cartelle Vault su Drive…');
      manualFolders = null;
      discoveredFolders = await GoogleDriveVault.discoverVaultFolders();
      MobileStore.notify('settings');
    } catch (err) {
      showMobileToast(err?.message || 'Errore ricerca su Drive');
    }
  });

  container.querySelector('#m-set-browse')?.addEventListener('click', async () => {
    try {
      const tok = await GoogleDriveVault.ensureToken({ interactive: true });
      if (!tok) return;
      discoveredFolders = null;
      manualParentStack = [];
      manualFolders = await GoogleDriveVault.listSubFolders('root');
      MobileStore.notify('settings');
    } catch (err) {
      showMobileToast(err?.message || 'Errore sfoglia Drive');
    }
  });

  container.querySelector('#m-set-browse-up')?.addEventListener('click', async () => {
    manualParentStack.pop();
    const parentId = manualParentStack.length > 0 ? manualParentStack[manualParentStack.length - 1] : 'root';
    manualFolders = await GoogleDriveVault.listSubFolders(parentId);
    MobileStore.notify('settings');
  });

  container.querySelectorAll('[data-browse-into]').forEach((b) => {
    b.addEventListener('click', async () => {
      const id = b.dataset.browseInto;
      manualParentStack.push(id);
      manualFolders = await GoogleDriveVault.listSubFolders(id);
      MobileStore.notify('settings');
    });
  });

  container.querySelectorAll('[data-pick-folder]').forEach((b) => {
    b.addEventListener('click', async () => {
      GoogleDriveVault.setSelectedFolder(b.dataset.pickFolder, b.dataset.pickFname);
      discoveredFolders = null;
      manualFolders = null;
      showMobileToast(`Vault selezionato: ${b.dataset.pickFname}`);
      await MobileStore.syncNow({ interactive: false });
    });
  });

  container.querySelector('#m-set-sync-now')?.addEventListener('click', () => {
    MobileStore.syncNow({ interactive: true });
  });

  container.querySelectorAll('[data-m-theme]').forEach((b) => {
    b.addEventListener('click', () => {
      MobileStore.settings.themePreset = b.dataset.mTheme;
      MobileStore.settings.customColors = null;
      MobileStore.saveSettings('settings');
    });
  });

  container.querySelector('#m-set-install-pwa')?.addEventListener('click', async () => {
    const promptEvt = MobileStore.deferredInstallPrompt;
    if (!promptEvt) return;
    promptEvt.prompt();
    await promptEvt.userChoice;
    MobileStore.deferredInstallPrompt = null;
    MobileStore.notify('settings');
  });
}
