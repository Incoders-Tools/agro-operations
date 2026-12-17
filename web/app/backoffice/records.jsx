'use client';

import { Fragment, useCallback, useEffect, useState } from 'react';
import { send } from './api.mjs';
import { blocking } from './blocking.mjs';
import { EngineerNote } from './engineer-note.jsx';
import { Field, SchemaControl } from './field.jsx';
import { formFocus } from './focus-flow.mjs';
import { FormTopBar, useDirtyState } from './form-actions.jsx';
import { ValidatedForm } from './form-validation.jsx';
import { usePageHelp } from './help-panel.jsx';
import { listViewClass, PanelToggle, useSectionLayout, ViewToggle } from './layout-controls.jsx';
import { deactivatableEntities, isInactive, showInactiveLabel, visibleRows } from './lifecycle.mjs';
import { InactivePill, RecordActions, ShowInactiveToggle, useShowInactive } from './record-actions.jsx';
import { entities, fieldApplies, formFor, payloadFor, rowLabel, searchRecords } from './schema.mjs';

// `description` is one line on what the section holds; without it the header shows none (round-density S13). `helpKey`
// names the help file of a nested screen (a plot inside Clientes); by default, the section's own (S10). The top bar's
// "Ayuda" button opens it (S1).
export function SectionHeader({ identity, title, description, count, helpKey }) {
  usePageHelp(helpKey);
  return <header><div><p className="bo-kicker">Registro privado · {identity.email}</p>
    <h1>{title}</h1>
    {description && <p>{description}</p>}</div>
    {count !== undefined && <span className="bo-count">{count} {count === 1 ? 'registro' : 'registros'}</span>}</header>;
}

/** A visible loading message (S5). */
export const Loading = ({ label }) => <p className="bo-loading" role="status">{label}</p>;

/**
 * Content that waits for its data (S5). Before the first load only the loader shows, never an empty list or a form;
 * while it reloads, the content stays in view but inert (no click, focus or submit) and the blocking loader shows centred
 * over the viewport, with the whole app inert behind it (round-polish S13, blocking-overlay.jsx).
 */
export function Busy({ ready = true, busy, label, className, children }) {
  const blocked = ready && Boolean(busy);
  useEffect(() => (blocked ? blocking.acquire(label ?? 'Cargando…') : undefined), [blocked, label]);
  if (!ready) return <Loading label={label} />;
  return <div className="bo-busy-zone">
    <div className={className} aria-busy={busy || undefined} inert={busy || undefined}>{children}</div>
  </div>;
}

/** [busy, track]: `track(promise)` counts the request until it settles; busy while any is in flight. */
export function usePending() {
  const [pending, setPending] = useState(0);
  const track = useCallback(promise => {
    setPending(count => count + 1);
    return Promise.resolve(promise).finally(() => setPending(count => count - 1));
  }, []);
  return [pending > 0, track];
}

export const editorTitle = (entity, record) => {
  const { singular, feminine } = entities[entity];
  return record ? `Editar ${singular}` : `${feminine ? 'Nueva' : 'Nuevo'} ${singular}`;
};

// API conflicts that belong to one field: the form shows them under it instead of above the actions (round-density S4c).
const fieldConflicts = { 'Provider tax id already exists': 'taxId' };

