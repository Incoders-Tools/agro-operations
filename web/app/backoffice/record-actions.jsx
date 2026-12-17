'use client';

import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { send } from './api.mjs';
import {
  confirmation, createSessionToggle, inactiveBadge, isInactive, lifecycleNotice, lifecycleRequest, recordActions, showInactiveLabel,
} from './lifecycle.mjs';
import { themeRootId } from './theme.mjs';

// Deactivate, reactivate and delete from an edit form (odd/tasks/round-polish-delete-notebook.md, S8): a "Más acciones"
// row at the bottom of the form, away from the save button, and a confirmation dialog for each action.

const focusable = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * A modal confirmation (role alertdialog) over the page: the focus starts on "Cancelar" and stays inside the dialog
 * (Tab and Shift+Tab cycle), Escape cancels, and the focus goes back to `returnTo` when it closes.
 */
export function ConfirmDialog({ id, title, text, confirm, cancel = 'Cancelar', danger, busy, onConfirm, onCancel, returnTo }) {
  const box = useRef(null);
  const keep = useRef(null);
  useEffect(() => {
    keep.current?.focus();
    const back = returnTo?.current;
    return () => { if (back?.isConnected) back.focus(); };
  }, [returnTo]);
  function onKeyDown(event) {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); if (!busy) onCancel(); return; }
    if (event.key !== 'Tab') return;
    const controls = [...box.current.querySelectorAll(focusable)];
    if (!controls.length) return;
    const at = controls.indexOf(document.activeElement);
    const next = event.shiftKey ? (at <= 0 ? controls.length - 1 : at - 1) : (at === controls.length - 1 ? 0 : at + 1);
    event.preventDefault();
    controls[next].focus();
  }
  const dialog = <div className="bo-modal-layer">
    <div className="bo-modal-backdrop" aria-hidden="true" />
    <div ref={box} id={id} className="bo-modal" role="alertdialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={`${id}-text`}
      onKeyDown={onKeyDown}>
      <p id={`${id}-title`} className="bo-modal-title">{title}</p>
      <p id={`${id}-text`}>{text}</p>
      <div className="bo-modal-actions">
        <button type="button" id={`${id}-confirm`} className={danger ? 'bo-danger' : 'bo-modal-primary'} disabled={busy} onClick={onConfirm}>
          {busy ? 'Procesando…' : confirm}</button>
        <button ref={keep} type="button" id={`${id}-cancel`} disabled={busy} onClick={onCancel}>{cancel}</button>
      </div>
    </div>
  </div>;
  // Inside the themed root (shell.jsx), so the dialog keeps the theme; outside the form panel, so no transform moves it.
  return typeof document === 'undefined' ? null : createPortal(dialog, document.getElementById(themeRootId) ?? document.body);
}

/**
 * The secondary actions of an edit form (lifecycle.mjs recordActions): "Dar de baja" or "Reactivar" and "Eliminar" of a
 * master or catalog record, "Eliminar" of a dependent one; nothing for a new record. Each asks first; after it succeeds
 * `onDone(action, result, notice)` gets the updated record (null after a delete) and the status message, so the screen
 * refreshes its list and resets the form. A failure shows its message here.
 */
export function RecordActions({ entity, record, name, csrfToken, onDone, disabled }) {
  const actions = recordActions(entity, record);
  const base = `bo-${entity}-lifecycle`;
  const [confirming, setConfirming] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const trigger = useRef(null);
  if (!actions.length) return null;
  const words = confirming && confirmation(confirming, name);

  async function run() {
    const action = confirming;
    const request = lifecycleRequest(entity, record, action);
    setBusy(true); setError('');
    try {
      const result = await send(request.path, request.method, request.body, csrfToken);
      setConfirming(null);
      onDone(action, result, lifecycleNotice(action, name));
    } catch (cause) { setError(cause.message); setConfirming(null); }
    finally { setBusy(false); }
  }
  return <div className="bo-more-actions" role="group" aria-labelledby={`${base}-title`}>
    <p id={`${base}-title`} className="bo-more-actions-title">Más acciones</p>
    {isInactive(record) && <p className="bo-more-actions-note">Dado de baja: no se ofrece al cargar datos nuevos.</p>}
    <div className="bo-more-actions-buttons">{actions.map(item => <button key={item.action} type="button" id={`${base}-${item.action}`}
      className={item.danger ? 'bo-danger-outline' : undefined} disabled={disabled || busy}
      onClick={event => { trigger.current = event.currentTarget; setError(''); setConfirming(item.action); }}>{item.label}</button>)}</div>
    {error && <p className="bo-error" role="alert">{error}</p>}
    {words && <ConfirmDialog id={`${base}-confirm`} {...words} busy={busy} returnTo={trigger} onConfirm={run} onCancel={() => setConfirming(null)} />}
  </div>;
}

/** The "De baja" pill of an inactive record in a list or a detail. */
export const InactivePill = ({ row }) => isInactive(row) ? <span className="bo-inactive-pill">{inactiveBadge}</span> : null;

const sessionToggle = createSessionToggle(typeof window === 'undefined' ? null : (() => { try { return window.sessionStorage; } catch { return null; } })());
const serverOff = () => false;

/** [shown, setShown]: whether the list `key` shows its inactive records, for this browser session only. */
export function useShowInactive(key) {
  const shown = useSyncExternalStore(sessionToggle.subscribe, () => sessionToggle.get(key), serverOff);
  return [shown, value => sessionToggle.set(key, value)];
}

/** The "Mostrar dados de baja" checkbox of a list header; `count` is how many inactive records it hides or shows. */
export function ShowInactiveToggle({ id, shown, onChange, count }) {
  const generated = useId();
  const box = id ?? `bo-show-inactive${generated.replace(/[^a-zA-Z0-9-]/g, '')}`;
  return <label className="bo-show-inactive" htmlFor={box}>
    <input id={box} type="checkbox" checked={shown} onChange={event => onChange(event.target.checked)} />
    {showInactiveLabel}{count > 0 && <span className="bo-muted"> ({count})</span>}</label>;
}
