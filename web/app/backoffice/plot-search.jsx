'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.mjs';
import { formatNumber, samplingMethods, sortSoilAnalyses } from './analyses.mjs';
import { PrintLink } from './orders.jsx';
import {
  orderCandidates, ordersWithPlot, orderSearchTerm, plotAreaLabel, plotCropLines, plotSearchIndex, searchLimit, searchPlots, soilHighlights,
} from './plot-search.mjs';
import { Loading } from './records.jsx';
import { optionLabel } from './schema.mjs';
import { displayDate, laborLabel, orderLabel, orderQuery, statuses } from './work-orders.mjs';

// "Buscar lote" (odd/tasks/fit-screens-lot-search.md, S8): the field tool at /lotes. Every plot loads once with its
// field and client and the list filters on the device as the user types; a card opens the plot on the same screen, with
// a history entry, so the back button of the phone returns to the results.

const historyKey = 'plotSearch';
const soilShown = 5;
const nameOf = (rows, id) => rows.find(row => row.id === id)?.name;
const muted = text => <span className="bo-muted">{text}</span>;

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

// The plot's recent work orders: the list searched by the plot code (or name), narrowed to the client's firms and the
// plot's field, then at most orderDetailLimit details read to keep only the orders that include this plot.
async function recentOrders(entry, firms) {
  const firmIds = firms.filter(firm => firm.clientId === entry.client?.id).map(firm => firm.id);
  const summaries = await api(orderQuery({ q: orderSearchTerm(entry.plot) }));
  const candidates = orderCandidates(summaries, { firmIds, fieldId: entry.plot.fieldId });
  const details = await Promise.all(candidates.map(row => api(`work-orders/${row.id}`).catch(() => null)));
  return ordersWithPlot(details, entry.plot.id);
}