// Create or edit one record of a schema entity. The parent re-mounts it (key) when the target record changes. The top
// bar (S3) discards back to the parent (`onCancel`) or, for the default "new" form, clears what was typed. `checks(form)`
// returns live messages by field key, such as a provider CUIT already in use (S4c); each blocks the save while it lasts.
// `panel` (layout-controls.jsx usePanelLayout) adds the panel's pin and hide controls to the top bar; a save or a discard
// settles it (round-polish S9: an open panel closes, a pinned one stays). A create leaves the cursor in the first field of
// the next new record (S2). An entity's
// `note` shows its engineer note under the top bar and a field's `note` under that field (S20, S21). With `onLifecycle`, an
// edited record shows "Más acciones" under the form (round-polish S8: "Dar de baja" or "Reactivar" and "Eliminar"); after
// one succeeds the panel settles like after a save and `onLifecycle(action, result, notice)` refreshes the screen;
// `lifecycleName` names the record in its confirmation when the entity has no name of its own (a plot crop). A
// `hidden` field (the staff active flag) is not shown but its stored value is sent back unchanged.
export function RecordForm({ entity, record, parent, optionSets, csrfToken, onSaved, onCancel, missing, context, checks, panel, onLifecycle, lifecycleName }) {
  const meta = entities[entity];
  const [form, setForm] = useState(() => formFor(entity, record));
  const [conflicts, setConflicts] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [round, setRound] = useState(0);
  const { dirty, initial } = useDirtyState(form);
  const fields = meta.fields.filter(field => !field.hidden && fieldApplies(field, Boolean(record)));
  function discard() {
    panel?.settle();
    if (onCancel) { onCancel(); return; }
    setForm(initial); setError(''); setRound(value => value + 1);
  }

  async function save() {
    setBusy(true); setError('');
    try {
      const saved = await send(record ? `${entity}/${record.id}` : entity, record ? 'PUT' : 'POST',
        payloadFor(entity, form, { revision: record?.revision, parent, record }), csrfToken);
      if (!record) formFocus.request();
      onSaved(saved, Boolean(record));
      panel?.settle();
    } catch (cause) {
      const key = fieldConflicts[cause.apiError];
      if (key && fields.some(field => field.key === key)) setConflicts({ [key]: cause.message });
      else setError(cause.message);
    }
    finally { setBusy(false); }
  }
  function change(key, value) {
    setForm(current => ({ ...current, [key]: value }));
    setConflicts(current => key in current ? {} : current);
  }

  const problems = { ...checks?.(form), ...conflicts };
  const label = meta.singular;
  const submitLabel = busy ? 'Guardando…' : record ? 'Guardar cambios' : `Crear ${label}`;
  return <section className="bo-editor"><h2>{editorTitle(entity, record)}</h2>
    {context && <p className="bo-context">{context}</p>}
    <ValidatedForm key={round} onSubmit={save}>
      <FormTopBar id={`bo-${entity}-form`} title={editorTitle(entity, record)} dirty={dirty} onDiscard={discard} canDiscard={Boolean(onCancel)}
        submitLabel={submitLabel} busy={busy} disabled={Boolean(missing)} panelToggle={<PanelToggle panel={panel} />} />
      {meta.note && <EngineerNote questionKey={meta.note} csrfToken={csrfToken} />}
      {fields.map(field => <Fragment key={field.key}>
        <SchemaControl field={field} id={`bo-${entity}-${field.key}`} value={form[field.key]}
          optionSets={optionSets} problem={problems[field.key]} onChange={value => change(field.key, value)} />
        {field.note && <EngineerNote questionKey={field.note} csrfToken={csrfToken} />}</Fragment>)}
      {error && <p className="bo-error" role="alert">{error}</p>}
      {missing && <p>{missing}</p>}
      <div className="bo-actions"><button type="submit" disabled={busy || Boolean(missing)}>{submitLabel}</button>
        {(record || onCancel) && <button type="button" onClick={() => { panel?.settle(); onCancel?.(); }}>Cancelar</button>}</div>
    </ValidatedForm>
    {record && onLifecycle && <RecordActions entity={entity} record={record} name={lifecycleName ?? rowLabel(entity, record)} csrfToken={csrfToken} disabled={busy}
      onDone={(action, result, notice) => { panel?.settle(); onLifecycle(action, result, notice); }} />}
  </section>;
}

