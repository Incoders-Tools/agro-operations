'use client';

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ThemeToggle, UserMenu } from './account.jsx';
import { api } from './api.mjs';
import {
  breakParts, currentState, entryTypes, importedRotations, nextOrderBatch, notebookTimeline, orderStatusSummary, plotIdFromSearch, plotStamp,
  searchWithPlot, unverifiedLabel,
} from './field-notebook.mjs';
import { HelpButton, HelpPanel } from './help-panel.jsx';
import { Icon } from './icons.jsx';
import { PrintLink } from './orders.jsx';
import { orderCandidates, orderSearchTerm, plotAreaLabel, plotSearchIndex, searchLimit, searchPlots, soilHighlights } from './plot-search.mjs';
import { useRead } from './plot-search.jsx';
import { Loading } from './records.jsx';
import { orderQuery } from './work-orders.mjs';

// "Cuaderno de campo" (odd/tasks/field-notebook.md, S1-S4): the plot notebook at /cuaderno. An index of every plot with
// the search of Buscar lote, and the plot page: hero, current state and one history. The open plot lives in the URL
// (?lote=<plotId>), so a link opens it and the browser's back button returns from it to the index.
// odd/tasks/notebook-look-mobile-shell.md S2: the page has the local notebook's look (preview.jsx) on its own full page,
// FieldNotebookApp, with a dark top bar instead of the backoffice shell.

const historyKey = 'fieldNotebook';
const typeLabel = Object.fromEntries(entryTypes.map(type => [type.key, type.label]));
const emptyHistory = {
  all: 'Este lote aún no tiene historial.',
  order: 'No hay órdenes de trabajo con este lote.',
  crop: 'Este lote aún no tiene cultivos cargados.',
  soil: 'Este lote aún no tiene análisis de suelo.',
  rotation: 'La planilla importada no trae rotaciones para este lote.',
};

const locationWith = plotId => `${window.location.pathname}${searchWithPlot(window.location.search, plotId)}${window.location.hash}`;

/** A name that wraps at its spaces and after its underscores, hyphens and slashes, never inside a word (S3). */
function Breakable({ text }) {
  const parts = breakParts(text);
  return parts.map((part, n) => <Fragment key={n}>{part}{n < parts.length - 1 && <wbr />}</Fragment>);
}

/** The references every plot page uses, read once when the first plot opens. */
async function readRefs() {
  const paths = ['commercial-firms', 'campaigns', 'crops', 'labor-types', 'stages', 'contractors', 'inputs', 'providers?kind=laboratorio_suelos'];
  const [firms, campaigns, crops, labors, stages, contractors, inputs, labs] = await Promise.all(paths.map(path => api(path)));
  return { firms, campaigns, crops, labors, stages, contractors, inputs, labs };
}

/**
 * The plot's work orders: the list searched by the plot code (or name), narrowed to the client's firms and the plot's
 * field, then their details read in batches ("Ver más"); only the details that include the plot reach the history.
 */
function usePlotOrders(entry, firms) {
  const [state, setState] = useState({ candidates: undefined, details: [], checked: 0, busy: false, error: '' });
  const active = useRef(0);
  const plotId = entry.plot.id;

  const readBatch = useCallback(async (candidates, checked, run) => {
    const batch = nextOrderBatch(candidates, checked);
    const details = await Promise.all(batch.map(row => api(`work-orders/${row.id}`).catch(() => null)));
    if (active.current !== run) return;
    setState(current => ({ ...current, details: [...current.details, ...details.filter(Boolean)], checked: checked + batch.length, busy: false }));
  }, []);

  useEffect(() => {
    if (!firms) return undefined;
    const run = ++active.current;
    setState({ candidates: undefined, details: [], checked: 0, busy: true, error: '' });
    const firmIds = firms.filter(firm => firm.clientId === entry.client?.id).map(firm => firm.id);
    api(orderQuery({ q: orderSearchTerm(entry.plot) })).then(summaries => {
      if (active.current !== run) return undefined;
      const candidates = orderCandidates(summaries, { firmIds, fieldId: entry.plot.fieldId }, Infinity);
      setState(current => ({ ...current, candidates }));
      return readBatch(candidates, 0, run);
    }).catch(cause => { if (active.current === run) setState(current => ({ ...current, busy: false, error: cause.message })); });
    return () => { active.current += 1; };
  }, [plotId, firms, entry, readBatch]);

  const more = () => {
    if (state.busy || !state.candidates) return;
    const run = active.current;
    setState(current => ({ ...current, busy: true }));
    readBatch(state.candidates, state.checked, run).catch(cause => {
      if (active.current === run) setState(current => ({ ...current, busy: false, error: cause.message }));
    });
  };
  return { ...state, more };
}

