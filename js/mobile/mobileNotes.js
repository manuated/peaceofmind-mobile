import { MobileStore, showMobileToast } from './mobileStore.js';
import { icon } from '../core/icons.js';
import { escapeHtml } from '../core/dom.js';
import {
  createNote,
  sortAndFilterNotes,
  getNoteDisplayTitle,
  getNoteSnippet,
  formatNoteDate
} from '../modules/notes/notesModel.js';

function ensureNotesContainer() {
  if (!MobileStore.notes || !Array.isArray(MobileStore.notes.notes)) {
    MobileStore.notes = { version: 1, activeNoteId: null, notes: [], deletedIds: {} };
  }
  if (!MobileStore.notes.deletedIds) MobileStore.notes.deletedIds = {};
  return MobileStore.notes;
}

export function isMobileNoteEditorOpen() {
  return MobileStore.activeTab === 'notes' && Boolean(MobileStore.notesUI.openNoteId);
}

export function renderMobileNotes(container) {
  const st = ensureNotesContainer();
  const ui = MobileStore.notesUI;

  if (ui.openNoteId) {
    const note = st.notes.find((n) => n.id === ui.openNoteId);
    if (note) {
      renderMobileNoteEditor(container, note);
      return;
    }
    ui.openNoteId = null;
  }

  const visible = sortAndFilterNotes(st.notes, ui.search);

  container.innerHTML = `
    <div class="m-search-row">
      <div class="m-search-box">
        <span class="m-search-ic">${icon('search', 'icon-sm')}</span>
        <input type="text" class="m-input" id="m-notes-search" placeholder="Cerca nelle note..." value="${escapeHtml(ui.search)}" />
        ${ui.search ? `<button type="button" class="m-search-clear" id="m-notes-search-clear">${icon('close', 'icon-sm')}</button>` : ''}
      </div>
    </div>

    ${visible.length === 0 ? `
      <div class="m-empty">
        <div>${icon('note', 'icon-lg')}</div>
        <div>${st.notes.length === 0
          ? 'Nessuna nota veloce ancora.<br/>Tocca <strong>+</strong> per scrivere la prima.'
          : 'Nessuna nota corrisponde alla ricerca.'}</div>
      </div>
    ` : `
      <div class="m-notes-grid">
        ${visible.map((note) => `
          <button type="button" class="m-note-card" data-open-note="${escapeHtml(note.id)}">
            <div class="m-note-card-head">
              <span class="m-note-card-title">${escapeHtml(getNoteDisplayTitle(note))}</span>
              ${note.pinned ? `<span style="color:var(--fg-secondary);">${icon('pinNote', 'icon-sm')}</span>` : ''}
            </div>
            <div class="m-note-card-snippet">${escapeHtml(getNoteSnippet(note, 130))}</div>
            <div class="m-note-card-date">${escapeHtml(formatNoteDate(note.updatedAt))}</div>
          </button>
        `).join('')}
      </div>
    `}

    <button type="button" class="m-fab" id="m-fab-new-note" aria-label="Nuova nota">
      ${icon('plus', 'icon-lg')}
    </button>
  `;

  const searchInp = container.querySelector('#m-notes-search');
  searchInp?.addEventListener('input', (e) => {
    ui.search = e.target.value;
    const caret = e.target.selectionStart;
    renderMobileNotes(container);
    const nextInp = container.querySelector('#m-notes-search');
    if (nextInp) {
      nextInp.focus();
      try { nextInp.setSelectionRange(caret, caret); } catch {}
    }
  });

  container.querySelector('#m-notes-search-clear')?.addEventListener('click', () => {
    ui.search = '';
    MobileStore.notify('notes-ui');
  });

  container.querySelectorAll('[data-open-note]').forEach((card) => {
    card.addEventListener('click', () => {
      ui.openNoteId = card.dataset.openNote;
      MobileStore.notify('notes-ui');
    });
  });

  container.querySelector('#m-fab-new-note')?.addEventListener('click', () => {
    const note = createNote('', '');
    st.notes.unshift(note);
    st.activeNoteId = note.id;
    ui.openNoteId = note.id;
    ui.search = '';
    MobileStore.saveNotes('notes');
    setTimeout(() => {
      document.getElementById('m-note-title-inp')?.focus();
    }, 60);
  });
}

