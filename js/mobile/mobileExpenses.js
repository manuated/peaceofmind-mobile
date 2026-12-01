import { MobileStore, showMobileToast } from './mobileStore.js';
import { icon } from '../core/icons.js';
import { escapeHtml } from '../core/dom.js';
import { formatLocalISO } from '../modules/tasks/taskModel.js';
import {
  createLedger,
  slugifyForFolder,
  buildAttachmentFileName,
  roundEuro,
  getEntryMagnitude,
  getEntrySignedAmount,
  formatEuro,
  formatExpenseDateLabel,
  computeLedgerBalances,
  filterAndSortEntries
} from '../modules/expenses/expenseModel.js';

function getActiveLedger() {
  const ledgers = MobileStore.expenses?.ledgers || [];
  if (ledgers.length === 0) return null;
  return ledgers.find((l) => l.id === MobileStore.expenses.activeLedgerId) || ledgers[0];
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      resolve(res.includes(',') ? res.split(',')[1] : res);
    };
    reader.onerror = () => reject(new Error('Errore lettura file'));
    reader.readAsDataURL(file);
  });
}

export function renderMobileExpenses(container) {
  const ledgers = MobileStore.expenses?.ledgers || [];
  const ledger = getActiveLedger();
  const ui = MobileStore.expensesUI;

  if (!ledger) {
    container.innerHTML = `
      <div class="m-empty">
        <div>${icon('wallet', 'icon-lg')}</div>
        <div>Nessun bilancio condiviso presente.</div>
        <button type="button" class="m-btn m-btn-primary" id="m-exp-create-first">
          ${icon('plus', 'icon-sm')}
          <span>Crea primo bilancio</span>
        </button>
      </div>
    `;
    container.querySelector('#m-exp-create-first')?.addEventListener('click', openNewLedgerSheet);
    return;
  }

  const peopleMap = new Map((ledger.people || []).map((p) => [p.id, p.name]));
  const balances = computeLedgerBalances(ledger);
  const filteredEntries = filterAndSortEntries(ledger.entries || [], {
    query: ui.search,
    paidBy: ui.paidBy,
    sortBy: 'date',
    sortDir: 'desc'
  });

  container.innerHTML = `
    <div style="display:flex; align-items:center; gap:6px;">
      <select class="m-select" id="m-exp-ledger-sel" style="flex:1;">
        ${ledgers.map((l) => `
          <option value="${escapeHtml(l.id)}" ${l.id === ledger.id ? 'selected' : ''}>${escapeHtml(l.name)}</option>
        `).join('')}
      </select>
      <button type="button" class="m-btn m-btn-sm" id="m-exp-new-ledger" title="Nuovo bilancio">
        ${icon('plus', 'icon-sm')}
      </button>
    </div>

    <div class="m-totals-strip">
      ${balances.perPerson.map((p) => `
        <div class="m-total-tile">
          <span class="m-total-name">${escapeHtml(p.name)}</span>
          <span class="m-total-val ${p.total > 0 ? 'm-val-pos' : 'm-val-neg'}">${escapeHtml(formatEuro(p.total))}</span>
        </div>
      `).join('')}
      <div class="m-total-tile common">
        <span class="m-total-name">In comune</span>
        <span class="m-total-val ${balances.commonTotal > 0 ? 'm-val-pos' : 'm-val-neg'}">${escapeHtml(formatEuro(balances.commonTotal))}</span>
      </div>
    </div>

    <div style="display:flex; flex-wrap:wrap; gap:6px; align-items:center;">
      <button type="button" class="m-btn m-btn-sm" id="m-exp-forfait-btn">
        <span>Bilanciamento forfettario${balances.suggestedForfait > 0 ? ` (+${formatEuro(balances.suggestedForfait)})` : ''}</span>
      </button>
      ${balances.settlements.length > 0 ? `
        <button type="button" class="m-btn m-btn-sm m-btn-ghost" id="m-exp-settle-btn">
          <span>Pareggio finale (${balances.settlements.length})</span>
        </button>
      ` : ''}
    </div>

    <div class="m-search-row">
      <div class="m-search-box">
        <span class="m-search-ic">${icon('search', 'icon-sm')}</span>
        <input type="text" class="m-input" id="m-exp-search" placeholder="Cerca spese o prodotti..." value="${escapeHtml(ui.search)}" />
        ${ui.search ? `<button type="button" class="m-search-clear" id="m-exp-search-clear">${icon('close', 'icon-sm')}</button>` : ''}
      </div>
    </div>

    <div class="m-chip-wrap">
      <button type="button" class="m-chip ${ui.paidBy === 'ALL' ? 'active' : ''}" data-exp-filter="ALL">Tutti</button>
      ${(ledger.people || []).map((p) => `
        <button type="button" class="m-chip ${ui.paidBy === p.id ? 'active' : ''}" data-exp-filter="${escapeHtml(p.id)}">${escapeHtml(p.name)}</button>
      `).join('')}
      <button type="button" class="m-chip ${ui.paidBy === '__COMMON__' ? 'active' : ''}" data-exp-filter="__COMMON__">In comune</button>
    </div>

    ${filteredEntries.length === 0 ? `
      <div class="m-empty">
        <div>${icon('wallet', 'icon-lg')}</div>
        <div>Nessuna voce trovata in questo bilancio.</div>
      </div>
    ` : `
      <div class="m-task-list">
        ${filteredEntries.map((entry) => renderExpenseRowHtml(entry, peopleMap, ui.expandedIds.has(entry.id))).join('')}
      </div>
    `}

    <button type="button" class="m-fab" id="m-fab-new-expense" aria-label="Nuova spesa">
      ${icon('plus', 'icon-lg')}
    </button>
  `;

  container.querySelector('#m-exp-ledger-sel')?.addEventListener('change', (e) => {
    MobileStore.expenses.activeLedgerId = e.target.value;
    ui.paidBy = 'ALL';
    MobileStore.saveExpenses('expenses');
  });

  container.querySelector('#m-exp-new-ledger')?.addEventListener('click', openNewLedgerSheet);
  container.querySelector('#m-exp-forfait-btn')?.addEventListener('click', () => openForfaitSheet(ledger, balances));
  container.querySelector('#m-exp-settle-btn')?.addEventListener('click', () => openSettlementsSheet(balances));

  const searchInp = container.querySelector('#m-exp-search');
  searchInp?.addEventListener('input', (e) => {
    ui.search = e.target.value;
    const caret = e.target.selectionStart;
    renderMobileExpenses(container);
    const nextInp = container.querySelector('#m-exp-search');
    if (nextInp) {
      nextInp.focus();
      try { nextInp.setSelectionRange(caret, caret); } catch {}
    }
  });

  container.querySelector('#m-exp-search-clear')?.addEventListener('click', () => {
    ui.search = '';
    MobileStore.notify('exp-ui');
  });

  container.querySelectorAll('[data-exp-filter]').forEach((b) => {
    b.addEventListener('click', () => {
      ui.paidBy = b.dataset.expFilter;
      MobileStore.notify('exp-ui');
    });
  });

  container.querySelectorAll('[data-toggle-folder]').forEach((b) => {
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = b.dataset.toggleFolder;
      if (ui.expandedIds.has(id)) ui.expandedIds.delete(id);
      else ui.expandedIds.add(id);
      MobileStore.notify('exp-ui');
    });
  });

  container.querySelectorAll('[data-view-att]').forEach((b) => {
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      openAttachmentPreview(b.dataset.viewAtt, b.dataset.viewName || 'Allegato');
    });
  });

  container.querySelectorAll('[data-edit-entry]').forEach((row) => {
    row.addEventListener('click', () => {
      const entry = (ledger.entries || []).find((x) => x.id === row.dataset.editEntry);
      if (entry) openExpenseEditorSheet(ledger, entry);
    });
  });

  container.querySelector('#m-fab-new-expense')?.addEventListener('click', () => {
    openExpenseEditorSheet(ledger, null);
  });
}

