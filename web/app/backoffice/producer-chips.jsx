'use client';

import { useMemo, useRef, useState } from 'react';
import { addProducers, commitTyped, parseProducers, removeProducer, serializeProducers } from './producers.mjs';

/**
 * round-density S21: the client's producers as chips over one input. Enter or a comma adds the typed name, a paste with
 * commas or newlines adds every name, leaving the field adds what is still typed, and Backspace on an empty input removes
 * the last chip; each chip has its own "Quitar <name>" button. Duplicates are ignored. `value` and `onChange` carry the
 * stored text, one name per line (producers.mjs).
 */
export function ProducerChips({ id, value, onChange, describedBy, label }) {
  const names = useMemo(() => parseProducers(value), [value]);
  const [text, setText] = useState('');
  const input = useRef(null);
  const update = next => { if (next.length !== names.length || next.some((name, index) => name !== names[index])) onChange(serializeProducers(next)); };

  function type(event) {
    const typed = commitTyped(names, event.target.value);
    update(typed.names);
    setText(typed.rest);
  }
  // A single-line input drops the newlines of a pasted list, so a paste with separators adds its names here.
  function paste(event) {
    const pasted = event.clipboardData?.getData('text') ?? '';
    if (!/[\r\n,;]/.test(pasted)) return;
    event.preventDefault();
    const start = event.currentTarget.selectionStart ?? text.length;
    const end = event.currentTarget.selectionEnd ?? text.length;
    update(addProducers(names, text.slice(0, start) + pasted + text.slice(end)));
    setText('');
  }
  function keyDown(event) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      update(addProducers(names, text));
      setText('');
    } else if (event.key === 'Backspace' && text === '' && names.length) {
      event.preventDefault();
      update(names.slice(0, -1));
    }
  }
  function blur() {
    if (!text.trim()) return;
    update(addProducers(names, text));
    setText('');
  }
  function remove(index) {
    update(removeProducer(names, index));
    input.current?.focus();
  }

  return <div className="bo-chips" onClick={event => { if (event.target === event.currentTarget) input.current?.focus(); }}>
    {names.length > 0 && <ul className="bo-chip-list" aria-label={`${label} agregados`}>{names.map((name, index) => <li key={name} className="bo-chip">
      <span>{name}</span>
      <button type="button" aria-label={`Quitar ${name}`} title={`Quitar ${name}`} onClick={() => remove(index)}><span aria-hidden="true">×</span></button>
    </li>)}</ul>}
    <input ref={input} id={id} type="text" value={text} aria-describedby={describedBy} autoComplete="off" enterKeyHint="enter" maxLength={200}
      onChange={type} onPaste={paste} onKeyDown={keyDown} onBlur={blur} />
  </div>;
}
