'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, send } from './api.mjs';
import { ComboField, Field, optionNodes, useFocusAfterRender } from './field.jsx';
import { formFocus } from './focus-flow.mjs';
import { FormTopBar, useDirtyState } from './form-actions.jsx';
import { ValidatedForm } from './form-validation.jsx';
import { HelpButton } from './help-panel.jsx';
import { listViewClass, PanelShowButton, PanelToggle, usePanelLayout, useSectionLayout, ViewToggle } from './layout-controls.jsx';
import { pickable, pickerLabel } from './lifecycle.mjs';
import { RecordActions } from './record-actions.jsx';
import { Busy, SectionHeader, usePending } from './records.jsx';
import {
  emptySoilAnalysis, filterSoilRows, formatNumber, newResult, parameterHistory, samplingMethods, soilFilterOptions, soilFiltersAfter, soilFromRecord,
  soilParameters, soilPayload, soilPlotOptions, soilProblem, soilRows, soilUnits, sortSoilAnalyses,
} from './analyses.mjs';
import { optionLabel, rowLabel, websiteHref } from './schema.mjs';
import { displayUnit } from './units.mjs';
import { displayDate } from './work-orders.mjs';

const nameOf = (rows, id) => rows.find(row => row.id === id)?.name;
const count = n => `${n} ${n === 1 ? 'resultado' : 'resultados'}`;
const measure = row => [formatNumber(Number(row.value), 4), displayUnit(row.unit)].filter(Boolean).join(' ');

// Native select, only for the fixed sampling methods; campaigns and laboratories use ComboField (S2).
function Select({ id, label, value, onChange, options, placeholder, optional, hint, width }) {
  return <Field id={id} label={label} optional={optional} hint={hint} width={width}>{hintId =>
    <select id={id} value={value} required={!optional} aria-describedby={hintId} onChange={event => onChange(event.target.value)}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {optionNodes(options)}
    </select>}</Field>;
}

function TextInput({ id, label, value, onChange, optional = true, hint, type = 'text', noun, width, ...rest }) {
  return <Field id={id} label={label} optional={optional} hint={hint} noun={noun} width={width}>{hintId =>
    <input id={id} type={type} value={value} required={!optional} aria-describedby={hintId} maxLength={type === 'text' ? 200 : undefined}
      onChange={event => onChange(event.target.value)} {...rest} />}</Field>;
}

