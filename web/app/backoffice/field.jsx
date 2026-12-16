'use client';

import { cloneElement, isValidElement, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { passwordVisibility } from './accounts.mjs';
import { Combobox } from './combobox.jsx';
import { errorIdFor, useFieldError, useReportedError } from './form-validation.jsx';
import { ProducerChips } from './producer-chips.jsx';
import { fieldWidth, widthClass } from './schema.mjs';
import { phoneInput } from './validation.mjs';

const ids = (...lists) => [...new Set(lists.flatMap(list => String(list ?? '').split(' ')).filter(Boolean))].join(' ') || undefined;

/**
 * Every backoffice control sits inside one .bo-field wrapper so its label, control, hint and validation message are
 * separate grid rows: the grid gap keeps the 3px + 3px focus ring clear of the label (S1). A function child receives the
 * ids that describe the control (hint and message). A native control also gets aria-invalid and the data-label,
 * data-noun and data-messages the form validation words its message with (S12): `noun` is the label as a noun phrase
 * ("la fecha de la orden") and `messages` replaces the text of one rule ({ required: '…' }). `width` ('narrow', 'wide' or
 * 'full') is its cell in the CRUD form grid (schema.mjs fieldWidth). `problem` is a message the screen computes itself (a
 * provider CUIT already in use, round-density S4c): it shows while it lasts and stops the submit (data-error).
 */
export function Field({ id, label, optional, hint, check, noun, messages, width, problem, children }) {
  useReportedError(id, problem);
  const error = useFieldError(id);
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? errorIdFor(id) : undefined;
  const describedBy = ids(hintId, errorId);
  const raw = typeof children === 'function' ? children(describedBy) : children;
  const control = isValidElement(raw) && typeof raw.type === 'string' ? cloneElement(raw, {
    'aria-describedby': ids(raw.props['aria-describedby'], describedBy), 'aria-invalid': error ? true : undefined,
    'data-label': typeof label === 'string' ? label : undefined, 'data-noun': noun, 'data-messages': messages && JSON.stringify(messages),
    'data-error': problem || undefined,
  }) : raw;
  const className = [check ? 'bo-field bo-check' : 'bo-field', width && widthClass(width)].filter(Boolean).join(' ');
  return <div className={className}>
    {check && control}
    <label htmlFor={id}>{label}{optional && <span className="bo-optional">(opcional)</span>}</label>
    {!check && control}
    {hint && <small id={hintId} className="bo-hint">{hint}</small>}
    {error && <small id={errorId} className="bo-field-error">{error}</small>}
  </div>;
}

/** A labelled entity combobox (S2) in the shared Field, so the label, hint and message rows never overlap the control. */
export function ComboField({ id, label, optional, hint, required = !optional, noun, messages, width, ...props }) {
  return <Field id={id} label={label} optional={optional} hint={hint} width={width}>{describedBy =>
    <Combobox id={id} describedBy={describedBy} required={required} label={label} noun={noun} messages={messages} {...props} />}</Field>;
}

const eye = <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false">
  <path d="M1.8 10S4.8 4.5 10 4.5 18.2 10 18.2 10 15.2 15.5 10 15.5 1.8 10 1.8 10Z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
  <circle cx="10" cy="10" r="2.6" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>;
const eyeOff = <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false">
  <path d="M8.2 4.7A8 8 0 0 1 10 4.5c5.2 0 8.2 5.5 8.2 5.5a14 14 0 0 1-2.3 3M5.6 5.9A13.6 13.6 0 0 0 1.8 10s3 5.5 8.2 5.5a7.6 7.6 0 0 0 4-1.1M8.2 8.2a2.6 2.6 0 0 0 3.6 3.6"
    fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  <path d="M3 3l14 14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>;

/**
 * A password input with its show/hide button inside the field (S1). The button never submits and never takes the focus
 * from the input on a click; the caret and selection stay where they were when the type changes. Like Combobox, it
 * writes the aria-invalid and data-* attributes the form validation reads, since Field only adds them to a native child.
 */
export function PasswordInput({ id, describedBy, label, noun, messages, ...props }) {
  const [shown, setShown] = useState(false);
  const input = useRef(null);
  const caret = useRef(null);
  const error = useFieldError(id);
  const view = passwordVisibility(shown);
  useLayoutEffect(() => {
    const saved = caret.current;
    caret.current = null;
    if (saved && input.current && document.activeElement === input.current) input.current.setSelectionRange(saved.start, saved.end, saved.direction);
  }, [shown]);
  function toggle() {
    const element = input.current;
    if (element && document.activeElement === element) caret.current = { start: element.selectionStart, end: element.selectionEnd, direction: element.selectionDirection };
    setShown(value => !value);
  }
  return <div className="bo-password-input">
    <input ref={input} id={id} {...props} type={view.type} aria-describedby={describedBy} aria-invalid={error ? true : undefined}
      data-label={typeof label === 'string' ? label : undefined} data-noun={noun} data-messages={messages && JSON.stringify(messages)} />
    <button type="button" className="bo-password-toggle" aria-controls={id} aria-pressed={view.pressed} aria-label={view.label} title={view.label}
      onMouseDown={event => event.preventDefault()} onClick={toggle}>{shown ? eyeOff : eye}</button>
  </div>;
}

/** A labelled password field (S1): every password of the login, the forced change and Mi cuenta. */
export function PasswordField({ id, label, hint, noun, messages, ...props }) {
  return <Field id={id} label={label} hint={hint}>{describedBy =>
    <PasswordInput id={id} describedBy={describedBy} label={label} noun={noun} messages={messages} {...props} />}</Field>;
}

/** Focus the element with an id after the next render, such as the search field of a line just added (S3). */
export function useFocusAfterRender() {
  const [target, setTarget] = useState(null);
  useEffect(() => {
    if (!target) return;
    document.getElementById(target)?.focus();
    setTarget(null);
  }, [target]);
  return setTarget;
}

// Options for a native select of a small fixed enumeration; an item with its own `options` renders as an <optgroup>.
export const optionNodes = options => options.map(option => option.options
  ? <optgroup key={option.label} label={option.label}>{optionNodes(option.options)}</optgroup>
  : <option key={option.value} value={option.value}>{option.label}</option>);

// Renders one schema field (see schema.mjs). `options` resolves named option sets such as 'crops': those are entities and
// render as a combobox; a fixed list of options (tenure, role, category) stays a native select.
// `suggestions` lists values offered while typing (a datalist) without restricting the field. A phone keeps only the
// characters it accepts as they are typed or pasted (round-density S4d). A 'chips' field (the client's producers, S21)
// edits a list of names stored one per line. `problem` is passed to Field.
export function SchemaControl({ field, id, value, onChange, optionSets = {}, problem }) {
  const common = { id, required: !field.optional && field.type !== 'checkbox' };
  const words = { noun: field.noun, messages: field.messages };
  const width = fieldWidth(field);
  if (field.type === 'checkbox') {
    return <Field id={id} label={field.label} hint={field.hint} check width={width} {...words}>{hintId =>
      <input {...common} type="checkbox" checked={value} aria-describedby={hintId} onChange={event => onChange(event.target.checked)} />}</Field>;
  }
  const listId = field.suggestions ? `${id}-suggestions` : undefined;
  const control = <Field id={id} label={field.label} optional={field.optional} hint={field.hint} width={width} problem={problem} {...words}>{hintId => {
    const read = field.type === 'tel' ? phoneInput : text => text;
    const props = { ...common, 'aria-describedby': hintId, value, onChange: event => onChange(read(event.target.value)) };
    if (field.type === 'select' && typeof field.options === 'string') {
      return <Combobox id={id} value={value} onChange={onChange} options={optionSets[field.options] ?? []} required={common.required}
        describedBy={hintId} placeholder={field.placeholder} none={field.optional ? field.placeholder ?? 'Sin indicar' : undefined}
        label={field.label} {...words} />;
    }
    if (field.type === 'select') {
      return <select {...props}>
        {(field.placeholder || field.optional) && <option value="">{field.placeholder ?? 'Sin indicar'}</option>}
        {optionNodes(field.options)}
      </select>;
    }
    if (field.type === 'textarea') return <textarea {...props} rows={3} maxLength={field.maxLength ?? 2000} />;
    if (field.type === 'chips') return <ProducerChips id={id} value={value} onChange={onChange} describedBy={hintId} label={field.label} />;
    const numeric = field.type === 'number' || field.type === 'integer';
    return <input {...props} type={numeric ? 'number' : field.type} inputMode={field.inputMode} list={listId}
      min={field.min} max={field.max} step={field.step} maxLength={numeric ? undefined : field.maxLength ?? 200} />;
  }}</Field>;
  return listId ? <>{control}<datalist id={listId}>{field.suggestions.map(item => <option key={item} value={item} />)}</datalist></> : control;
}