// One card under the order paper: its title and its content, a loader while its data arrives.
function StateCard({ id, title, ready, label, children }) {
  return <section className="bo-nb-state-card" aria-labelledby={id}><h4 id={id}>{title}</h4>{ready ? children : <Loading label={label} />}</section>;
}

// The products of an order with their dose per hectare, the total in this plot and, when it has several plots, in the order.
function ProductList({ entry }) {
  if (!entry.products.length) return <p className="bo-nb-entry-meta">Sin productos.</p>;
  return <ul className="bo-nb-products" aria-label={`Productos de la orden ${entry.title}`}>{entry.products.map(product => <li key={product.id}>
    <strong><Breakable text={product.name} /></strong>
    <span>{product.dose}{product.total && <> · {product.total} en este lote</>}{entry.plotCount > 1 && <> · {product.orderTotal} en la orden</>}</span>
  </li>)}</ul>;
}

function OrderEntry({ entry }) {
  return <>
    <div className="bo-nb-entry-main">
      <p className="bo-nb-entry-title"><strong>{entry.title}</strong> <span className={`bo-status bo-status-${entry.status}`}>{entry.statusLabel}</span></p>
      <p className="bo-nb-entry-meta">{[entry.labor, entry.stage, entry.contractor].filter(Boolean).join(' · ')}</p>
      {entry.worked && <p className="bo-nb-entry-meta">{entry.worked} trabajadas en este lote{entry.plotCount > 1 && ` (la orden tiene ${entry.plotCount} lotes)`}</p>}
      <PrintLink id={entry.id} label={`Imprimir o guardar en PDF la orden ${entry.title}`} />
    </div>
    <ProductList entry={entry} />
  </>;
}

function HistoryEntry({ entry }) {
  const when = entry.type === 'order' || entry.type === 'soil' ? entry.date : entry.season;
  return <li className={`bo-nb-entry bo-nb-entry-${entry.type}`} data-type={entry.type}>
    <p className="bo-nb-entry-head"><span className="bo-nb-tag">{typeLabel[entry.type]}</span><span className="bo-nb-when">{when}</span>
      {entry.type === 'rotation' && !entry.verified && <span className="bo-nb-unverified">{unverifiedLabel}</span>}</p>
    {entry.type === 'order' && <OrderEntry entry={entry} />}
    {entry.type === 'crop' && <div className="bo-nb-entry-main">
      <p className="bo-nb-entry-title"><strong><Breakable text={entry.title} /></strong></p>
      <p className="bo-nb-entry-meta">{entry.details.join(' · ')}</p>
      {entry.yields.length > 0 && <p className="bo-nb-entry-meta">{entry.yields.join(' · ')}</p>}</div>}
    {entry.type === 'soil' && <div className="bo-nb-entry-main">
      <p className="bo-nb-entry-title"><strong><Breakable text={entry.title} /></strong></p>
      <p className="bo-nb-entry-meta">{[entry.season, entry.method].filter(Boolean).join(' · ')}</p>
      {entry.results.length > 0 ? <ul className="bo-lot-chips" aria-label="Resultados">{entry.results.map((result, n) => <li key={n}>{result}</li>)}</ul>
        : <p className="bo-nb-entry-meta">Sin resultados cargados.</p>}</div>}
    {entry.type === 'rotation' && <div className="bo-nb-entry-main">
      <p className="bo-nb-entry-title"><strong><Breakable text={entry.title} /></strong></p>
      <p className="bo-nb-entry-meta">{['Texto de la planilla', entry.source && `fila ${entry.source}`].filter(Boolean).join(' · ')}</p></div>}
  </li>;
}