// Create or edit one soil analysis with its results (full replace on save). `plot` fixes the plot (the panel of a plot);
// without it (the Análisis de suelo section, soil-section S1) a new analysis chooses its plot among `plotOptions` and an
// edited one shows its plot as text, since an analysis never changes plot (the API ignores plotId on PUT). An edited
// analysis can be deleted from "Más acciones" (round-polish S8); `onRemoved(notice)` then refreshes the screen. The
// campaign and laboratory pickers offer active records, plus the edited analysis's own.
function SoilForm({ plot, plotOptions = [], record, campaigns, labs, csrfToken, onSaved, onCancel, onRemoved, canDiscard = true, className, panel }) {
  const choosePlot = !plot && !record;
  const [form, setForm] = useState(() => {
    const start = record ? soilFromRecord(record) : emptySoilAnalysis();
    return choosePlot ? { plotId: '', ...start } : start;
  });
  const { dirty } = useDirtyState(form);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = changes => setForm(current => ({ ...current, ...changes }));
  const setResult = (key, changes) => set({ results: form.results.map(row => row.key === key ? { ...row, ...changes } : row) });
  const stations = form.samplingMethod === 'estaciones';
  const options = (rows, keep) => pickable(rows, keep).map(row => ({ value: row.id, label: pickerLabel(row.name, row) }));
  const focusLater = useFocusAfterRender();
  // The new result's first field gets the focus (S3).
  function addResult() {
    const row = newResult();
    set({ results: [...form.results, row] });
    focusLater(`bo-soil-result-${row.key}-parameter`);
  }

  async function save() {
    const problem = soilProblem(form);
    if (problem) { setError(problem); return; }
    setBusy(true); setError('');
    try {
      const saved = await send(record ? `soil-analyses/${record.id}` : 'soil-analyses', record ? 'PUT' : 'POST',
        soilPayload(form, { plotId: plot?.id ?? record?.plotId ?? form.plotId, revision: record?.revision }), csrfToken);
      if (!record) formFocus.request();
      onSaved(saved);
      panel?.settle();
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  }
  // round-polish S9: a discard settles the side panel (an open one closes, a pinned one stays).
  const discard = () => { panel?.settle(); onCancel?.(); };

  const title = record ? 'Editar análisis de suelo' : 'Nuevo análisis de suelo';
  const fixedPlot = !plot && record && plotOptions.find(option => option.value === record.plotId);
  const missing = !campaigns.length ? 'Primero crea campañas en su catálogo.' : choosePlot && !plotOptions.length ? 'Primero crea lotes en Clientes.' : null;
  return <section className={['bo-editor bo-analysis-form', className].filter(Boolean).join(' ')}><h2>{title}</h2>
    {plot && !record && <p className="bo-context">Se registra en el lote {rowLabel('plots', plot)}.</p>}
    {!plot && record && <p className="bo-context" id="bo-soil-plot-fixed">Lote <strong>{fixedPlot?.label ?? 'Sin referencia'}</strong>
      {fixedPlot && ` · ${fixedPlot.detail}`}. Un análisis no cambia de lote.</p>}
    <ValidatedForm onSubmit={save}>
      <FormTopBar id="bo-soil-form" title={title} dirty={dirty} onDiscard={discard} canDiscard={canDiscard} busy={busy} disabled={Boolean(missing)}
        submitLabel={busy ? 'Guardando…' : record ? 'Guardar cambios' : 'Crear análisis'} panelToggle={<PanelToggle panel={panel} />} />
      {/* round-density S7, S8: the plot ("code · plot" over "field · client"), the sampling method and the laboratory take two
        columns of the side form, so their values read whole; each sits beside a one-column field. */}
      <div className="bo-pair">
        {choosePlot && <ComboField id="bo-soil-plot" label="Lote" noun="el lote" width="wide" value={form.plotId} onChange={plotId => set({ plotId })}
          options={plotOptions} placeholder="Buscar lote" />}
        <ComboField id="bo-soil-campaign" label="Campaña" value={form.campaignId} onChange={campaignId => set({ campaignId })}
          options={options(campaigns, record?.campaignId)} placeholder="Campaña" />
        <Select id="bo-soil-method" label="Método de muestreo" width="wide" value={form.samplingMethod} onChange={samplingMethod => set({ samplingMethod })}
          options={samplingMethods} hint={stations ? 'Cada resultado indica su estación.' : 'Un valor por parámetro para todo el lote.'} />
        <TextInput id="bo-soil-sampled" label="Fecha de muestreo" type="date" optional={false} value={form.sampledOn} noun="la fecha de muestreo"
          onChange={sampledOn => set({ sampledOn })} />
        <TextInput id="bo-soil-analyzed" label="Fecha de análisis" type="date" value={form.analyzedOn} onChange={analyzedOn => set({ analyzedOn })} />
        <ComboField id="bo-soil-lab" label="Laboratorio" optional width="wide" value={form.laboratoryId} onChange={laboratoryId => set({ laboratoryId })}
          options={options(labs, record?.laboratoryId)} none="Sin indicar"
          hint={labs.length ? undefined : 'Aún no hay laboratorios de suelos en Proveedores.'} />
      </div>
      <Field id="bo-soil-detail" label="Detalle del muestreo" optional hint="Cómo se tomaron las muestras: cantidad, ubicación, criterio.">{hintId =>
        <textarea id="bo-soil-detail" rows={3} maxLength={2000} value={form.samplingDetail} aria-describedby={hintId}
          onChange={event => set({ samplingDetail: event.target.value })} />}</Field>
      <TextInput id="bo-soil-map" label="Enlace al shape o KML" value={form.mapLink} inputMode="url" maxLength={300} width="full"
        hint="Dirección del archivo que muestra la zona de muestreo, sin espacios." onChange={mapLink => set({ mapLink })} />

      <fieldset className="bo-group"><legend>Resultados</legend>
        <datalist id="bo-soil-parameters">{soilParameters.map(name => <option key={name} value={name} />)}</datalist>
        <datalist id="bo-soil-units">{soilUnits.map(unit => <option key={unit} value={unit} />)}</datalist>
        <ol className="bo-lines">{form.results.map((row, index) => {
          const id = `bo-soil-result-${row.key}`;
          const filled = Boolean(row.parameter || row.value);
          return <li key={row.key} className={stations ? 'bo-soil-line bo-soil-stations' : 'bo-soil-line'}>
            <TextInput id={`${id}-parameter`} label={`Parámetro ${index + 1}`} optional={false} list="bo-soil-parameters" value={row.parameter}
              noun="el parámetro" maxLength={100} required={filled || index === 0} onChange={parameter => setResult(row.key, { parameter })} />
            <TextInput id={`${id}-value`} label="Valor" type="number" optional={false} step="any" value={row.value}
              required={filled || index === 0} onChange={value => setResult(row.key, { value })} />
            <TextInput id={`${id}-unit`} label="Unidad" list="bo-soil-units" value={row.unit} maxLength={30}
              onChange={unit => setResult(row.key, { unit })} />
            <TextInput id={`${id}-depth`} label="Profundidad" value={row.depth} placeholder="0-20 cm" maxLength={30}
              onChange={depth => setResult(row.key, { depth })} />
            {stations && <TextInput id={`${id}-station`} label="Estación" optional={false} value={row.station} maxLength={60}
              required={filled} onChange={station => setResult(row.key, { station })} />}
            <button type="button" className="bo-link" disabled={form.results.length === 1}
              onClick={() => set({ results: form.results.filter(other => other.key !== row.key) })}
              aria-label={`Quitar resultado ${index + 1}`}>Quitar</button>
          </li>;
        })}</ol>
        <button type="button" className="bo-link" onClick={addResult}>Agregar resultado</button>
      </fieldset>

      <Field id="bo-soil-notes" label="Observaciones" optional>
        <textarea id="bo-soil-notes" rows={3} maxLength={2000} value={form.notes} onChange={event => set({ notes: event.target.value })} /></Field>
      {error && <p className="bo-error" role="alert">{error}</p>}
      {missing && <p>{missing}</p>}
      <div className="bo-actions"><button type="submit" disabled={busy || Boolean(missing)}>{busy ? 'Guardando…' : record ? 'Guardar cambios' : 'Crear análisis'}</button>
        <button type="button" onClick={discard}>Cancelar</button></div>
    </ValidatedForm>
    {record && onRemoved && <RecordActions entity="soil-analyses" record={record} name={`el análisis de suelo del ${displayDate(record.sampledOn)}`}
      csrfToken={csrfToken} disabled={busy} onDone={(action, result, notice) => { panel?.settle(); onRemoved(notice); }} />}
  </section>;
}

// Soil analyses of one plot across every campaign (S1): list newest first, form, and the per-parameter history.
export default function SoilAnalysesPanel({ plot, campaigns, csrfToken }) {
  const [rows, setRows] = useState([]);
  const [labs, setLabs] = useState([]);
  const [labError, setLabError] = useState('');
  // editor: null (closed) | { record } where record is null for a new analysis.
  const [editor, setEditor] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  // S5: the list waits for the analyses and laboratories; opening one to edit blocks the list until it arrives.
  const [loaded, setLoaded] = useState({ rows: false, labs: false });
  const [opening, setOpening] = useState(false);
  const [loading, track] = usePending();

  const load = useCallback(() => track((async () => {
    try { setRows(await api(`soil-analyses?plotId=${encodeURIComponent(plot.id)}`)); setError(''); }
    catch (cause) { setError(cause.message); }
    finally { setLoaded(current => ({ ...current, rows: true })); }
  })()), [plot.id, track]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    track(api('providers?kind=laboratorio_suelos').then(list => { setLabs(list); setLabError(''); }).catch(cause => setLabError(cause.message)))
      .finally(() => setLoaded(current => ({ ...current, labs: true })));
  }, [track]);

  async function edit(row) {
    setError(''); setNotice(''); setOpening(true);
    try { const record = await api(`soil-analyses/${row.id}`); formFocus.request(); setEditor({ record }); }
    catch (cause) { setError(cause.message); }
    finally { setOpening(false); }
  }
  function saved() {
    setNotice(editor?.record ? 'Análisis de suelo actualizado.' : 'Análisis de suelo creado.');
    setEditor(null); load();
  }

  const analyses = sortSoilAnalyses(rows);
  const history = parameterHistory(analyses);
  const campaignName = id => nameOf(campaigns, id) ?? 'Sin referencia';
  const ready = loaded.rows && loaded.labs;
  return <>
    {editor && <SoilForm key={editor.record?.id ?? 'new'} plot={plot} record={editor.record} campaigns={campaigns} labs={labs}
      csrfToken={csrfToken} onSaved={saved} onCancel={() => setEditor(null)} onRemoved={notice => { setNotice(notice); setEditor(null); load(); }} />}
    <section className="bo-list" aria-label="Listado de análisis de suelo">
      <div className="bo-section-head"><div className="bo-title-row"><h2>Análisis de suelo</h2>
        <HelpButton helpKey="analisis-de-suelo" id="bo-help-open-soil" /></div><div>
        <button type="button" disabled={!ready || loading || opening} onClick={() => { formFocus.request(); setEditor({ record: null }); setNotice(''); setError(''); }}>Nuevo análisis</button>
        <button type="button" disabled={loading} onClick={() => { setNotice(''); load(); }}>Actualizar</button></div></div>
      <p className="bo-list-note">Todos los análisis del lote, de todas las campañas, del más reciente al más antiguo.</p>
      {notice && <p className="bo-notice" role="status">{notice}</p>}
      {error && <p className="bo-error" role="alert">{error}</p>}
      {labError && <p className="bo-warning" role="status">No se pudieron cargar los laboratorios: {labError}</p>}
      <Busy ready={ready} busy={loading || opening} label="Cargando análisis de suelo…">
      {!analyses.length ? <p className="bo-empty">Este lote aún no tiene análisis de suelo.</p> :
        <table className="bo-table"><thead><tr><th>Campaña</th><th>Muestreo</th><th>Análisis</th><th>Laboratorio</th><th>Método</th><th>Resultados</th>
          <th><span className="bo-sr">Acciones</span></th></tr></thead>
          <tbody>{analyses.map(row => {
            const href = websiteHref(row.mapLink);
            return <tr key={row.id}>
              <td data-label="Campaña">{campaignName(row.campaignId)}</td>
              <td data-label="Muestreo">{displayDate(row.sampledOn)}</td>
              <td data-label="Análisis">{row.analyzedOn ? displayDate(row.analyzedOn) : <span className="bo-muted">Sin indicar</span>}</td>
              <td data-label="Laboratorio">{row.laboratoryId ? nameOf(labs, row.laboratoryId) ?? 'Sin referencia' : <span className="bo-muted">Sin indicar</span>}</td>
              <td data-label="Método">{optionLabel(samplingMethods, row.samplingMethod)}
                {row.samplingDetail && <small className="bo-cell-note">{row.samplingDetail}</small>}</td>
              <td data-label="Resultados">{count((row.results ?? []).length)}
                {href && <small className="bo-cell-note"><a href={href} target="_blank" rel="noopener">Ver zona de muestreo</a></small>}</td>
              <td data-label="Acciones"><button type="button" className="bo-link" onClick={() => edit(row)}
                aria-label={`Editar análisis de suelo del ${displayDate(row.sampledOn)}`}>Editar</button></td>
            </tr>;
          })}</tbody></table>}
      </Busy>
    </section>
    {history.length > 0 && <section className="bo-list" aria-label="Historial por parámetro">
      <h2>Historial por parámetro</h2>
      <p className="bo-list-note">Cada parámetro con sus valores por campaña y fecha de muestreo, del más antiguo al más reciente.</p>
      <div className="bo-history">{history.map((group, position) => <section key={group.parameter} className="bo-field-group"
        aria-labelledby={`bo-soil-history-${position}`}>
        <h3 id={`bo-soil-history-${position}`}>{group.parameter} <small>{count(group.entries.length)}</small></h3>
        <table className="bo-table"><thead><tr><th>Campaña</th><th>Muestreo</th><th>Valor</th><th>Profundidad</th><th>Estación</th></tr></thead>
          <tbody>{group.entries.map((entry, index) => <tr key={`${entry.analysisId}-${index}`}>
            <td data-label="Campaña">{campaignName(entry.campaignId)}</td>
            <td data-label="Muestreo">{displayDate(entry.sampledOn)}</td>
            <td data-label="Valor">{measure(entry)}</td>
            <td data-label="Profundidad">{entry.depth ?? <span className="bo-muted">Sin indicar</span>}</td>
            <td data-label="Estación">{entry.station ?? <span className="bo-muted">Promedio</span>}</td>
          </tr>)}</tbody></table>
      </section>)}</div>
    </section>}
  </>;
}