function renderExpenseRowHtml(entry, peopleMap, isExpanded) {
  const isForfait = entry.kind === 'forfait';
  const isFolder = entry.kind === 'folder';
  const signed = getEntrySignedAmount(entry);
  const whoLabel = isForfait
    ? 'Tutte le persone'
    : (entry.paidBy && entry.paidBy !== 'common' ? (peopleMap.get(entry.paidBy) || 'Persona') : 'In comune');
  const extras = Array.isArray(entry.attachments) ? entry.attachments : [];

  return `
    <div class="m-exp-row ${isForfait ? 'forfait' : ''}" data-edit-entry="${escapeHtml(entry.id)}">
      <div class="m-exp-top">
        <div class="m-exp-name">
          ${isFolder ? `${icon('folder', 'icon-sm')} ` : ''}${escapeHtml(entry.name || 'Spesa')}
        </div>
        <div class="m-exp-amount ${signed > 0 ? 'm-val-pos' : 'm-val-neg'}">
          ${escapeHtml(formatEuro(signed, signed > 0))}
        </div>
      </div>

      <div class="m-exp-sub">
        <span class="m-task-time">${escapeHtml(formatExpenseDateLabel(entry))}</span>
        <span class="m-tag-chip">${escapeHtml(whoLabel)}</span>
        ${isFolder ? `
          <button type="button" class="m-btn m-btn-sm m-btn-ghost" data-toggle-folder="${escapeHtml(entry.id)}" style="min-height:24px; padding:2px 6px;">
            ${isExpanded ? 'Nascondi' : `${(entry.items || []).length} prodotti`}
          </button>
        ` : ''}
        ${entry.receipt ? `
          <button type="button" class="m-btn m-btn-sm m-btn-ghost" data-view-att="${escapeHtml(entry.receipt.relativePath)}" data-view-name="${escapeHtml(entry.receipt.fileName || 'Ricevuta')}" style="min-height:24px; padding:2px 6px;">
            ${icon('paperclip', 'icon-sm')} Ricevuta
          </button>
        ` : ''}
        ${extras.map((att, i) => `
          <button type="button" class="m-btn m-btn-sm m-btn-ghost" data-view-att="${escapeHtml(att.relativePath)}" data-view-name="${escapeHtml(att.fileName || `File ${i + 1}`)}" style="min-height:24px; padding:2px 6px;">
            ${icon('paperclip', 'icon-sm')} #${i + 1}
          </button>
        `).join('')}
      </div>

      ${isFolder && isExpanded && Array.isArray(entry.items) && entry.items.length > 0 ? `
        <div class="m-exp-items">
          ${entry.items.map((it) => `
            <div class="m-exp-subitem">
              <span>${escapeHtml(it.name || 'Prodotto')}</span>
              <span style="font-family:var(--font-mono);">${escapeHtml(formatEuro(Number(it.price) || 0))}</span>
            </div>
          `).join('')}
        </div>
      ` : ''}
    </div>
  `;
}

