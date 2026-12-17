'use client';

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import {
  formErrorsIdle, formErrorsReducer, liveError, phoneInput, showsSummary, summaryMessage, validateAll,
} from './validation.mjs';

// S12: every backoffice form is a ValidatedForm. The browser's own validation is off (noValidate), so no "Please fill out
// this field" bubble appears; on submit each control is checked with the rules in its attributes (required or
// aria-required, type, min, max, step, maxLength) and its Spanish message shows under it (see Field in field.jsx).
// round-density S4b: an email is also checked while typing and on blur, a phone on blur (validation.mjs liveError);
// S10: the notice closes with "Cerrar aviso", which also removes the field messages of the form. round-polish S3: in a
// form with a top bar (FormTopBar) the notice sits right under the bar, in the form body, aligned with the fields;
// elsewhere (the login, an inline form) it stays at the top of the form.

const FormErrors = createContext({ errors: {}, clear: () => {}, set: () => {}, notice: null, host: () => () => {} });

/** The message shown under the control `id`, if any. */
export const useFieldError = id => useContext(FormErrors).errors[id];
/** `clear(id)` removes the message of a control whose value changed outside a DOM change event (a combobox pick). */
export const useClearError = () => useContext(FormErrors).clear;
export const errorIdFor = id => `${id}-error`;

/**
 * Shows `message`, a check the screen computes itself (a provider CUIT already in use, S4c), under the control `id`
 * whenever it changes, and removes it when it becomes empty. The control also carries it as data-error, so a submit
 * stops on it and the live check leaves it alone.
 */
export function useReportedError(id, message) {
  const { set } = useContext(FormErrors);
  const previous = useRef(null);
  useEffect(() => {
    const next = message || null;
    if (next === previous.current) return;
    previous.current = next;
    set(id, next);
  }, [id, message, set]);
}

function kindOf(element) {
  if (element.type === 'checkbox') return 'checkbox';
  if (element.tagName === 'SELECT' || element.getAttribute('role') === 'combobox') return 'choice';
  if (['number', 'email', 'date', 'tel'].includes(element.type)) return element.type;
  return 'text';
}

function messagesOf(element) {
  try { return element.dataset.messages ? JSON.parse(element.dataset.messages) : undefined; } catch { return undefined; }
}

const attribute = (element, name) => element.getAttribute(name) ?? undefined;

// Field and Combobox write data-label, data-noun and data-messages; a combobox keeps its chosen value in data-value.
function entryOf(element) {
  const kind = kindOf(element);
  const value = element.getAttribute('role') === 'combobox' ? element.dataset.value ?? '' : element.value;
  return {
    id: element.id,
    rules: {
      label: element.dataset.label ?? element.labels?.[0]?.textContent ?? '', noun: element.dataset.noun, kind, messages: messagesOf(element),
      required: element.required || element.getAttribute('aria-required') === 'true',
      min: attribute(element, 'min'), max: attribute(element, 'max'), step: attribute(element, 'step'),
      maxLength: element.maxLength > 0 ? element.maxLength : undefined, custom: element.dataset.error || undefined,
    },
    // A phone is read as the control keeps it: what was just typed may still hold a character it drops.
    input: { value: kind === 'tel' ? phoneInput(value) : value, checked: element.checked, badInput: Boolean(element.validity?.badInput) },
  };
}

const checked = element => element.id && !element.disabled && ['INPUT', 'SELECT', 'TEXTAREA'].includes(element.tagName)
  && !['hidden', 'submit', 'button', 'reset'].includes(element.type) && !element.closest('[inert]');

/**
 * A form with the backoffice's own validation. `onSubmit(event)` runs only when every control passes; otherwise each
 * invalid control gets its message, a short notice shows at the top and the first invalid control takes the focus.
 * Between submits a control's message follows liveError: a change clears it (an email or a shown phone message is
 * checked again) and an email or phone is checked on blur.
 */
export function ValidatedForm({ onSubmit, className, children }) {
  const [state, dispatch] = useReducer(formErrorsReducer, formErrorsIdle);
  const clear = useCallback(id => dispatch({ type: 'clear', id }), []);
  const set = useCallback((id, message) => dispatch({ type: 'set', id, message }), []);
  function submit(event) {
    event.preventDefault();
    const result = validateAll([...event.currentTarget.elements].filter(checked).map(entryOf));
    dispatch({ type: 'submit', errors: result.errors });
    if (result.first) { document.getElementById(result.first)?.focus(); return; }
    onSubmit(event);
  }
  function live(event, trigger) {
    const element = event.target;
    if (!checked(element) || element.dataset.error) return;
    const { rules, input } = entryOf(element);
    dispatch({ type: 'live', id: element.id, rules, input, trigger });
  }
  // Closing keeps the values; the focus goes to the first control that had a message, so it is not lost with the button.
  const close = useCallback(() => {
    const first = Object.keys(state.errors)[0];
    dispatch({ type: 'close' });
    if (first) document.getElementById(first)?.focus();
  }, [state.errors]);
  // A top bar in the form hosts the notice under itself (FormNotice); `hosted` counts the hosts mounted.
  const [hosted, setHosted] = useState(0);
  const host = useCallback(() => { setHosted(count => count + 1); return () => setHosted(count => count - 1); }, []);
  const message = showsSummary(state) ? summaryMessage(Object.keys(state.errors).length) : null;
  const notice = useMemo(() => message && { message, close }, [message, close]);
  const value = useMemo(() => ({ errors: state.errors, clear, set, notice, host }), [state.errors, clear, set, notice, host]);
  return <FormErrors.Provider value={value}>
    <form noValidate className={className} onSubmit={submit} onChange={event => live(event, 'input')} onBlur={event => live(event, 'blur')}>
      {!hosted && <NoticeBox notice={notice} />}
      {children}
    </form>
  </FormErrors.Provider>;
}

function NoticeBox({ notice }) {
  if (!notice) return null;
  return <div className="bo-error bo-form-summary">
    <span role="alert">{notice.message}</span>
    <button type="button" className="bo-notice-close" aria-label="Cerrar aviso" title="Cerrar aviso" onClick={notice.close}>
      <Icon name="close" size={18} /></button></div>;
}

/** The notice of a failed submit, placed by the form's top bar right under itself (round-polish S3). */
export function FormNotice() {
  const { notice, host } = useContext(FormErrors);
  useLayoutEffect(() => host(), [host]);
  return <NoticeBox notice={notice} />;
}
