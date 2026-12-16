'use client';

import { useEffect, useRef, useState } from 'react';
import {
  appendNote, canReply, listNotes, noteBodyLimit, noteDate, noteErrorMessage, noteToggleLabel, postNote, readNoteCollapsed, writeNoteCollapsed,
} from './engineer-notes.mjs';
import { questionText } from './engineer-questions.mjs';

const storage = () => { try { return globalThis.localStorage; } catch { return undefined; } };

/**
 * round-density S20: a yellow sticky note with an open question for the engineers (engineer-questions.mjs), its answers
 * (author initials, name and date) and a reply box. The answers load once the note scrolls into view, one request per
 * note; a reply is appended for everyone (append-only). The note can be collapsed, remembered per question in this
 * browser. It may sit inside a form: its controls have no id and its buttons never submit, so the form's validation and
 * its save ignore it.
 */
export function EngineerNote({ questionKey, csrfToken }) {
  const id = `bo-note-${questionKey}`;
  const root = useRef(null);
  const [collapsed, setCollapsed] = useState(() => readNoteCollapsed(storage(), questionKey));
  const [notes, setNotes] = useState(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    const load = () => listNotes(questionKey)
      .then(list => { if (!cancelled) setNotes(list); })
      .catch(cause => { if (!cancelled) setError(noteErrorMessage(cause)); });
    const element = root.current;
    if (!element || typeof IntersectionObserver !== 'function') { load(); return () => { cancelled = true; }; }
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      load();
    });
    observer.observe(element);
    return () => { cancelled = true; observer.disconnect(); };
  }, [questionKey]);

  function toggle() {
    const next = !collapsed;
    setCollapsed(next);
    writeNoteCollapsed(storage(), questionKey, next);
  }
  async function reply() {
    if (!canReply(draft, sending)) return;
    setSending(true); setError('');
    try {
      const saved = await postNote(questionKey, draft, csrfToken);
      setNotes(current => appendNote(current ?? [], saved));
      setDraft('');
    } catch (cause) { setError(noteErrorMessage(cause)); }
    finally { setSending(false); }
  }

  return <aside ref={root} id={id} className={collapsed ? 'bo-engineer-note bo-note-collapsed' : 'bo-engineer-note'} aria-labelledby={`${id}-title`}>
    <div className="bo-note-head">
      <p className="bo-note-title" id={`${id}-title`}>Pregunta para los ingenieros</p>
      <button type="button" className="bo-note-toggle" aria-expanded={!collapsed} aria-controls={`${id}-body`} onClick={toggle}>
        {noteToggleLabel(collapsed, notes?.length)}</button>
    </div>
    <div id={`${id}-body`} className="bo-note-body" hidden={collapsed}>
      <p className="bo-note-question">{questionText(questionKey)}</p>
      {notes === null && !error && <p className="bo-note-status" role="status">Cargando respuestas…</p>}
      {notes?.length === 0 && <p className="bo-note-status">Aún no hay respuestas.</p>}
      {notes?.length > 0 && <ol className="bo-note-answers" aria-label="Respuestas">{notes.map(note => <li key={note.id}>
        <span className="bo-note-avatar" aria-hidden="true">{note.authorInitials}</span>
        <div className="bo-note-answer">
          <p className="bo-note-meta"><strong>{note.authorName}</strong><time dateTime={note.createdAt}>{noteDate(note.createdAt)}</time></p>
          <p className="bo-note-text">{note.body}</p>
        </div></li>)}</ol>}
      <div className="bo-note-reply">
        <label><span>Tu respuesta</span>
          <textarea value={draft} rows={2} maxLength={noteBodyLimit} onChange={event => { setDraft(event.target.value); setError(''); }} /></label>
        <button type="button" className="bo-note-send" disabled={!canReply(draft, sending)} onClick={reply}>{sending ? 'Enviando…' : 'Responder'}</button>
      </div>
      {error && <p className="bo-note-error" role="alert">{error}</p>}
    </div>
  </aside>;
}
