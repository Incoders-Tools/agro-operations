'use client';

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { api, apiPage } from './api.mjs';
import { samplingMethods, sortSoilAnalyses } from './analyses.mjs';
import { nextOrderBatch, pinnedOrders, plotOrderRows, plotOrdersIdle, plotOrdersReducer, plotOrdersStatus } from './field-notebook.mjs';
import { tableViewClass, useSectionLayout, ViewToggle } from './layout-controls.jsx';
import { PrintLink } from './orders.jsx';
import { plotAreaLabel, plotCropLines, plotOrdersSection, plotSearchIndex, searchLimit, searchPlots, soilHighlights } from './plot-search.mjs';
import { Loading } from './records.jsx';
import { optionLabel } from './schema.mjs';
import { displayDate, plotOrdersQuery } from './work-orders.mjs';

// "Buscar lote" (odd/tasks/fit-screens-lot-search.md, S8): the field tool at /lotes. Every plot loads once with its
// field and client and the list filters on the device as the user types; a card opens the plot on the same screen, with
// a history entry, so the back button of the phone returns to the results.

const historyKey = 'plotSearch';
const soilShown = 5;
const nameOf = (rows, id) => rows.find(row => row.id === id)?.name;
const muted = text => <span className="bo-muted">{text}</span>;
// A detail line of a top card, cut with an ellipsis; the whole text is its tooltip.
const Small = ({ text }) => <small title={text}>{text}</small>;

/** { data, error } of one read, started again when `key` changes; data is undefined while it loads. Cuaderno de campo uses it too. */
export function useRead(key, read) {
  const [state, setState] = useState({ key: null, data: undefined, error: '' });
  const reader = useRef(read);
  reader.current = read;
  useEffect(() => {
    if (key === null) return undefined;
    let active = true;
    setState({ key, data: undefined, error: '' });
    reader.current().then(data => { if (active) setState({ key, data, error: '' }); })
      .catch(cause => { if (active) setState({ key, data: null, error: cause.message }); });
    return () => { active = false; };
  }, [key]);
  return state.key === key ? state : { key, data: undefined, error: '' };
}

// One detail panel: its loader, its error, or its content.
function Panel({ id, title, read, label, children }) {
  return <section className="bo-lot-panel" aria-labelledby={id}><h2 id={id}>{title}</h2>
    {read.error ? <p className="bo-error" role="alert">{read.error}</p> : read.data === undefined ? <Loading label={label} /> : children(read.data)}
  </section>;
}

/**
 * The plot's work orders (import-historical-orders S3): its summaries from the list filtered by plot id (newest first, at
 * most plotOrderLimit, with the total), then their details read in batches ("Ver más"), plus the details of the orders
 * "Estado actual" shows that the first batch does not read (`pinned`). Nothing is read until `enabled`. The transitions
 * live in plotOrdersReducer, so a failed list or batch always ends the loader (session-theme-fields S1). Cuaderno de
 * campo uses it too.
 */
export function usePlotOrders(plotId, enabled) {
  const [state, dispatch] = useReducer(plotOrdersReducer, plotOrdersIdle);
  const active = useRef(0);

  // A failed detail read counts as checked (null); anything else that fails ends the batch with its error.
  const readBatch = useCallback(async (candidates, checked, run) => {
    const batch = nextOrderBatch(candidates, checked);
    try {
      const details = await Promise.all(batch.map(row => api(`work-orders/${row.id}`).catch(() => null)));
      if (active.current === run) dispatch({ type: 'batch', details });
    } catch (cause) {
      if (active.current === run) dispatch({ type: 'failed', error: cause.message, batch: batch.length });
    }
  }, []);

  useEffect(() => {
    if (!enabled) return undefined;
    const run = ++active.current;
    dispatch({ type: 'start' });
    apiPage(plotOrdersQuery(plotId)).then(({ data, total }) => {
      if (active.current !== run) return undefined;
      dispatch({ type: 'candidates', candidates: data, total });
      const pinned = pinnedOrders(data);
      if (pinned.length) Promise.all(pinned.map(row => api(`work-orders/${row.id}`).catch(() => null)))
        .then(details => { if (active.current === run) dispatch({ type: 'pinned', details }); });
      return data.length ? readBatch(data, 0, run) : undefined;
    }).catch(cause => { if (active.current === run) dispatch({ type: 'failed', error: cause.message }); });
    return () => { active.current += 1; };
  }, [plotId, enabled, readBatch]);

  const more = () => {
    if (state.busy || !state.candidates) return;
    dispatch({ type: 'more' });
    readBatch(state.candidates, state.checked, active.current);
  };
  return { ...state, ...plotOrdersStatus(state), more };
}

