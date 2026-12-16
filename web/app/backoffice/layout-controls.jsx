'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { Icon } from './icons.jsx';
import { createLayoutPreference, emptyLayout, panelColumnsClass, panelVisible, sectionLayout, viewOptions } from './layout-preference.mjs';

// The per-user layout controls (odd/tasks/round-density-notes-dashboard.md, S14 and S16): one store outside React
// (layout-preference.mjs) that the theme connection (account.jsx) connects at login; sections read it while rendering,
// so a stored choice shows on the first paint, and only the sections that use a choice re-render when it changes.

export const layoutPreference = createLayoutPreference({
  schedule: (run, ms) => setTimeout(run, ms), cancel: id => clearTimeout(id), delay: 500, retryDelay: 10000,
});
const serverLayout = () => emptyLayout;

/**
 * One section's stored choices and their setters: `panel` ('shown' or 'hidden') and `view` ('list' or 'cards').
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
function useMotionReady() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  return ready;
}

/**
 * S14: the create panel of a list-and-form section. `editing` (a record open in the form) shows a hidden panel for that
 * edit without changing the stored choice. Returns the grid classes (`columns`), whether the panel shows (`visible`), is
 * pinned (`pinned`, the stored choice is shown) or only shows for the edit (`temporary`), and `hide()` and `show()`,
 * which store the choice.
 */
export function usePanelLayout(section, { editing } = {}) {
  const { panel, setPanel } = useSectionLayout(section);
  const motion = useMotionReady();
  const visible = panelVisible(panel, editing);
  const pinned = panel !== 'hidden';
  return {
    section, visible, pinned, temporary: visible && !pinned, columns: panelColumnsClass(visible, motion),
    hide: () => setPanel('hidden'), show: () => setPanel('shown'),
  };
}

/**
 * The panel's own control, in its header (FormTopBar `panelToggle`): "Ocultar formulario" while pinned; while the panel
 * only shows for an edit, "Fijar formulario" (not pressed) keeps it shown from then on.
 */
export function PanelToggle({ panel }) {
  if (!panel) return null;
  const id = `bo-panel-${panel.section}`;
  if (panel.temporary) return <button type="button" id={`${id}-pin`} className="bo-icon-button bo-panel-toggle" aria-pressed="false"
    aria-label="Fijar formulario" title="Fijar formulario" onClick={panel.show}><Icon name="pin" size={18} /></button>;
  return <button type="button" id={`${id}-hide`} className="bo-icon-button bo-panel-toggle" aria-label="Ocultar formulario" title="Ocultar formulario"
    onClick={panel.hide}><Icon name="panel-hide" size={18} /></button>;
}

/** In the list header while the panel is hidden: "Nuevo <entity>" shows the panel again and keeps it shown. */
export function PanelShowButton({ panel, label }) {
  if (!panel || panel.visible) return null;
  return <button type="button" id={`bo-panel-${panel.section}-show`} className="bo-panel-show" aria-expanded="false" onClick={panel.show}>
    <Icon name="panel-show" size={16} />{label}</button>;
}

const viewIcons = { list: 'view-list', cards: 'view-cards' };

/**
 * S16: the List/Cards switch of a list header, a segmented control (a group of two pressed-state buttons). `id` prefixes
 * the button ids; `onChange(view)` receives 'list' or 'cards'.
 */
export function ViewToggle({ id, view, onChange, label = 'Vista' }) {
  return <div className="bo-view-toggle" role="group" aria-label={label} id={id}>
    {viewOptions.map(option => <button key={option.value} type="button" id={id && `${id}-${option.value}`} aria-pressed={view === option.value}
      title={option.label} onClick={() => onChange(option.value)}><Icon name={viewIcons[option.value]} size={16} /><span>{option.label}</span></button>)}
  </div>;
}

/** The class of a list (`ul`) in the chosen view: the cards view adds .bo-cards, an equal-size card grid (style.css). */
export const listViewClass = (view, base = '') => [base, view === 'cards' && 'bo-cards'].filter(Boolean).join(' ') || undefined;

/** The class of a .bo-table in the chosen view: the cards view shows each row as an equal-size labelled card. */
export const tableViewClass = (view, base = 'bo-table') => view === 'cards' ? `${base} bo-table-cards` : base;