function PlotDetail({ entry, refs, onBack, navigate }) {
  const { plot, field, client } = entry;
  const heading = useRef(null);
  useEffect(() => { heading.current?.focus(); }, [plot.id]);
  const crops = useRead(`crops-${plot.id}`, () => api(`plot-crops?plotId=${encodeURIComponent(plot.id)}`));
  const soil = useRead(`soil-${plot.id}`, () => api(`soil-analyses?plotId=${encodeURIComponent(plot.id)}`));
  const orders = useRead(refs.data ? `orders-${plot.id}` : null, () => recentOrders(entry, refs.data['commercial-firms']));
  const ref = refs.data ?? { 'commercial-firms': [], campaigns: [], crops: [], 'labor-types': [], labs: [] };
  const firms = ref['commercial-firms'].filter(firm => firm.clientId === client?.id).map(firm => firm.name);
  const title = plot.code ? `${plot.code} · ${plot.name}` : plot.name;
  // Ready once the references arrived, so the names never show as "Sin referencia" first.
  const withRefs = read => refs.error ? { data: null, error: refs.error } : refs.data === undefined ? { data: undefined, error: '' } : read;

  return <article className="bo-lot-detail" aria-labelledby="bo-lot-title">
    <div className="bo-lot-detail-bar">
      <button type="button" id="bo-lot-back" className="bo-lot-back" onClick={onBack}><span aria-hidden="true">←</span> Resultados</button>
      {client && field && <button type="button" id="bo-lot-clients" className="bo-lot-clients"
        onClick={() => navigate('clients', { clientId: client.id, fieldId: field.id, plotId: plot.id })}>Ver en Clientes</button>}
    </div>
    <h1 id="bo-lot-title" ref={heading} tabIndex={-1}>{title}</h1>
    <div className="bo-lot-sections">
      <section className="bo-lot-panel bo-lot-facts" aria-labelledby="bo-lot-facts-title"><h2 id="bo-lot-facts-title">Datos del lote</h2>
        <dl>
          <div><dt>Cliente</dt><dd>{client?.name ?? muted('Sin referencia')}</dd></div>
          <div><dt>Firma</dt><dd>{refs.data === undefined ? muted('Cargando…') : firms.length ? firms.join(', ') : muted('Sin firma')}</dd></div>
          <div><dt>Campo</dt><dd>{field?.name ?? muted('Sin referencia')}</dd></div>
          <div><dt>Código</dt><dd>{plot.code || muted('Sin código')}</dd></div>
          <div><dt>Superficie</dt><dd>{plotAreaLabel(plot.areaHectares)}</dd></div>
        </dl></section>

      <Panel id="bo-lot-crops-title" title="Cultivos por campaña" read={withRefs(crops)} label="Cargando cultivos…">{rows => {
        const lines = plotCropLines(rows, ref.campaigns, ref.crops);
        return !lines.length ? <p className="bo-empty">Este lote aún no tiene cultivos cargados.</p> :
          <ul className="bo-lot-rows" id="bo-lot-crops">{lines.map(line => <li key={line.id}>
            <strong>{line.campaign} · {line.crop}</strong>
            <small>{[`${line.position}.º cultivo`, line.role, line.variety].filter(Boolean).join(' · ')}</small>
            {line.yields.length > 0 && <small>{line.yields.join(' · ')}</small>}</li>)}</ul>;
      }}</Panel>

      <Panel id="bo-lot-soil-title" title="Análisis de suelo" read={withRefs(soil)} label="Cargando análisis de suelo…">{rows => {
        const analyses = sortSoilAnalyses(rows);
        return !analyses.length ? <p className="bo-empty">Este lote aún no tiene análisis de suelo.</p> : <>
          <ul className="bo-lot-rows" id="bo-lot-soil">{analyses.slice(0, soilShown).map(row => {
            const highlights = soilHighlights(row);
            return <li key={row.id}>
              <strong>{displayDate(row.sampledOn)} · {nameOf(ref.campaigns, row.campaignId) ?? 'Sin referencia'}</strong>
              <small>{[row.laboratoryId ? nameOf(ref.labs, row.laboratoryId) ?? 'Laboratorio sin referencia' : 'Sin laboratorio',
                optionLabel(samplingMethods, row.samplingMethod)].join(' · ')}</small>
              {highlights.length > 0 && <ul className="bo-lot-chips" aria-label="Parámetros principales">
                {highlights.map(text => <li key={text}>{text}</li>)}</ul>}</li>;
          })}</ul>
          {analyses.length > soilShown && <p className="bo-list-note">Se muestran los {soilShown} más recientes de {analyses.length}. El historial completo está en Clientes.</p>}
        </>;
      }}</Panel>

      <Panel id="bo-lot-orders-title" title="Órdenes de trabajo recientes" read={withRefs(orders)} label="Cargando órdenes…">{rows =>
        !rows.length ? <p className="bo-empty">No hay órdenes recientes con este lote.</p> :
          <ul className="bo-lot-rows" id="bo-lot-orders">{rows.map(order => {
            const label = orderLabel(ref['commercial-firms'].find(firm => firm.id === order.firmId), order.number);
            const worked = order.plots.find(row => row.plotId === plot.id)?.workedAreaHectares;
            return <li key={order.id} className="bo-lot-order">
              <div><strong>{label}</strong>
                <small>{[displayDate(order.issuedOn), laborLabel(ref['labor-types'].find(labor => labor.id === order.laborTypeId)),
                  worked != null && `${formatNumber(Number(worked), 4)} ha trabajadas`].filter(Boolean).join(' · ')}</small></div>
              <span className={`bo-status bo-status-${order.status}`}>{optionLabel(statuses, order.status)}</span>
              <PrintLink id={order.id} label={`Imprimir o guardar en PDF la orden ${label}`} />
            </li>;
          })}</ul>}</Panel>
    </div>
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
  // The names the detail shows (firms, campaigns, crops, labors, soil laboratories), read once, when a plot first opens.
  const [needRefs, setNeedRefs] = useState(false);
  useEffect(() => { if (plotId) setNeedRefs(true); }, [plotId]);
  const refs = useRead(needRefs ? 'refs' : null, async () => {
    const [firms, campaigns, crops, labors, labs] = await Promise.all(['commercial-firms', 'campaigns', 'crops', 'labor-types',
      'providers?kind=laboratorio_suelos'].map(path => api(path)));
    return { 'commercial-firms': firms, campaigns, crops, 'labor-types': labors, labs };
  });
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
    <p id="bo-lot-count" className="bo-lot-count" role="status">
      {!total ? 'Aún no hay lotes cargados.' : term.trim() ? `${found.total} de ${total} lotes` : `${total} lotes`}
      {found.more && <> · Se muestran {searchLimit}: refina la búsqueda.</>}</p>
    {total > 0 && !found.total ? <p className="bo-empty">Sin lotes para “{term.trim()}”. Prueba con parte del código o del nombre.</p> :
      <ul className="bo-lot-results" id="bo-lot-results">{found.results.map(({ plot, field, client }) => <li key={plot.id}>
        <button type="button" id={`bo-lot-card-${plot.id}`} className="bo-lot-card" onClick={() => open(plot.id)}>
          <span className="bo-lot-card-title">{plot.code && <strong className="bo-lot-code">{plot.code}</strong>}<span>{plot.name}</span></span>
          <small>{[field?.name ?? 'Campo sin referencia', client?.name ?? 'Cliente sin referencia'].join(' · ')}</small>
          <span className="bo-lot-area">{plotAreaLabel(plot.areaHectares)}</span>
        </button></li>)}</ul>}
  </div>;
}