// One cell of the order listing: one line, cut with an ellipsis, the whole text as its tooltip (round-density S2).
const Clip = ({ title, children }) => <span className="bo-lot-clip" title={title}>{children}</span>;

/**
 * round-density S2, S19: the plot's orders as a full-width listing, newest first: a table (one aligned row per order)
 * or equal-size cards, the user's choice. "Cargar más" reads the next batch of details.
 */
function PlotOrders({ plotId, orders, refs, read }) {
  const { view, setView } = useSectionLayout(plotOrdersSection);
  const orderRefs = useMemo(() => ({ firms: refs['commercial-firms'], labors: refs['labor-types'], stages: refs.stages, contractors: refs.contractors,
    inputs: refs.inputs }), [refs]);
  const rows = useMemo(() => read.data ? plotOrderRows(read.data, plotId, orderRefs) : [], [read.data, plotId, orderRefs]);
  return <section className="bo-lot-orders" aria-labelledby="bo-lot-orders-title">
    <div className="bo-lot-orders-head"><h2 id="bo-lot-orders-title">Órdenes de trabajo</h2>
      <ViewToggle id="bo-view-plot-orders" view={view} onChange={setView} label="Vista de las órdenes" /></div>
    {read.error ? <p className="bo-error" role="alert">{read.error}</p> : read.data === undefined ? <Loading label="Cargando órdenes…" />
      : !orders.total ? <p className="bo-empty">No hay órdenes de trabajo con este lote.</p> : <>
        <table className={tableViewClass(view, 'bo-table bo-lot-orders-table')} id="bo-lot-orders">
          <thead><tr><th scope="col">Nº</th><th scope="col">Fecha</th><th scope="col">Labor</th><th scope="col">Etapa</th><th scope="col">Contratista</th>
            <th scope="col">Superficie</th><th scope="col">Insumos</th><th scope="col">Estado</th><th scope="col"><span className="bo-sr">Imprimir</span></th></tr></thead>
          <tbody>{rows.map(row => <tr key={row.id}>
            {/* The number first and bold; the firm after it, muted, the only part cut with an ellipsis. */}
            <td data-label="Nº"><span className="bo-lot-number" title={row.numberTitle}><strong>{row.number}</strong>
              {row.firm && <span className="bo-lot-firm"> · {row.firm}</span>}</span></td>
            <td data-label="Fecha"><Clip>{row.date}</Clip></td>
            <td data-label="Labor"><Clip title={row.labor}>{row.labor}</Clip></td>
            <td data-label="Etapa"><Clip title={row.stage}>{row.stage}</Clip></td>
            <td data-label="Contratista"><Clip title={row.contractor}>{row.contractor}</Clip></td>
            <td data-label="Superficie"><Clip>{row.worked}</Clip></td>
            <td data-label="Insumos"><Clip title={row.inputsTitle}>{row.inputs}</Clip></td>
            <td data-label="Estado"><span className="bo-lot-pills"><span className={row.pill.className}>{row.pill.label}</span></span></td>
            <td data-label="" className="bo-lot-print"><PrintLink id={row.id} label={`Imprimir o guardar en PDF la orden ${row.title}`} /></td>
          </tr>)}</tbody>
        </table>
        <div className="bo-lot-more" id="bo-lot-more">
          <p className="bo-list-note" role="status">Se muestran {rows.length} de {orders.total} órdenes, de la más nueva a la más antigua.
            {orders.failed > 0 && ` No se pudieron leer ${orders.failed}.`}</p>
          {orders.unchecked > 0 && <button type="button" id="bo-lot-orders-more" disabled={orders.busy} onClick={orders.more}>
            {orders.busy ? 'Cargando…' : 'Cargar más'}</button>}
          {orders.unchecked === 0 && orders.total > orders.candidates.length && <p className="bo-list-note">
            Las {orders.total - orders.candidates.length} órdenes más antiguas están en Órdenes de trabajo.</p>}
        </div></>}
  </section>;
}