// "02 / Órdenes": the newest issued order as the order paper of the local notebook, with its print link.
function OrderPaper({ entry, ready, empty }) {
  return <div className="bo-nb-paper" id="bo-nb-paper">
    {!ready ? <Loading label="Cargando órdenes…" /> : !entry ? <p className="bo-nb-none">{empty}</p> : <>
      <p className="bo-nb-paper-stamp">{entry.statusLabel} · {entry.date}</p>
      <p className="bo-nb-paper-title"><Breakable text={entry.title} /></p>
      <p className="bo-nb-paper-meta">{[entry.labor, entry.stage].filter(Boolean).join(' · ')}</p>
      <p className="bo-nb-paper-meta">Contratista: <Breakable text={entry.contractor} />{entry.worked && <> · {entry.worked} en este lote</>}</p>
      <ProductList entry={entry} />
      <PrintLink id={entry.id} label={`Imprimir o guardar en PDF la orden ${entry.title}`} />
    </>}
  </div>;
}

const backButton = onBack => <div className="bo-nb-page-bar">
  <button type="button" id="bo-nb-back" className="bo-nb-back" onClick={onBack}><span aria-hidden="true">←</span> Índice de lotes</button></div>;

function PlotPage({ entry, refs, imports, onBack, focusOnOpen }) {
  const { plot, field, client } = entry;
  const heading = useRef(null);
  const [filter, setFilter] = useState('all');
  useEffect(() => { if (focusOnOpen.current) heading.current?.focus(); focusOnOpen.current = false; }, [plot.id, focusOnOpen]);
  const crops = useRead(`nb-crops-${plot.id}`, () => api(`plot-crops?plotId=${encodeURIComponent(plot.id)}`));
  const soil = useRead(`nb-soil-${plot.id}`, () => api(`soil-analyses?plotId=${encodeURIComponent(plot.id)}`));
  const orders = usePlotOrders(entry, refs.data?.firms);
  const ref = useMemo(() => refs.data ?? {}, [refs.data]);
  const rotations = useMemo(() => importedRotations(imports.data, plot.id), [imports.data, plot.id]);
  const firms = (ref.firms ?? []).filter(firm => firm.clientId === client?.id).map(firm => firm.name);

  const timeline = useMemo(() => notebookTimeline({ plotId: plot.id, orders: orders.details, plotCrops: crops.data ?? [], soilAnalyses: soil.data ?? [],
    rotations, refs: ref }), [plot.id, orders.details, crops.data, soil.data, rotations, ref]);
  const now = currentState({ plotId: plot.id, plotCrops: crops.data ?? [], campaigns: ref.campaigns, crops: ref.crops, rotations,
    orders: orders.details, soilAnalyses: soil.data ?? [] });
  const byEntryId = new Map(timeline.map(item => [item.id, item]));
  const refsReady = refs.data !== undefined;
  // Without the catalogs the orders cannot be narrowed to the client, so they never load: the cards say so.
  const refsFailed = Boolean(refs.error);
  const ordersReady = orders.candidates !== undefined && (orders.checked > 0 || !orders.busy);
  const ordersSettled = ordersReady || Boolean(orders.error) || refsFailed;
  const noOrders = orders.error || refsFailed;
  const unchecked = orders.candidates ? orders.candidates.length - orders.checked : 0;
  const cropReady = (refsReady || refsFailed) && (crops.data !== undefined || Boolean(crops.error)) && (imports.data !== undefined || Boolean(imports.error));

  // Each source of the history: whether it is still loading, and its error.
  const sources = [
    { key: 'order', label: 'Cargando órdenes de trabajo…', loading: refsReady && !ordersReady && !orders.error, error: orders.error },
    { key: 'crop', label: 'Cargando cultivos…', loading: crops.data === undefined && !crops.error, error: crops.error },
    { key: 'soil', label: 'Cargando análisis de suelo…', loading: soil.data === undefined && !soil.error, error: soil.error },
    { key: 'rotation', label: 'Cargando la planilla importada…', loading: imports.data === undefined && !imports.error, error: imports.error },
  ];
  const shown = filter === 'all' ? timeline : timeline.filter(item => item.type === filter);
  const pendingSources = sources.filter(source => (filter === 'all' || filter === source.key) && (source.loading || (source.key === 'order' && !refsReady && !refs.error)));
  const errors = [...(refs.error ? [`No se pudieron cargar los catálogos: ${refs.error}`] : []),
    ...sources.filter(source => source.error && (filter === 'all' || filter === source.key)).map(source => `${typeLabel[source.key]}: ${source.error}`)];
  const count = key => timeline.filter(item => item.type === key).length;
  const orderNote = unchecked > 0 ? ` Se revisaron ${orders.checked} de ${orders.candidates.length} órdenes posibles.` : '';

  const lastDone = now.lastDone && byEntryId.get(now.lastDone.id);
  const [current, ...otherPending] = now.pending.map(order => byEntryId.get(order.id));
  const stamp = plotStamp({ crop: now.crop, latestOrder: ordersSettled ? timeline.find(item => item.type === 'order') : null });
  const status = !ordersSettled ? 'Cargando…' : noOrders ? 'Sin datos de órdenes'
    : orderStatusSummary({ pending: now.pending.length, lastDone: lastDone?.date ?? null });

  return <article className="bo-nb-page" aria-labelledby="bo-nb-title">
    {backButton(onBack)}
    <div className="bo-nb-detail-top">
      <p className="bo-nb-eyebrow">Ficha de lote{plot.code && <> — <Breakable text={plot.code} /></>}</p>
      <p className="bo-nb-folio">Cuaderno / {stamp.campaign ?? 'sin campaña'}</p>
    </div>
    <div className="bo-nb-hero">
      <div className="bo-nb-hero-text">
        <p className="bo-nb-overline"><Breakable text={client?.name ?? 'Cliente sin referencia'} /><span aria-hidden="true"> / </span>
          <Breakable text={field?.name ?? 'Campo sin referencia'} /></p>
        <h2 id="bo-nb-title" ref={heading} tabIndex={-1}><Breakable text={plot.name} /></h2>
        <p className="bo-nb-hero-code">{plot.code ? <>Código <Breakable text={plot.code} /></> : 'Sin código'}
          <span aria-hidden="true"> · </span>{!refsReady && !refsFailed ? 'Firma: cargando…' : firms.length ? <>Firma: <Breakable text={firms.join(', ')} /></> : 'Sin firma'}</p>
      </div>
      <p className="bo-nb-stamp" id="bo-nb-stamp">
        {!cropReady ? <span aria-hidden="true">✳</span> : <>
          <span className="bo-nb-stamp-label">{stamp.campaign ? 'Campaña' : 'Sin campaña'}</span>
          {stamp.campaign && <span className="bo-nb-stamp-campaign">{stamp.campaign}</span>}
          {stamp.note && <span className="bo-nb-stamp-note">{stamp.note}</span>}
          <span aria-hidden="true">✳</span></>}
      </p>
    </div>
    <dl className="bo-nb-facts" id="bo-nb-facts">
      <div><dt>Cultivo actual</dt><dd>{!cropReady ? 'Cargando…' : !now.crop ? 'Sin cultivo cargado' : <>
        <Breakable text={now.crop.crops.join(' / ')} />
        <small>{[now.crop.season, ...now.crop.details].join(' · ')}</small>
        {now.crop.source === 'imported' && <span className="bo-nb-unverified">{now.crop.verified ? 'Importado' : unverifiedLabel}</span>}</>}</dd></div>
      <div><dt>Superficie</dt><dd>{plotAreaLabel(plot.areaHectares)}</dd></div>
      <div><dt>Estado</dt><dd>{status}</dd></div>
    </dl>

    <div className="bo-nb-sections">
      <section className="bo-nb-block bo-nb-history" aria-labelledby="bo-nb-history-title">
        <div className="bo-nb-heading"><p className="bo-nb-eyebrow">01 / Bitácora</p><h3 id="bo-nb-history-title">Historial</h3></div>
        <div className="bo-nb-chips" role="group" aria-label="Filtrar el historial por tipo">
          {[{ key: 'all', plural: 'Todo' }, ...entryTypes].map(type => <button key={type.key} type="button" id={`bo-nb-chip-${type.key}`} className="bo-nb-chip"
            aria-pressed={filter === type.key} onClick={() => setFilter(type.key)}>
            {type.plural} <span className="bo-nb-chip-count">{type.key === 'all' ? timeline.length : count(type.key)}</span></button>)}
        </div>
        {errors.map(message => <p key={message} className="bo-error" role="alert">{message}</p>)}
        {pendingSources.map(source => <Loading key={source.key} label={source.label} />)}
        {shown.length ? <ol className="bo-nb-timeline" id="bo-nb-timeline">{shown.map(item => <HistoryEntry key={`${item.type}:${item.id}`} entry={item} />)}</ol>
          : !pendingSources.length && <p className="bo-empty">{emptyHistory[filter]}{(filter === 'all' || filter === 'order') && orderNote}</p>}
        {(filter === 'all' || filter === 'order') && unchecked > 0 && <div className="bo-nb-more">
          <p className="bo-list-note">Se revisaron {orders.checked} de {orders.candidates.length} órdenes que pueden incluir este lote.</p>
          <button type="button" id="bo-nb-more" disabled={orders.busy} onClick={orders.more}>{orders.busy ? 'Cargando…' : 'Ver más'}</button>
        </div>}
      </section>

      <section className="bo-nb-block bo-nb-orders" aria-labelledby="bo-nb-orders-title">
        <div className="bo-nb-heading"><p className="bo-nb-eyebrow">02 / Órdenes</p><h3 id="bo-nb-orders-title">Orden vigente</h3></div>
        <OrderPaper entry={current} ready={ordersSettled}
          empty={noOrders ? 'Sin datos de órdenes.' : `No hay órdenes emitidas pendientes.${orderNote}`} />
        <div className="bo-nb-state" id="bo-nb-state">
          {otherPending.length > 0 && <StateCard id="bo-nb-state-pending" title="Otras órdenes emitidas" ready label="">
            <ul className="bo-nb-state-list">{otherPending.map(pending => <li key={pending.id}>{pending.date} · {pending.title} · {pending.labor}</li>)}</ul>
          </StateCard>}
          <StateCard id="bo-nb-state-done" title="Última orden realizada" ready={ordersSettled} label="Cargando órdenes…">
            {!lastDone ? <p className="bo-nb-none">{noOrders ? 'Sin datos de órdenes.' : `Sin órdenes realizadas.${orderNote}`}</p> : <>
              <p className="bo-nb-state-value">{lastDone.date}</p>
              <p className="bo-nb-entry-meta">{lastDone.title} · {lastDone.labor}</p>
              {lastDone.products.length > 0 && <p className="bo-nb-entry-meta">{lastDone.products.map(product => product.name).join(', ')}</p>}</>}
          </StateCard>
          <StateCard id="bo-nb-state-soil" title="Último análisis de suelo" ready={(refsReady || refsFailed) && (soil.data !== undefined || Boolean(soil.error))} label="Cargando análisis…">
            {!now.soil ? <p className="bo-nb-none">{soil.error ? 'Sin datos de análisis.' : 'Sin análisis de suelo.'}</p> : (() => {
              const latest = byEntryId.get(now.soil.id);
              const highlights = soilHighlights(now.soil);
              return <>
                <p className="bo-nb-state-value">{latest.date}</p>
                <p className="bo-nb-entry-meta">{[latest.title, latest.method].join(' · ')}</p>
                {highlights.length > 0 && <ul className="bo-lot-chips" aria-label="Parámetros principales">{highlights.map((text, n) => <li key={n}>{text}</li>)}</ul>}</>;
            })()}
          </StateCard>
        </div>
      </section>
    </div>
  </article>;
}