function renderMobileNoteEditor(container, note) {
  const st = ensureNotesContainer();
  const ui = MobileStore.notesUI;

  container.innerHTML = `
    <div class="m-note-editor">
      <div class="m-note-editor-bar">
        <button type="button" class="m-btn m-btn-sm m-btn-ghost" id="m-note-back">
          ${icon('arrowLeft', 'icon-sm')}
          <span>Note</span>
        </button>
        <div class="m-note-editor-actions">
          <button type="button" class="m-icon-btn ${note.pinned ? '' : 'ghost'}" id="m-note-pin" title="${note.pinned ? 'Rimuovi fissaggio' : 'Fissa in alto'}">
            ${icon('pinNote', 'icon-sm')}
          </button>
          <button type="button" class="m-icon-btn ghost" id="m-note-copy" title="Copia testo">
            ${icon('copy', 'icon-sm')}
          </button>
          <button type="button" class="m-icon-btn ghost" id="m-note-del" title="Elimina nota">
            ${icon('trash', 'icon-sm')}
          </button>
        </div>
      </div>

      <div class="m-note-editor-body">
        <input
          type="text"
          id="m-note-title-inp"
          class="m-note-title-input"
          placeholder="Titolo..."
          value="${escapeHtml(note.title)}"
          autocomplete="off"
        />
        <textarea
          id="m-note-body-inp"
          class="m-note-body-textarea"
          placeholder="Scrivi la tua nota..."
        >${escapeHtml(note.body)}</textarea>
      </div>
    </div>
  `;

  const titleInp = container.querySelector('#m-note-title-inp');
  const bodyInp = container.querySelector('#m-note-body-inp');

  const onType = () => {
    note.title = titleInp ? titleInp.value : note.title;
    note.body = bodyInp ? bodyInp.value : note.body;
    note.updatedAt = new Date().toISOString();
    MobileStore.saveNotes('notes-typing');
  };

  titleInp?.addEventListener('input', onType);
  titleInp?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      bodyInp?.focus();
    }
  });
  bodyInp?.addEventListener('input', onType);

  container.querySelector('#m-note-back')?.addEventListener('click', () => {
    // Se la nota e completamente vuota, rimuovila automaticamente (come Samsung Notes)
    if (!note.title.trim() && !note.body.trim()) {
      st.notes = st.notes.filter((n) => n.id !== note.id);
      st.deletedIds[note.id] = new Date().toISOString();
      MobileStore.saveNotes('notes');
    }
    ui.openNoteId = null;
    MobileStore.notify('notes-ui');
  });

  container.querySelector('#m-note-pin')?.addEventListener('click', () => {
    note.pinned = !note.pinned;
    note.updatedAt = new Date().toISOString();
    MobileStore.saveNotes('notes');
    showMobileToast(note.pinned ? 'Nota fissata in alto' : 'Nota sbloccata');
  });

  container.querySelector('#m-note-copy')?.addEventListener('click', async () => {
    const txt = [note.title, note.body].filter(Boolean).join('\n\n');
    try {
      await navigator.clipboard.writeText(txt);
      showMobileToast('Nota copiata');
    } catch {
      showMobileToast('Impossibile copiare automaticamente');
    }
  });

  container.querySelector('#m-note-del')?.addEventListener('click', () => {
    if (!window.confirm(`Eliminare "${getNoteDisplayTitle(note)}"?`)) return;
    st.notes = st.notes.filter((n) => n.id !== note.id);
    st.deletedIds[note.id] = new Date().toISOString();
    ui.openNoteId = null;
    MobileStore.saveNotes('notes');
    showMobileToast('Nota eliminata');
  });
}