function PlotDetail({ entry, refs, onBack, navigate }) {
  const { plot, field, client } = entry;
  const heading = useRef(null);
  useEffect(() => { heading.current?.focus(); }, [plot.id]);
  const crops = useRead(`crops-${plot.id}`, () => api(`plot-crops?plotId=${encodeURIComponent(plot.id)}`));
  const soil = useRead(`soil-${plot.id}`, () => api(`soil-analyses?plotId=${encodeURIComponent(plot.id)}`));
  const orders = usePlotOrders(plot.id, refs.data !== undefined && !refs.error);
  const ref = refs.data ?? { 'commercial-firms': [], campaigns: [], crops: [], 'labor-types': [], labs: [], stages: [], contractors: [], inputs: [] };
  const firms = ref['commercial-firms'].filter(firm => firm.clientId === client?.id).map(firm => firm.name);
  const title = plot.code ? `${plot.code} · ${plot.name}` : plot.name;
  // Each value is one line cut with an ellipsis, never broken inside a word; its tooltip is the whole text.
  const clientName = client?.name ?? 'Sin referencia';
  const firmsText = refs.data === undefined ? 'Cargando…' : firms.length ? firms.join(', ') : 'Sin firma';
  const fieldName = field?.name ?? 'Sin referencia';
  const codeText = plot.code || 'Sin código';
  const areaText = plotAreaLabel(plot.areaHectares);
  // Ready once the references arrived, so the names never show as "Sin referencia" first.
  const withRefs = read => refs.error ? { data: null, error: refs.error } : refs.data === undefined ? { data: undefined, error: '' } : read;

  return <article className="bo-lot-detail" aria-labelledby="bo-lot-title">
    <div className="bo-lot-detail-bar">
      <button type="button" id="bo-lot-back" className="bo-lot-back" onClick={onBack}><span aria-hidden="true">←</span> Resultados</button>
      {client && field && <button type="button" id="bo-lot-clients" className="bo-lot-clients"
        onClick={() => navigate('clients', { clientId: client.id, fieldId: field.id, plotId: plot.id })}>Ver en Clientes</button>}
    </div>
    <h1 id="bo-lot-title" ref={heading} tabIndex={-1}>{title}</h1>
    {/* round-density S2: data, crops and soil as one row of compact cards; the orders fill the width below them. */}
    <div className="bo-lot-sections bo-lot-top">
      <section className="bo-lot-panel bo-lot-facts" aria-labelledby="bo-lot-facts-title"><h2 id="bo-lot-facts-title">Datos del lote</h2>
        <dl>
          <div><dt>Cliente</dt><dd title={clientName}>{client?.name ?? muted(clientName)}</dd></div>
          <div><dt>Firma</dt><dd title={firmsText}>{firms.length && refs.data !== undefined ? firmsText : muted(firmsText)}</dd></div>
          <div><dt>Campo</dt><dd title={fieldName}>{field?.name ?? muted(fieldName)}</dd></div>
          <div><dt>Código</dt><dd title={codeText}>{plot.code || muted(codeText)}</dd></div>
          <div><dt>Superficie</dt><dd title={areaText}>{areaText}</dd></div>
        </dl></section>

      <Panel id="bo-lot-crops-title" title="Cultivos por campaña" read={withRefs(crops)} label="Cargando cultivos…">{rows => {
        const lines = plotCropLines(rows, ref.campaigns, ref.crops);
        return !lines.length ? <p className="bo-empty">Este lote aún no tiene cultivos cargados.</p> :
          <ul className="bo-lot-rows" id="bo-lot-crops">{lines.map(line => <li key={line.id}>
            <strong title={`${line.campaign} · ${line.crop}`}>{line.campaign} · {line.crop}</strong>
            <Small text={[`${line.position}.º cultivo`, line.role, line.variety].filter(Boolean).join(' · ')} />
            {line.yields.length > 0 && <Small text={line.yields.join(' · ')} />}</li>)}</ul>;
      }}</Panel>

      <Panel id="bo-lot-soil-title" title="Análisis de suelo" read={withRefs(soil)} label="Cargando análisis de suelo…">{rows => {
        const analyses = sortSoilAnalyses(rows);
        return !analyses.length ? <p className="bo-empty">Este lote aún no tiene análisis de suelo.</p> : <>
          <ul className="bo-lot-rows" id="bo-lot-soil">{analyses.slice(0, soilShown).map(row => {
            const highlights = soilHighlights(row);
            const when = `${displayDate(row.sampledOn)} · ${nameOf(ref.campaigns, row.campaignId) ?? 'Sin referencia'}`;
            return <li key={row.id}>
              <strong title={when}>{when}</strong>
              <Small text={[row.laboratoryId ? nameOf(ref.labs, row.laboratoryId) ?? 'Laboratorio sin referencia' : 'Sin laboratorio',
                optionLabel(samplingMethods, row.samplingMethod)].join(' · ')} />
              {highlights.length > 0 && <ul className="bo-lot-chips" aria-label="Parámetros principales">
                {highlights.map(text => <li key={text}>{text}</li>)}</ul>}</li>;
          })}</ul>
          {analyses.length > soilShown && <p className="bo-list-note">Se muestran los {soilShown} más recientes de {analyses.length}. El historial completo está en Clientes.</p>}
        </>;
      }}</Panel>
    </div>
    <PlotOrders plotId={plot.id} orders={orders} refs={ref}
      read={withRefs(orders.error ? { data: null, error: orders.error } : orders.settled ? { data: orders.details, error: '' } : { data: undefined, error: '' })} />
  </article>;
}

