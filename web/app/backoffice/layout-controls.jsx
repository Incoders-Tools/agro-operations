'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Icon } from './icons.jsx';
import { focusFormWhenReady, formFocus } from './focus-flow.mjs';
import {
  createLayoutPreference, emptyLayout, panelButtons, panelColumnsClass, panelState, panelStep, sectionLayout, viewOptions,
} from './layout-preference.mjs';

// The per-user layout controls (odd/tasks/round-density-notes-dashboard.md, S14 and S16): one store outside React
// (layout-preference.mjs) that the theme connection (account.jsx) connects at login; sections read it while rendering,
// so a stored choice shows on the first paint, and only the sections that use a choice re-render when it changes.

export const layoutPreference = createLayoutPreference({
  schedule: (run, ms) => setTimeout(run, ms), cancel: id => clearTimeout(id), delay: 500, retryDelay: 10000,
});
const serverLayout = () => emptyLayout;

/**
 * One section's stored choices and their setters: `panel` ('pinned' or 'hidden') and `view` ('list' or 'cards').
 * `defaults.view` is the view before any choice ('list' unless a screen starts as cards).
 */
export function useSectionLayout(section, defaults) {
  const layout = useSyncExternalStore(layoutPreference.subscribe, layoutPreference.get, serverLayout);
  const { panel, view } = sectionLayout(layout, section, defaults);
  const setPanel = useCallback(value => layoutPreference.choose(section, { panel: value }), [section]);
  const setView = useCallback(value => layoutPreference.choose(section, { view: value }), [section]);
  return { panel, view, setPanel, setView };
}

/** False on the first render and true after it painted, so a stored hidden panel starts hidden without sliding. */
export function useMotionReady() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  return ready;
}

/**
 * The create panel of a list-and-form section (odd/tasks/round-polish-delete-notebook.md, S9): 'hidden', 'open' or
 * 'pinned' (layout-preference.mjs panelState). `editing` is the record (or editor target) open in the form: a new one
 * opens a hidden panel. Returns the grid classes (`columns`), `state`, `visible`, `pinned` and the steps `open()`, `pin()`,
 * `unpin()`, `hide()` and `settle()` (after a save or a discard). Pinning and hiding are stored per user and section.
 */
export function usePanelLayout(section, { editing } = {}) {
  const { panel: stored, setPanel } = useSectionLayout(section);
  const motion = useMotionReady();
  const [open, setOpen] = useState(false);
  // Another record opened to edit opens the panel in the same render, so its form mounts visible and takes the focus (S2).
  const target = editing ?? null;
  const [seen, setSeen] = useState(target);
  if (target !== seen) {
    setSeen(target);
    if (target) setOpen(true);
  }
  const state = panelState(stored, open);
  const step = action => {
    const next = panelStep({ stored, open }, action);
    if (next.stored !== stored) setPanel(next.stored);
    setOpen(next.open);
  };
  // A panel that opens on "Nuevo ..." keeps its new-record form mounted, so the form's top bar never takes the focus
  // request: the panel takes it and puts the cursor in the first field once the form shows (S2). A panel that closes
  // with the focus inside it hands the focus to "Nuevo ..." in the list header.
  const previous = useRef(state);
  useEffect(() => {
    const opened = previous.current === 'hidden' && state !== 'hidden';
    const closed = previous.current !== 'hidden' && state === 'hidden';
    previous.current = state;
    if (opened && formFocus.take()) {
      return focusFormWhenReady(() => panelForm(section), { schedule: requestAnimationFrame, cancel: cancelAnimationFrame });
    }
    if (!closed) return undefined;
    const active = document.activeElement;
    if (!active || active === document.body || active.closest('.bo-panel-hidden')) document.getElementById(`bo-panel-${section}-show`)?.focus();
    return undefined;
  }, [state, section]);
  const visible = state !== 'hidden';
  return {
    section, state, visible, pinned: state === 'pinned', columns: panelColumnsClass(visible, motion),
    open: () => step('open'), pin: () => step('pin'), unpin: () => step('unpin'), hide: () => step('hide'), settle: () => step('settle'),
  };
}

// The form of a visible panel: the one whose top bar carries the panel's own controls (PanelToggle).
const panelForm = section => document.querySelector(`#bo-panel-${section}-pin, #bo-panel-${section}-unpin`)?.closest('form') ?? null;

/**
 * The panel's own controls, in its top bar (FormTopBar `panelToggle`): "Fijar formulario" and "Ocultar formulario"
 * while open; only "Desfijar formulario" (pressed) while pinned, since a pinned panel is unpinned before it can hide.
 */
export function PanelToggle({ panel }) {
  if (!panel) return null;
  const id = `bo-panel-${panel.section}`;
  return panelButtons(panel.state).map(button => <button key={button.action} type="button" id={`${id}-${button.action}`}
    className="bo-icon-button bo-panel-toggle" aria-pressed={button.pressed === undefined ? undefined : String(button.pressed)}
    aria-label={button.label} title={button.label} onClick={panel[button.action]}><Icon name={button.icon} size={18} /></button>);
}

/** In the list header while the panel is hidden: "Nuevo <entity>" opens it with the cursor in its first field (S2). */
export function PanelShowButton({ panel, label }) {
  if (!panel || panel.visible) return null;
  return <button type="button" id={`bo-panel-${panel.section}-show`} className="bo-panel-show" aria-expanded="false"
    onClick={() => { formFocus.request(); panel.open(); }}>
    <Icon name="panel-show" size={16} />{label}</button>;
}

const viewIcons = { list: 'view-list', cards: 'view-cards' };
// An option's own `icon` wins (null for none); else the List and Cards icons.
const iconOf = option => ('icon' in option ? option.icon : viewIcons[option.value]);

/**
 * S16: the List/Cards switch of a list header, a segmented control (a group of pressed-state buttons). `id` prefixes
 * the button ids; `onChange(view)` receives the chosen option's value. `options` ({ value, label }) are List and Cards
 * unless a screen has its own views (round-polish S7: the notebook sheet); an option with `icon: null` shows its label only.
 */
export function ViewToggle({ id, view, onChange, label = 'Vista', options = viewOptions }) {
  return <div className="bo-view-toggle" role="group" aria-label={label} id={id}>
    {options.map(option => <button key={option.value} type="button" id={id && `${id}-${option.value}`} aria-pressed={view === option.value}
      title={option.label} onClick={() => onChange(option.value)}>{iconOf(option) && <Icon name={iconOf(option)} size={16} />}
      <span>{option.label}</span></button>)}
  </div>;
}

/** The class of a list (`ul`) in the chosen view: the cards view adds .bo-cards, an equal-size card grid (style.css). */
export const listViewClass = (view, base = '') => [base, view === 'cards' && 'bo-cards'].filter(Boolean).join(' ') || undefined;

/** The class of a .bo-table in the chosen view: the cards view shows each row as an equal-size labelled card. */
export const tableViewClass = (view, base = 'bo-table') => view === 'cards' ? `${base} bo-table-cards` : base;