function openNewLedgerSheet() {
  const host = document.getElementById('mobile-modal-layer');
  if (!host) return;
  host.innerHTML = `
    <div class="m-sheet-backdrop" id="m-nl-backdrop">
      <div class="m-sheet">
        <div class="m-sheet-header">
          <span class="m-sheet-title">Nuovo Bilancio Condiviso</span>
          <button type="button" class="m-icon-btn ghost" id="m-nl-close">${icon('close')}</button>
        </div>
        <div class="m-sheet-body">
          <div class="m-field">
            <label class="m-field-label" for="m-nl-name">Nome bilancio</label>
            <input type="text" class="m-input" id="m-nl-name" placeholder="es. Spese casa" />
          </div>
          <div class="m-field">
            <label class="m-field-label" for="m-nl-people">Persone (separate da virgola)</label>
            <input type="text" class="m-input" id="m-nl-people" placeholder="es. Manuel, Marco, Luca" value="Io" />
          </div>
        </div>
        <div class="m-sheet-footer">
          <button type="button" class="m-btn m-btn-ghost" id="m-nl-cancel">Annulla</button>
          <button type="button" class="m-btn m-btn-primary" id="m-nl-save">Crea</button>
        </div>
      </div>
    </div>
  `;
  const close = () => { host.innerHTML = ''; };
  host.querySelector('#m-nl-backdrop')?.addEventListener('click', (e) => { if (e.target.id === 'm-nl-backdrop') close(); });
  host.querySelector('#m-nl-close')?.addEventListener('click', close);
  host.querySelector('#m-nl-cancel')?.addEventListener('click', close);
  host.querySelector('#m-nl-save')?.addEventListener('click', () => {
    const name = host.querySelector('#m-nl-name')?.value?.trim();
    const rawPeople = (host.querySelector('#m-nl-people')?.value || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (!name) { showMobileToast('Inserisci un nome per il bilancio'); return; }
    const ledger = createLedger(name, rawPeople.length > 0 ? rawPeople : ['Io']);
    MobileStore.expenses.ledgers.push(ledger);
    MobileStore.expenses.activeLedgerId = ledger.id;
    MobileStore.saveExpenses('expenses');
    close();
    showMobileToast('Bilancio creato');
  });
}

function openForfaitSheet(ledger, balances) {
  const host = document.getElementById('mobile-modal-layer');
  if (!host) return;
  const suggested = balances.suggestedForfait || 0;
  const today = formatLocalISO(new Date());

  host.innerHTML = `
    <div class="m-sheet-backdrop" id="m-ff-backdrop">
      <div class="m-sheet">
        <div class="m-sheet-header">
          <span class="m-sheet-title">Bilanciamento forfettario</span>
          <button type="button" class="m-icon-btn ghost" id="m-ff-close">${icon('close')}</button>
        </div>
        <div class="m-sheet-body">
          <div style="font-size:0.82rem; color:var(--fg-secondary); line-height:1.45;">
            Aggiunge lo stesso importo positivo a tutte le persone (escluso "In comune") così da portare a zero chi ha speso di meno, senza spostare contanti.
            ${balances.forfaitZeroPerson ? `<br/>Suggerito: <strong>+${escapeHtml(formatEuro(suggested))}</strong> (porta <strong>${escapeHtml(balances.forfaitZeroPerson)}</strong> a 0,00 €).` : ''}
          </div>
          <div class="m-grid-2">
            <div class="m-field">
              <label class="m-field-label" for="m-ff-date">Data</label>
              <input type="date" class="m-input" id="m-ff-date" value="${today}" />
            </div>
            <div class="m-field">
              <label class="m-field-label" for="m-ff-amt">Importo (€)</label>
              <input type="number" step="0.01" min="0" class="m-input" id="m-ff-amt" value="${suggested.toFixed(2)}" />
            </div>
          </div>
        </div>
        <div class="m-sheet-footer">
          <button type="button" class="m-btn m-btn-ghost" id="m-ff-cancel">Annulla</button>
          <button type="button" class="m-btn m-btn-primary" id="m-ff-confirm">Registra bilanciamento</button>
        </div>
      </div>
    </div>
  `;

  const close = () => { host.innerHTML = ''; };
  host.querySelector('#m-ff-backdrop')?.addEventListener('click', (e) => { if (e.target.id === 'm-ff-backdrop') close(); });
  host.querySelector('#m-ff-close')?.addEventListener('click', close);
  host.querySelector('#m-ff-cancel')?.addEventListener('click', close);
  host.querySelector('#m-ff-confirm')?.addEventListener('click', () => {
    const amt = roundEuro(Math.abs(Number(host.querySelector('#m-ff-amt')?.value) || 0));
    const dt = host.querySelector('#m-ff-date')?.value || today;
    if (amt <= 0) { showMobileToast('Inserisci un importo maggiore di 0'); return; }
    ledger.entries.unshift({
      id: `exp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      kind: 'forfait',
      name: 'bilanciamento forfettario',
      dateType: 'TB',
      date: dt,
      endDate: null,
      direction: 'in',
      amount: amt,
      forfaitPersonIds: (ledger.people || []).map((p) => p.id),
      createdAt: new Date().toISOString()
    });
    MobileStore.saveExpenses('expenses');
    close();
    showMobileToast('Bilanciamento forfettario registrato');
  });
}

function openSettlementsSheet(balances) {
  const host = document.getElementById('mobile-modal-layer');
  if (!host) return;
  host.innerHTML = `
    <div class="m-sheet-backdrop" id="m-st-backdrop">
      <div class="m-sheet">
        <div class="m-sheet-header">
          <span class="m-sheet-title">Pareggio finale (Chiusura conti)</span>
          <button type="button" class="m-icon-btn ghost" id="m-st-close">${icon('close')}</button>
        </div>
        <div class="m-sheet-body">
          ${balances.settlements.length === 0 ? `
            <div style="font-size:0.85rem; color:var(--fg-secondary);">Tutti i saldi sono già in pari!</div>
          ` : balances.settlements.map((s) => `
            <div class="m-card" style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
              <span><strong>${escapeHtml(s.from)}</strong> → <strong>${escapeHtml(s.to)}</strong></span>
              <span style="font-family:var(--font-mono); font-weight:660;">${escapeHtml(formatEuro(s.amount))}</span>
            </div>
          `).join('')}
        </div>
        <div class="m-sheet-footer">
          <button type="button" class="m-btn m-btn-primary" id="m-st-ok">Chiudi</button>
        </div>
      </div>
    </div>
  `;
  const close = () => { host.innerHTML = ''; };
  host.querySelector('#m-st-backdrop')?.addEventListener('click', (e) => { if (e.target.id === 'm-st-backdrop') close(); });
  host.querySelector('#m-st-close')?.addEventListener('click', close);
  host.querySelector('#m-st-ok')?.addEventListener('click', close);
}

async function openAttachmentPreview(relativePath, title) {
  const host = document.getElementById('mobile-modal-layer');
  if (!host) return;
  host.innerHTML = `
    <div class="m-sheet-backdrop" id="m-att-backdrop">
      <div class="m-sheet">
        <div class="m-sheet-header">
          <span class="m-sheet-title">${escapeHtml(title)}</span>
          <button type="button" class="m-icon-btn ghost" id="m-att-close">${icon('close')}</button>
        </div>
        <div class="m-sheet-body" id="m-att-body">
          <div class="m-empty">Caricamento allegato da Drive…</div>
        </div>
      </div>
    </div>
  `;
  const close = () => { host.innerHTML = ''; };
  host.querySelector('#m-att-backdrop')?.addEventListener('click', (e) => { if (e.target.id === 'm-att-backdrop') close(); });
  host.querySelector('#m-att-close')?.addEventListener('click', close);

  try {
    const file = await MobileStore.readAttachment(relativePath);
    const body = host.querySelector('#m-att-body');
    if (!body) return;
    if (file.mime.startsWith('image/')) {
      body.innerHTML = `
        <img src="${file.dataUrl}" alt="${escapeHtml(title)}" style="width:100%; border-radius:var(--radius-sm); border:1px solid var(--border-hairline);" />
        <a href="${file.dataUrl}" download="${escapeHtml(file.fileName)}" class="m-btn" style="text-decoration:none;">Scarica immagine</a>
      `;
    } else {
      body.innerHTML = `
        <div style="font-size:0.84rem; color:var(--fg-secondary);">File pronto (${escapeHtml(file.fileName)}).</div>
        <a href="${file.dataUrl}" download="${escapeHtml(file.fileName)}" class="m-btn m-btn-primary" style="text-decoration:none;">Apri / Scarica file</a>
      `;
    }
  } catch (err) {
    const body = host.querySelector('#m-att-body');
    if (body) body.innerHTML = `<div class="m-empty">${escapeHtml(err.message || 'Errore apertura allegato')}</div>`;
  }
}

function openExpenseEditorSheet(ledger, existing) {
  const host = document.getElementById('mobile-modal-layer');
  if (!host) return;
  const isEdit = Boolean(existing);
  const today = formatLocalISO(new Date());

  const draft = {
    kind: existing?.kind || 'single', // 'single' | 'folder' | 'forfait'
    name: existing?.name || '',
    dateType: existing?.dateType || 'TB',
    date: existing?.date || today,
    endDate: existing?.endDate || today,
    direction: existing?.direction || (existing?.kind === 'forfait' ? 'in' : 'out'),
    paidBy: existing?.paidBy || ledger.people?.[0]?.id || 'common',
    amount: existing ? String(getEntryMagnitude(existing)) : '',
    items: existing?.kind === 'folder' && Array.isArray(existing.items)
      ? existing.items.map((it) => ({ name: it.name || '', price: String(it.price ?? '') }))
      : [{ name: '', price: '' }],
    notes: existing?.notes || '',
    receipt: existing?.receipt || null,
    attachments: Array.isArray(existing?.attachments) ? [...existing.attachments] : [],
    pendingReceiptFile: null,
    pendingExtraFiles: []
  };

  const close = () => { host.innerHTML = ''; };

  const render = () => {
    const folderSum = roundEuro(draft.items.reduce((s, it) => s + Math.abs(Number(it.price) || 0), 0));

    host.innerHTML = `
      <div class="m-sheet-backdrop" id="m-ee-backdrop">
        <div class="m-sheet">
          <div class="m-sheet-header">
            <span class="m-sheet-title">${isEdit ? 'Modifica voce' : 'Nuova spesa'}</span>
            <button type="button" class="m-icon-btn ghost" id="m-ee-close">${icon('close')}</button>
          </div>
          <div class="m-sheet-body">
            ${draft.kind !== 'forfait' ? `
              <div class="m-segmented">
                <button type="button" class="m-seg-btn ${draft.kind === 'single' ? 'active' : ''}" data-ekind="single">Spesa singola</button>
                <button type="button" class="m-seg-btn ${draft.kind === 'folder' ? 'active' : ''}" data-ekind="folder">Cartella spesa</button>
              </div>
            ` : ''}

            <div class="m-field">
              <label class="m-field-label" for="m-ee-name">Nome *</label>
              <input type="text" class="m-input" id="m-ee-name" placeholder="es. Bolletta luce, Spesa Esselunga..." value="${escapeHtml(draft.name)}" />
            </div>

            <div class="m-segmented">
              <button type="button" class="m-seg-btn ${draft.dateType === 'TB' ? 'active' : ''}" data-edtype="TB">Data singola (TB)</button>
              <button type="button" class="m-seg-btn ${draft.dateType === 'RB' ? 'active' : ''}" data-edtype="RB">Intervallo (RB)</button>
            </div>

            <div class="m-grid-2">
              <div class="m-field">
                <label class="m-field-label" for="m-ee-date">${draft.dateType === 'RB' ? 'Data inizio' : 'Data'}</label>
                <input type="date" class="m-input" id="m-ee-date" value="${escapeHtml(draft.date)}" />
              </div>
              ${draft.dateType === 'RB' ? `
                <div class="m-field">
                  <label class="m-field-label" for="m-ee-enddate">Data fine</label>
                  <input type="date" class="m-input" id="m-ee-enddate" value="${escapeHtml(draft.endDate)}" />
                </div>
              ` : '<div></div>'}
            </div>

            ${draft.kind !== 'forfait' ? `
              <div class="m-grid-2">
                <div class="m-field">
                  <label class="m-field-label" for="m-ee-who">Colonna</label>
                  <select class="m-select" id="m-ee-who">
                    ${(ledger.people || []).map((p) => `
                      <option value="${escapeHtml(p.id)}" ${draft.paidBy === p.id ? 'selected' : ''}>${escapeHtml(p.name)}</option>
                    `).join('')}
                    <option value="common" ${draft.paidBy === 'common' ? 'selected' : ''}>In comune</option>
                  </select>
                </div>
                <div class="m-field">
                  <label class="m-field-label">Movimento</label>
                  <div class="m-segmented">
                    <button type="button" class="m-seg-btn ${draft.direction === 'out' ? 'active' : ''}" data-edir="out">Uscita (−)</button>
                    <button type="button" class="m-seg-btn ${draft.direction === 'in' ? 'active' : ''}" data-edir="in">Entrata (+)</button>
                  </div>
                </div>
              </div>
            ` : ''}

            ${draft.kind === 'folder' ? `
              <div class="m-field">
                <span class="m-field-label">Prodotti nella cartella · Totale: ${escapeHtml(formatEuro(folderSum))}</span>
                <div style="display:flex; flex-direction:column; gap:6px;">
                  ${draft.items.map((it, idx) => `
                    <div style="display:grid; grid-template-columns: 1fr 94px 34px; gap:6px; align-items:center;">
                      <input type="text" class="m-input" data-it-name="${idx}" placeholder="Prodotto" value="${escapeHtml(it.name)}" />
                      <input type="number" step="0.01" min="0" class="m-input" data-it-price="${idx}" placeholder="0.00" value="${escapeHtml(it.price)}" />
                      <button type="button" class="m-icon-btn ghost" data-it-del="${idx}">${icon('close', 'icon-sm')}</button>
                    </div>
                  `).join('')}
                </div>
                <button type="button" class="m-btn m-btn-sm" id="m-ee-add-item" style="align-self:flex-start;">
                  ${icon('plus', 'icon-sm')} Aggiungi prodotto
                </button>
              </div>
            ` : `
              <div class="m-field">
                <label class="m-field-label" for="m-ee-amount">Importo (€)</label>
                <input type="number" step="0.01" min="0" class="m-input" id="m-ee-amount" placeholder="0.00" value="${escapeHtml(draft.amount)}" />
              </div>
            `}

            ${draft.kind !== 'forfait' ? `
              <div class="m-field">
                <label class="m-field-label" for="m-ee-receipt-file">Ricevuta (foto o PDF → rinominata ..._R)</label>
                <input type="file" id="m-ee-receipt-file" accept="image/*,application/pdf" class="m-input" style="padding-top:7px;" />
                ${draft.receipt ? `<span style="font-size:0.74rem; color:var(--fg-secondary);">Attuale: ${escapeHtml(draft.receipt.fileName)}</span>` : ''}
                ${draft.pendingReceiptFile ? `<span style="font-size:0.74rem; color:var(--fg-primary);">Nuova: ${escapeHtml(draft.pendingReceiptFile.name)}</span>` : ''}
              </div>

              <div class="m-field">
                <label class="m-field-label" for="m-ee-extra-files">Altri allegati (→ rinominati ..._1, _2...)</label>
                <input type="file" id="m-ee-extra-files" multiple accept="image/*,application/pdf" class="m-input" style="padding-top:7px;" />
                ${draft.attachments.length > 0 ? `<span style="font-size:0.74rem; color:var(--fg-secondary);">${draft.attachments.length} file già presenti</span>` : ''}
                ${draft.pendingExtraFiles.length > 0 ? `<span style="font-size:0.74rem; color:var(--fg-primary);">+${draft.pendingExtraFiles.length} file da caricare</span>` : ''}
              </div>
            ` : ''}

            <div class="m-field">
              <label class="m-field-label" for="m-ee-notes">Note</label>
              <textarea class="m-textarea" id="m-ee-notes" placeholder="Note opzionali...">${escapeHtml(draft.notes)}</textarea>
            </div>
          </div>
          <div class="m-sheet-footer">
            ${isEdit ? `<button type="button" class="m-btn m-btn-danger" id="m-ee-del" style="margin-right:auto;">${icon('trash', 'icon-sm')}</button>` : ''}
            <button type="button" class="m-btn m-btn-ghost" id="m-ee-cancel">Annulla</button>
            <button type="button" class="m-btn m-btn-primary" id="m-ee-save">${isEdit ? 'Salva' : 'Aggiungi'}</button>
          </div>
        </div>
      </div>
    `;

    const sync = () => {
      const n = host.querySelector('#m-ee-name'); if (n) draft.name = n.value;
      const d = host.querySelector('#m-ee-date'); if (d) draft.date = d.value || today;
      const ed = host.querySelector('#m-ee-enddate'); if (ed) draft.endDate = ed.value || draft.date;
      const w = host.querySelector('#m-ee-who'); if (w) draft.paidBy = w.value;
      const a = host.querySelector('#m-ee-amount'); if (a) draft.amount = a.value;
      const nt = host.querySelector('#m-ee-notes'); if (nt) draft.notes = nt.value;
      host.querySelectorAll('[data-it-name]').forEach((el) => {
        draft.items[Number(el.dataset.itName)].name = el.value;
      });
      host.querySelectorAll('[data-it-price]').forEach((el) => {
        draft.items[Number(el.dataset.itPrice)].price = el.value;
      });
    };

    host.querySelector('#m-ee-backdrop')?.addEventListener('click', (e) => { if (e.target.id === 'm-ee-backdrop') close(); });
    host.querySelector('#m-ee-close')?.addEventListener('click', close);
    host.querySelector('#m-ee-cancel')?.addEventListener('click', close);

    host.querySelectorAll('[data-ekind]').forEach((b) => {
      b.addEventListener('click', () => { sync(); draft.kind = b.dataset.ekind; render(); });
    });
    host.querySelectorAll('[data-edtype]').forEach((b) => {
      b.addEventListener('click', () => { sync(); draft.dateType = b.dataset.edtype; render(); });
    });
    host.querySelectorAll('[data-edir]').forEach((b) => {
      b.addEventListener('click', () => { sync(); draft.direction = b.dataset.edir; render(); });
    });

    host.querySelector('#m-ee-add-item')?.addEventListener('click', () => {
      sync();
      draft.items.push({ name: '', price: '' });
      render();
    });
    host.querySelectorAll('[data-it-del]').forEach((b) => {
      b.addEventListener('click', () => {
        sync();
        draft.items.splice(Number(b.dataset.itDel), 1);
        if (draft.items.length === 0) draft.items.push({ name: '', price: '' });
        render();
      });
    });

    host.querySelector('#m-ee-receipt-file')?.addEventListener('change', (e) => {
      sync();
      draft.pendingReceiptFile = e.target.files?.[0] || null;
      render();
    });
    host.querySelector('#m-ee-extra-files')?.addEventListener('change', (e) => {
      sync();
      draft.pendingExtraFiles = Array.from(e.target.files || []);
      render();
    });

    host.querySelector('#m-ee-del')?.addEventListener('click', () => {
      if (!window.confirm(`Eliminare "${existing.name}"?`)) return;
      ledger.entries = ledger.entries.filter((x) => x.id !== existing.id);
      MobileStore.saveExpenses('expenses');
      close();
      showMobileToast('Voce eliminata');
    });

    host.querySelector('#m-ee-save')?.addEventListener('click', async () => {
      sync();
      if (!draft.name.trim()) { showMobileToast('Inserisci il nome della spesa'); return; }

      const subFolder = slugifyForFolder(ledger.name);
      let receiptObj = draft.receipt;
      const attachmentsArr = [...draft.attachments];

      try {
        if (draft.pendingReceiptFile) {
          showMobileToast('Caricamento ricevuta…');
          const b64 = await fileToBase64(draft.pendingReceiptFile);
          const renamed = buildAttachmentFileName(draft.date, draft.name, 'R', draft.pendingReceiptFile.name);
          const saved = await MobileStore.saveAttachment(subFolder, renamed, b64, draft.pendingReceiptFile.type);
          receiptObj = {
            fileName: saved.fileName,
            relativePath: saved.relativePath,
            mime: draft.pendingReceiptFile.type || 'application/octet-stream'
          };
        }

        if (draft.pendingExtraFiles.length > 0) {
          showMobileToast('Caricamento allegati…');
          let seq = attachmentsArr.length + 1;
          for (const f of draft.pendingExtraFiles) {
            const b64 = await fileToBase64(f);
            const renamed = buildAttachmentFileName(draft.date, draft.name, String(seq), f.name);
            const saved = await MobileStore.saveAttachment(subFolder, renamed, b64, f.type);
            attachmentsArr.push({
              fileName: saved.fileName,
              relativePath: saved.relativePath,
              mime: f.type || 'application/octet-stream'
            });
            seq++;
          }
        }
      } catch (err) {
        showMobileToast(err.message || 'Errore upload allegati');
        return;
      }

      const cleanItems = draft.kind === 'folder'
        ? draft.items
            .filter((it) => it.name.trim() || Number(it.price) > 0)
            .map((it) => ({ name: it.name.trim() || 'Prodotto', price: roundEuro(Math.abs(Number(it.price) || 0)) }))
        : [];

      const entryObj = {
        ...(existing || {}),
        id: existing?.id || `exp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        kind: draft.kind,
        name: draft.name.trim(),
        dateType: draft.dateType,
        date: draft.date,
        endDate: draft.dateType === 'RB' ? (draft.endDate >= draft.date ? draft.endDate : draft.date) : null,
        direction: draft.kind === 'forfait' ? 'in' : draft.direction,
        paidBy: draft.kind === 'forfait' ? null : draft.paidBy,
        amount: draft.kind === 'folder'
          ? roundEuro(cleanItems.reduce((s, it) => s + it.price, 0))
          : roundEuro(Math.abs(Number(draft.amount) || 0)),
        items: cleanItems,
        notes: draft.notes.trim(),
        receipt: receiptObj,
        attachments: attachmentsArr,
        createdAt: existing?.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      if (isEdit) {
        const idx = ledger.entries.findIndex((x) => x.id === existing.id);
        if (idx >= 0) ledger.entries[idx] = entryObj;
      } else {
        ledger.entries.unshift(entryObj);
      }

      MobileStore.saveExpenses('expenses');
      close();
      showMobileToast(isEdit ? 'Spesa aggiornata' : 'Spesa aggiunta');
    });
  };

  render();
}