export default function PlotSearchSection({ navigate }) {
  const [term, setTerm] = useState('');
  // The open plot follows the history entry, so the browser's back button closes it (and a reload keeps it).
  const [plotId, setPlotId] = useState(null);
  const lastOpened = useRef(null);
  const base = useRead('base', async () => {
    const [clients, fields, plots] = await Promise.all([api('clients'), api('fields'), api('plots')]);
    return { clients, fields, plots };
  });
  // The names the detail shows (firms, campaigns, crops, labors, soil laboratories, and the stages, contractors and inputs
  // of the orders), read once, when a plot first opens.
  const [needRefs, setNeedRefs] = useState(false);
  useEffect(() => { if (plotId) setNeedRefs(true); }, [plotId]);
  const refs = useRead(needRefs ? 'refs' : null, async () => {
    const [firms, campaigns, crops, labors, labs, stages, contractors, inputs] = await Promise.all(['commercial-firms', 'campaigns', 'crops',
      'labor-types', 'providers?kind=laboratorio_suelos', 'stages', 'contractors', 'inputs'].map(path => api(path)));
    return { 'commercial-firms': firms, campaigns, crops, 'labor-types': labors, labs, stages, contractors, inputs };
  });
  // round-density S16: the results show as cards (the default) or as one row per plot.
  const { view, setView } = useSectionLayout('plot-search', { view: 'cards' });
  const index = useMemo(() => base.data ? plotSearchIndex(base.data) : [], [base.data]);
  const found = useMemo(() => searchPlots(index, term), [index, term]);
  const entry = plotId ? index.find(item => item.plot.id === plotId) : null;

  useEffect(() => {
    setPlotId(window.history.state?.[historyKey] ?? null);
    const onPop = event => setPlotId(event.state?.[historyKey] ?? null);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  // Back on the results, the focus returns to the card that was open.
  useEffect(() => {
    if (plotId || !lastOpened.current) return;
    document.getElementById(`bo-lot-card-${lastOpened.current}`)?.focus();
  }, [plotId]);

  function open(id) {
    lastOpened.current = id;
    window.history.pushState({ ...window.history.state, [historyKey]: id }, '');
    setPlotId(id);
    window.scrollTo?.(0, 0);
  }
  function back() {
    if (window.history.state?.[historyKey]) window.history.back();
    else setPlotId(null);
  }
  // Leaving for Clientes drops the open plot from this history entry, so going back later does not reopen it.
  function toClients(key, params) {
    const { [historyKey]: _, ...state } = window.history.state ?? {};
    window.history.replaceState(state, '');
    navigate(key, params);
  }

  if (base.error) return <><header className="bo-lot-head"><h1>Buscar lote</h1></header><p className="bo-error" role="alert">{base.error}</p></>;
  if (base.data === undefined) return <><header className="bo-lot-head"><h1>Buscar lote</h1></header><Loading label="Cargando lotes…" /></>;
  if (entry) return <PlotDetail key={entry.plot.id} entry={entry} refs={refs} onBack={back} navigate={toClients} />;

  const total = index.length;
  return <div className="bo-lot-search">
    <header className="bo-lot-head"><h1>Buscar lote</h1>
      <p>Busca por código, lote, campo o cliente. Toca un lote para ver sus cultivos, análisis y órdenes.</p></header>
    <div className="bo-lot-query">
      <label htmlFor="bo-lot-search" className="bo-sr">Buscar lote</label>
      <input id="bo-lot-search" type="search" inputMode="search" enterKeyHint="search" autoComplete="off" spellCheck={false} autoFocus
        placeholder="Código, lote, campo o cliente" value={term} onChange={event => setTerm(event.target.value)} aria-describedby="bo-lot-count" />
    </div>
    <div className="bo-lot-bar">
      <p id="bo-lot-count" className="bo-lot-count" role="status">
        {!total ? 'Aún no hay lotes cargados.' : term.trim() ? `${found.total} de ${total} lotes` : `${total} lotes`}
        {found.more && <> · Se muestran {searchLimit}: refina la búsqueda.</>}</p>
      <ViewToggle id="bo-view-plot-search" view={view} onChange={setView} />
    </div>
    {total > 0 && !found.total ? <p className="bo-empty">Sin lotes para “{term.trim()}”. Prueba con parte del código o del nombre.</p> :
      // round-density S1: every card has the same size; a long code, name or "field · client" ends in an ellipsis and
      // reads whole as its tooltip.
      <ul className={view === 'list' ? 'bo-lot-results bo-lot-list' : 'bo-lot-results'} id="bo-lot-results">{found.results.map(({ plot, field, client }) => {
        const place = [field?.name ?? 'Campo sin referencia', client?.name ?? 'Cliente sin referencia'].join(' · ');
        return <li key={plot.id}>
          <button type="button" id={`bo-lot-card-${plot.id}`} className="bo-lot-card" onClick={() => open(plot.id)}>
            <span className="bo-lot-card-title" title={[plot.code, plot.name].filter(Boolean).join(' · ')}>
              {plot.code && <strong className="bo-lot-code">{plot.code}</strong>}<span>{plot.name}</span></span>
            <small title={place}>{place}</small>
            <span className="bo-lot-area">{plotAreaLabel(plot.areaHectares)}</span>
          </button></li>;
      })}</ul>}
  </div>;
}
