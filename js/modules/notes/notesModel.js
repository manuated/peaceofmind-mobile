export function createNoteId() {
  return `not_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createNote(title = '', body = '') {
  const now = new Date().toISOString();
  return {
    id: createNoteId(),
    title: String(title || ''),
    body: String(body || ''),
    pinned: false,
    createdAt: now,
    updatedAt: now
  };
}

export function normalizeNotesState(raw) {
  const base = raw && typeof raw === 'object' ? raw : {};
  const list = Array.isArray(base.notes) ? base.notes : [];
  const cleanNotes = list
    .filter((n) => n && typeof n === 'object' && n.id)
    .map((n) => ({
      id: String(n.id),
      title: String(n.title || ''),
      body: String(n.body || ''),
      pinned: Boolean(n.pinned),
      createdAt: n.createdAt || n.updatedAt || new Date().toISOString(),
      updatedAt: n.updatedAt || n.createdAt || new Date().toISOString()
    }));

  const deletedIds = (base.deletedIds && typeof base.deletedIds === 'object')
    ? { ...base.deletedIds }
    : {};

  return {
    version: 1,
    activeNoteId: base.activeNoteId || (cleanNotes[0]?.id ?? null),
    notes: cleanNotes,
    deletedIds
  };
}

export function sortAndFilterNotes(notes, query = '') {
  const q = String(query || '').trim().toLowerCase();
  const filtered = (Array.isArray(notes) ? notes : []).filter((n) => {
    if (!q) return true;
    const hay = `${n.title || ''} ${n.body || ''}`.toLowerCase();
    return hay.includes(q);
  });

  return filtered.sort((a, b) => {
    const pinDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
    if (pinDiff !== 0) return pinDiff;
    const ta = Date.parse(a.updatedAt || a.createdAt || 0) || 0;
    const tb = Date.parse(b.updatedAt || b.createdAt || 0) || 0;
    return tb - ta;
  });
}

export function getNoteDisplayTitle(note) {
  const t = String(note?.title || '').trim();
  if (t) return t;
  const firstLine = String(note?.body || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find(Boolean);
  if (firstLine) return firstLine.slice(0, 48);
  return 'Nota senza titolo';
}

export function getNoteSnippet(note, maxLen = 110) {
  const raw = String(note?.body || '').replace(/\s+/g, ' ').trim();
  if (!raw) return 'Nessun contenuto…';
  return raw.length > maxLen ? `${raw.slice(0, maxLen).trim()}…` : raw;
}

export function formatNoteDate(iso) {
  const ms = Date.parse(iso || '');
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();

  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  if (sameDay) return `Oggi, ${hh}:${mm}`;

  const dd = String(d.getDate()).padStart(2, '0');
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  if (d.getFullYear() === now.getFullYear()) {
    return `${dd}/${mo} · ${hh}:${mm}`;
  }
  return `${dd}/${mo}/${d.getFullYear()}`;
}

/**
 * Unisce in modo intelligente due stati di notes.json (es. PC + Telefono)
 * conservando la versione piu recente di ciascuna nota e rispettando le eliminazioni.
 */
export function mergeNotesStates(localRaw, remoteRaw) {
  const local = normalizeNotesState(localRaw);
  const remote = normalizeNotesState(remoteRaw);

  const mergedDeleted = { ...remote.deletedIds };
  for (const [id, ts] of Object.entries(local.deletedIds || {})) {
    const prev = Date.parse(mergedDeleted[id] || 0) || 0;
    const curr = Date.parse(ts || 0) || 0;
    if (curr >= prev) mergedDeleted[id] = ts;
  }

  const byId = new Map();
  for (const note of remote.notes) {
    byId.set(note.id, note);
  }
  for (const note of local.notes) {
    const existing = byId.get(note.id);
    if (!existing) {
      byId.set(note.id, note);
    } else {
      const tLocal = Date.parse(note.updatedAt || note.createdAt || 0) || 0;
      const tRemote = Date.parse(existing.updatedAt || existing.createdAt || 0) || 0;
      byId.set(note.id, tLocal >= tRemote ? note : existing);
    }
  }

  const finalNotes = [];
  for (const note of byId.values()) {
    const delTs = Date.parse(mergedDeleted[note.id] || 0) || 0;
    const noteTs = Date.parse(note.updatedAt || note.createdAt || 0) || 0;
    if (delTs > noteTs) continue;
    finalNotes.push(note);
  }

  finalNotes.sort((a, b) => {
    const pinDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
    if (pinDiff !== 0) return pinDiff;
    return (Date.parse(b.updatedAt || 0) || 0) - (Date.parse(a.updatedAt || 0) || 0);
  });

  const activeExists = finalNotes.some((n) => n.id === local.activeNoteId);
  return {
    version: 1,
    activeNoteId: activeExists ? local.activeNoteId : (finalNotes[0]?.id ?? null),
    notes: finalNotes,
    deletedIds: mergedDeleted
  };
}