// A panel listing records. `onSelect` makes the row open its children and `selectLabel` adds that as a visible action;
// `onEdit` adds an "Editar" action. `filters` render inside the panel under its heading, so the list starts at the top of
// the column, level with the form beside it (round-density S4e). The header's List/Cards switch (S16) is stored per user
// under `viewKey` (the entity by default); `actions` go first in the header, such as the "Nuevo" button of a hidden panel.
// round-polish S8: a list of records that can be deactivated hides the inactive ones unless "Mostrar dados de baja" is on
// (kept for the browser session only, per list) and marks them with a "De baja" pill.
export function RecordList({
  entity, title, rows: allRows, selectedId, onSelect, selectLabel, onEdit, onRefresh, onNew, newLabel, searchable, empty, label, detail, description, filters,
  viewKey, actions,
}) {
  const [term, setTerm] = useState('');
  const layoutKey = viewKey ?? entity;
  const { view, setView } = useSectionLayout(layoutKey);
  const lifecycle = deactivatableEntities.includes(entity);
  const [showInactive, setShowInactive] = useShowInactive(layoutKey);
  const inactive = lifecycle ? allRows.filter(isInactive).length : 0;
  const rows = lifecycle ? visibleRows(allRows, showInactive) : allRows;
  const meta = entities[entity] ?? {};
  const shown = searchable ? searchRecords(entity, rows, term) : rows;
  const primary = label ?? (row => rowLabel(entity, row));
  const secondary = detail ?? meta.detail ?? (() => '');
  return <section className="bo-list" aria-label={`Listado de ${(title ?? meta.title).toLowerCase()}`}>
    <div className="bo-section-head"><h2>{title ?? meta.title}</h2><div>
      {actions}
      {onNew && <button type="button" onClick={() => { formFocus.request(); onNew(); }}>{newLabel}</button>}
      {onRefresh && <button type="button" onClick={onRefresh}>Actualizar</button>}
      <ViewToggle id={`bo-view-${layoutKey}`} view={view} onChange={setView} /></div></div>
    {description && <p className="bo-list-note">{description}</p>}
    {filters}
    {lifecycle && <div className="bo-list-options"><ShowInactiveToggle id={`bo-show-inactive-${layoutKey}`} shown={showInactive}
      onChange={setShowInactive} count={inactive} /></div>}
    {searchable && rows.length > 0 && <div className="bo-search"><Field id={`bo-search-${entity}`} label="Buscar"
      hint={`${shown.length} de ${rows.length}`}>{hintId =>
        <input id={`bo-search-${entity}`} type="search" value={term} aria-describedby={hintId} onChange={event => setTerm(event.target.value)} />}</Field></div>}
    {rows.length === 0 ? <p className="bo-empty">{inactive ? `Todos los registros están dados de baja. Marca “${showInactiveLabel}” para verlos.` : empty}</p> : shown.length === 0 ? <p className="bo-empty">Sin coincidencias para “{term}”.</p> :
      <ul className={listViewClass(view, 'bo-scroll')}>{shown.map(row => {
        const text = <><strong>{primary(row)}<InactivePill row={row} /></strong><small>{secondary(row) || `Revisión ${row.revision}`}</small></>;
        return <li key={row.id} className={row.id === selectedId ? 'bo-current' : undefined}>
          {onSelect ? <button type="button" className="bo-row" aria-current={row.id === selectedId ? 'true' : undefined} onClick={() => onSelect(row)}>{text}</button>
            : <div className="bo-row">{text}</div>}
          {onSelect && selectLabel && <button type="button" className="bo-open" onClick={() => onSelect(row)}
            aria-label={`${selectLabel}: ${primary(row)}`}>{selectLabel}</button>}
          {onEdit && <button type="button" onClick={() => { formFocus.request(); onEdit(row); }} aria-label={`Editar ${primary(row)}`}>Editar</button>}</li>;
      })}</ul>}
  </section>;
}

// Attribute summary of the selected record; empty optional attributes read "Sin indicar". `row` adds its "De baja" pill.
export function RecordDetail({ title, items, onEdit, row }) {
  return <section className="bo-list bo-detail"><div className="bo-section-head"><h2>{title}<InactivePill row={row} /></h2>
    {onEdit && <button type="button" onClick={() => { formFocus.request(); onEdit(); }}>Editar</button>}</div>
    <dl>{items.map(([term, value]) => <div key={term}><dt>{term}</dt><dd>{value === null || value === undefined || value === '' ? <span className="bo-muted">Sin indicar</span> : value}</dd></div>)}</dl>
  </section>;
}