export default function FieldNotebookSection() {
  const [term, setTerm] = useState('');
  // The open plot follows the URL (?lote=), set on mount and on every back or forward step.
  const [plotId, setPlotId] = useState(null);
  const focusOnOpen = useRef(false);
  const lastOpened = useRef(null);
  const base = useRead('nb-base', async () => {
    const [clients, fields, plots] = await Promise.all([api('clients'), api('fields'), api('plots')]);
    return { clients, fields, plots };
  });
  // The references and the import records, read once, when a plot first opens.
  const [needRefs, setNeedRefs] = useState(false);
  useEffect(() => { if (plotId) setNeedRefs(true); }, [plotId]);
  const refs = useRead(needRefs ? 'nb-refs' : null, readRefs);
  const imports = useRead(needRefs ? 'nb-imports' : null, () => api('import-records'));
  const index = useMemo(() => base.data ? plotSearchIndex(base.data) : [], [base.data]);
  const found = useMemo(() => searchPlots(index, term), [index, term]);
  const entry = plotId ? index.find(item => item.plot.id === plotId) : null;

  useEffect(() => {
    setPlotId(plotIdFromSearch(window.location.search));
    const onPop = () => setPlotId(plotIdFromSearch(window.location.search));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  // Back on the index, the focus returns to the plot that was open.
  useEffect(() => {
    if (plotId || !lastOpened.current) return;
    document.getElementById(`bo-nb-item-${lastOpened.current}`)?.focus();
  }, [plotId]);

  // From the index a plot opens on a new history entry; from another plot it replaces the open one, so back returns
  // to the index in one step.
  function open(id) {
    if (id === plotId) return;
    lastOpened.current = id;
    focusOnOpen.current = true;
    const current = window.history.state ?? {};
    if (plotId) window.history.replaceState(current, '', locationWith(id));
    else window.history.pushState({ ...current, [historyKey]: { fromIndex: true } }, '', locationWith(id));
    setPlotId(id);
    window.scrollTo?.(0, 0);
  }
  // Opened from the index: the browser goes back to it. Opened by a link: the index replaces the plot.
  function back() {
    lastOpened.current = plotId;
    if (window.history.state?.[historyKey]?.fromIndex) { window.history.back(); return; }
    const { [historyKey]: _, ...state } = window.history.state ?? {};
    window.history.replaceState(state, '', locationWith(null));
    setPlotId(null);
  }

  const total = index.length;
  return <div className={plotId ? 'bo-nb bo-nb-open' : 'bo-nb'}>
    <aside className="bo-nb-index" aria-label="Índice de lotes">
      <div className="bo-nb-index-head">
        <p className="bo-nb-eyebrow">Explorar</p>
        <h1>Lotes{base.data !== undefined && !base.error && <sup className="bo-nb-total">{String(total).padStart(2, '0')}</sup>}</h1>
        <p>El estado actual y el historial de cada lote.</p>
      </div>
      <div className="bo-nb-query">
        <label htmlFor="bo-nb-search">Buscar lote</label>
        <div className="bo-nb-search"><span aria-hidden="true">⌕</span>
          <input id="bo-nb-search" type="search" inputMode="search" enterKeyHint="search" autoComplete="off" spellCheck={false}
            placeholder="Código, lote, campo o cliente" value={term} onChange={event => setTerm(event.target.value)} aria-describedby="bo-nb-count" /></div>
      </div>
      {base.error ? <p className="bo-error" role="alert">{base.error}</p> : base.data === undefined ? <Loading label="Cargando lotes…" /> : <>
        <p id="bo-nb-count" className="bo-lot-count" role="status">
          {!total ? 'Aún no hay lotes cargados.' : term.trim() ? `${found.total} de ${total} lotes` : `${total} lotes`}
          {found.more && <> · Se muestran {searchLimit}: refina la búsqueda.</>}</p>
        {total > 0 && !found.total ? <p className="bo-empty">Sin lotes para “{term.trim()}”. Prueba con parte del código o del nombre.</p> :
          <nav aria-label="Lotes"><ul className="bo-nb-list" id="bo-nb-list">{found.results.map(({ plot, field, client }) => <li key={plot.id}>
            <button type="button" id={`bo-nb-item-${plot.id}`} className="bo-nb-item" aria-current={plot.id === plotId ? 'page' : undefined}
              onClick={() => open(plot.id)}>
              <span className="bo-nb-item-code">{plot.code ? <Breakable text={plot.code} /> : '—'}</span>
              <span className="bo-nb-item-name"><strong><Breakable text={plot.name} /></strong>
                <small><Breakable text={field?.name ?? 'Campo sin referencia'} /> · <Breakable text={client?.name ?? 'Cliente sin referencia'} /></small></span>
              <span className="bo-nb-item-arrow" aria-hidden="true">↗</span>
            </button></li>)}</ul></nav>}
      </>}
    </aside>
    <div className="bo-nb-detail">
      {entry ? <PlotPage key={entry.plot.id} entry={entry} refs={refs} imports={imports} onBack={back} focusOnOpen={focusOnOpen} />
        : plotId && base.data !== undefined ? <div className="bo-nb-placeholder">
          {backButton(back)}
          <p className="bo-empty">No encontramos el lote de este enlace. Búscalo en el índice.</p></div>
        : plotId ? <Loading label="Cargando lote…" />
          : <div className="bo-nb-placeholder"><p className="bo-nb-eyebrow">Ficha de lote</p><p>Elige un lote del índice para ver su estado actual y su historial.</p></div>}
    </div>
  </div>;
}

/**
 * /cuaderno on its own full page (notebook-look S2): the dark top bar of the local notebook, with the way back to the
 * backoffice, the help of this screen, the theme and the user menu; then the index and the plot page. `notices` are
 * the session and theme errors of the backoffice.
 */
export function FieldNotebookApp({ identity, preference, busy, onAccount, onLogout, notices = [] }) {
  return <div className="bo-nbapp">
    <header className="bo-nb-topbar">
      <a className="bo-nb-brand" href="/cuaderno"><span className="bo-nb-brandmark" aria-hidden="true">✳</span>
        <span className="bo-nb-brand-text"><span>CUADERNO</span> <strong>DE CAMPO</strong></span></a>
      <div className="bo-nb-topbar-actions">
        <a className="bo-nb-exit" id="bo-nb-exit" href="/backoffice" title="Volver al sistema"><Icon name="back" size={18} /><span>Volver al sistema</span></a>
        <HelpButton />
        <ThemeToggle preference={preference} />
        <UserMenu identity={identity} preference={preference} busy={busy} onAccount={onAccount} onLogout={onLogout} />
      </div>
    </header>
    <main className="bo-nb-main">
      {notices.map(message => <p key={message} className="bo-error bo-nb-notice" role="alert">{message}</p>)}
      <FieldNotebookSection />
    </main>
    <HelpPanel />
  </div>;
}
