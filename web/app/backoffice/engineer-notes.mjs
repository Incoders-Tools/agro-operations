// Engineer notes (odd/tasks/round-density-notes-dashboard.md, S20): the answers to one question, read and appended
// through the API (append-only, any signed-in user), and the note's own state: whether a reply can be sent, the date of
// an answer and the collapsed choice, remembered in this browser per question.

import { api, errorMessage, send } from './api.mjs';

/** The longest answer the API accepts, after trimming. */
export const noteBodyLimit = 2000;

/** The answers to the question `key`, oldest first. */
export const listNotes = key => api(`engineer-notes?question=${encodeURIComponent(key)}`);

/** Appends an answer to the question `key`; resolves to the stored answer. */
export const postNote = (key, body, csrfToken) => send('engineer-notes', 'POST', { questionKey: key, body: String(body ?? '').trim() }, csrfToken);

/** The message of a failed load or reply: the mapped API message ("Invalid note" reads as the answer limit). */
export const noteErrorMessage = cause => cause?.message || errorMessage(400, null);

/** Whether "Responder" can send `text`: not blank, within the limit and no reply in flight. */
export function canReply(text, sending) {
  const body = String(text ?? '').trim();
  return !sending && body.length > 0 && body.length <= noteBodyLimit;
}

/** `notes` with `note` last, unless an answer with its id is already there. */
export const appendNote = (notes, note) => notes.some(item => item.id === note.id) ? notes : [...notes, note];

const two = number => String(number).padStart(2, '0');

/** An answer's date as dd/mm/yyyy in local time; empty when it is not a date. */
export function noteDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return `${two(date.getDate())}/${two(date.getMonth() + 1)}/${date.getFullYear()}`;
}

/** The collapse button: "Ocultar nota" while open; collapsed, "Ver nota (N respuestas)" once the answers are known. */
export function noteToggleLabel(collapsed, count) {
  if (!collapsed) return 'Ocultar nota';
  if (typeof count !== 'number') return 'Ver nota';
  return `Ver nota (${count} ${count === 1 ? 'respuesta' : 'respuestas'})`;
}

/** The localStorage key of one question's collapsed choice. */
export const noteStorageKey = key => `terra-ia.backoffice.note:${key}`;

/** Whether the note of `key` was left collapsed in this browser; open when nothing is stored or storage fails. */
export function readNoteCollapsed(storage, key) {
  try { return storage?.getItem(noteStorageKey(key)) === 'collapsed'; } catch { return false; }
}

/** Remembers the collapsed choice of `key`; an open note removes the entry. Storage failures are ignored. */
export function writeNoteCollapsed(storage, key, collapsed) {
  try {
    if (collapsed) storage?.setItem(noteStorageKey(key), 'collapsed');
    else storage?.removeItem(noteStorageKey(key));
  } catch { /* the choice lasts for this view only */ }
}