const noFilters = { clientId: '', fieldId: '', plotId: '', campaignId: '' };
const catalogs = ['clients', 'fields', 'plots', 'campaigns'];

/**
 * The Análisis de suelo section (soil-section S1): every analysis of every plot, newest sampling first, filtered by
 * client, field, plot and campaign and searched by name, beside the soil form (a new analysis by default; "Editar" opens
 * one). Like the other CRUD screens, the list scrolls inside its panel and the form keeps its top bar.
 */
export function SoilAnalysesSection({ identity }) {
  const [refs, setRefs] = useState({ clients: [], fields: [], plots: [], campaigns: [], labs: [] });
  const [analyses, setAnalyses] = useState([]);
  const [filters, setFilters] = useState(noFilters);
  const [term, setTerm] = useState('');
  // The analysis open in the form; null shows the form of a new one.
  const [editing, setEditing] = useState(null);
  const [formKey, setFormKey] = useState(0);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [labError, setLabError] = useState('');
  const [loaded, setLoaded] = useState({ refs: false, rows: false });
  const [loading, track] = usePending();

  const loadRefs = useCallback(() => track(Promise.all([
    Promise.all(catalogs.map(key => api(key)))
      .then(lists => setRefs(current => ({ ...current, ...Object.fromEntries(catalogs.map((key, index) => [key, lists[index]])) })))
      .catch(cause => setError(cause.message)),
    api('providers?kind=laboratorio_suelos').then(labs => { setRefs(current => ({ ...current, labs })); setLabError(''); })
      .catch(cause => setLabError(cause.message)),
  ])).finally(() => setLoaded(current => ({ ...current, refs: true }))), [track]);
  const loadRows = useCallback(() => track(api('soil-analyses').then(setAnalyses).catch(cause => setError(cause.message)))
    .finally(() => setLoaded(current => ({ ...current, rows: true }))), [track]);
  useEffect(() => { loadRefs(); loadRows(); }, [loadRefs, loadRows]);
  // round-polish S9, round-density S16: the form can be pinned or hidden (editing an analysis opens it) and the list
  // shows as a list or cards.
  const panel = usePanelLayout('soil-analyses', { editing });
  const { view, setView } = useSectionLayout('soil-analyses');

  function reset() { setEditing(null); setFormKey(key => key + 1); }
  async function edit(row) {
    setError(''); setNotice('');
    try { const record = await track(api(`soil-analyses/${row.id}`)); formFocus.request(); setEditing(record); setFormKey(key => key + 1); }
    catch (cause) { setError(cause.message); }
  }
  function saved() {
    setNotice(editing ? 'Análisis de suelo actualizado.' : 'Análisis de suelo creado.');
    reset(); loadRows();
  }
  function refresh() { setError(''); setNotice(''); loadRefs(); loadRows(); }

  const rows = soilRows(analyses, refs);
  const shown = filterSoilRows(rows, filters, term);
  const choices = soilFilterOptions(refs, filters);
  const filter = (key, label, options) => <ComboField id={`bo-soil-filter-${key}`} label={label} required={false} value={filters[key]} options={options}
    none="Todos" onChange={value => setFilters(current => soilFiltersAfter(current, { [key]: value }, refs))} />;
  return <>
    <SectionHeader identity={identity} title="Análisis de suelo" count={loaded.rows ? shown.length : undefined}
      description="Los análisis de suelo de todos los lotes, del muestreo más reciente al más antiguo. El historial por parámetro de cada lote está en su ficha, en Clientes." />
    {notice && <p className="bo-notice" role="status">{notice}</p>}
    {error && <p className="bo-error" role="alert">{error}</p>}
    {labError && <p className="bo-warning" role="status">No se pudieron cargar los laboratorios: {labError}</p>}
    <Busy ready={loaded.refs && loaded.rows} busy={loading} label="Cargando análisis de suelo…" className={panel.columns}><div className="bo-stack">
      <section className="bo-list" aria-label="Listado de análisis de suelo">
        <div className="bo-section-head"><h2>Análisis</h2><div>
          <PanelShowButton panel={panel} label="Nuevo análisis" />
          {editing && panel.visible && <button type="button" onClick={() => { formFocus.request(); setNotice(''); reset(); }}>Nuevo análisis</button>}
          <button type="button" onClick={refresh}>Actualizar</button>
          <ViewToggle id="bo-view-soil-analyses" view={view} onChange={setView} /></div></div>
        {/* round-density S4e: the filters inside the list panel, so the list starts level with the form. */}
        <div className="bo-filters bo-soil-filters">
          {filter('clientId', 'Cliente', choices.clients)}
          {filter('fieldId', 'Campo', choices.fields)}
          {filter('plotId', 'Lote', choices.plots)}
          {filter('campaignId', 'Campaña', choices.campaigns)}
        </div>
        {rows.length > 0 && <div className="bo-search"><Field id="bo-soil-search" label="Buscar" hint={`${shown.length} de ${rows.length}`}>{hintId =>
          <input id="bo-soil-search" type="search" value={term} aria-describedby={hintId}
            onChange={event => setTerm(event.target.value)} />}</Field></div>}
        {!rows.length ? <p className="bo-empty">Aún no hay análisis de suelo. Carga el primero desde el formulario.</p>
          : !shown.length ? <p className="bo-empty">Ningún análisis coincide con los filtros o la búsqueda.</p>
          : <ul className={listViewClass(view, 'bo-scroll')}>{shown.map(row => <li key={row.id} className={row.id === editing?.id ? 'bo-current' : undefined}>
            <div className="bo-row"><strong>{row.plot} · {row.field} · {row.client}</strong>
              <small>{[row.campaign, `Muestreo ${displayDate(row.sampledOn)}`, row.laboratory ?? 'Sin laboratorio', row.method, count(row.results)].join(' · ')}</small></div>
            <button type="button" onClick={() => edit(row)} aria-label={`Editar análisis de suelo de ${row.plot} del ${displayDate(row.sampledOn)}`}>Editar</button>
          </li>)}</ul>}
      </section>
    </div>
      <SoilForm key={`${editing?.id ?? 'new'}-${formKey}`} plotOptions={soilPlotOptions({ ...refs, plots: pickable(refs.plots, editing?.plotId) })} record={editing}
        campaigns={refs.campaigns} labs={refs.labs} csrfToken={identity.csrfToken} onSaved={saved} onCancel={reset} canDiscard={Boolean(editing)}
        onRemoved={notice => { setNotice(notice); reset(); loadRows(); }} className="bo-soil-editor" panel={panel} />
    </Busy>
  </>;
}
