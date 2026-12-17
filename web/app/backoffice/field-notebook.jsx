'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ThemeToggle, UserMenu } from './account.jsx';
import { api } from './api.mjs';
import { BrandMark } from './brand-mark.jsx';
import { Breakable } from './breakable.jsx';
import { EngineerNote } from './engineer-note.jsx';
import {
  currentState, entryTypes, explorerChoice, explorerCollapsed, explorerLabels, importedRotations, notebookExplorerSection, notebookListRows, notebookNotice,
  notebookPlotRow, notebookPlotsSection, notebookTimeline, orderEntry, orderStatusPill, orderStatusSummary, plotIdFromSearch, plotStamp,
  readNoticeDismissed, searchWithPlot, sheetViewChoices, sheetViewClass, sheetViewDefaults, sheetViewOf, sheetViewOptions, sheetViewSections,
  unverifiedLabel, writeNoticeDismissed,
} from './field-notebook.mjs';
import { HelpButton, HelpPanel } from './help-panel.jsx';
import { plotImportsPath } from './lifecycle.mjs';
import { Icon } from './icons.jsx';
import { useMotionReady, useSectionLayout, ViewToggle } from './layout-controls.jsx';
import { PrintLink } from './orders.jsx';
import { plotAreaLabel, plotSearchIndex, searchLimit, searchPlots, soilHighlights } from './plot-search.mjs';
import { usePlotOrders, useRead } from './plot-search.jsx';
import { Loading } from './records.jsx';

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
// round-polish S7 c: the sheet views as text buttons (no icon).
const sheetToggleOptions = sheetViewOptions.map(option => ({ ...option, icon: null }));
const sessionStore = () => { try { return globalThis.sessionStorage; } catch { return undefined; } };


/** The references every plot page uses, read once when the first plot opens. */
async function readRefs() {
  const paths = ['commercial-firms', 'campaigns', 'crops', 'labor-types', 'stages', 'contractors', 'inputs', 'providers?kind=laboratorio_suelos'];
  const [firms, campaigns, crops, labors, stages, contractors, inputs, labs] = await Promise.all(paths.map(path => api(path)));
  return { firms, campaigns, crops, labors, stages, contractors, inputs, labs };
}

// The one status pill of an order (round-polish S10): an imported one shows only "Importada, sin verificar".
const StatusPill = ({ entry }) => {
  const pill = orderStatusPill(entry.status);
  return <span className={pill.className}>{pill.label}</span>;
};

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
      <p className="bo-nb-entry-title"><strong>{entry.title}</strong> <StatusPill entry={entry} /></p>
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

/**
 * round-polish S7 c: the Lista view, one dense row per history entry (the chips still filter it): Fecha, Tipo, Nº, Labor,
 * Etapa, Contratista, Superficie, Insumos, Estado (one pill) and Imprimir. A narrow sheet shows each row as labelled
 * stacked lines (field-notebook.css), without the empty cells.
 */
function ListTable({ entries }) {
  const rows = notebookListRows(entries);
  // Order rows open a subtable with their input lines; every row starts collapsed (owner request 2026-12-17).
  const [opened, setOpened] = useState(() => new Set());
  const toggle = key => setOpened(current => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });
  const cell = (label, value, extra = {}) => <td data-label={label} className={value === '—' ? 'bo-nb-cell-empty' : undefined} {...extra}>{value}</td>;
  const columns = ['Fecha', 'Tipo', 'Nº', 'Labor', 'Etapa', 'Contratista', 'Superficie', 'Insumos', 'Estado', 'Imprimir'];
  return <div className="bo-nb-table-wrap"><table className="bo-nb-table" id="bo-nb-list-table" aria-label="Historial del lote en lista">
    <thead><tr>{columns.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
    <tbody>{rows.flatMap(row => {
      const key = `${row.type}:${row.id}`;
      const detailId = `bo-nb-detail-${row.type}-${row.id}`;
      const open = opened.has(key);
      const hasDetail = row.details.length > 0;
      const main = <tr key={key} className={`bo-nb-row-${row.type}${open ? ' bo-nb-row-open' : ''}`}>
        {/* The type also shows under the date while a mid-width sheet hides the Tipo column; one of both is visible. */}
        <td data-label="Fecha" className="bo-nb-cell-date">{row.date}<span className="bo-nb-cell-type">{row.typeLabel}</span></td>
        <td data-label="Tipo"><span className="bo-nb-tag">{row.typeLabel}</span></td>
        {cell('Nº', row.number, { title: row.numberTitle || undefined })}
        <td data-label={row.laborLabel} className="bo-nb-cell-labor"><Breakable text={row.labor} /></td>
        {cell('Etapa', row.stage)}
        {cell('Contratista', row.contractor)}
        {cell('Superficie', row.area)}
        <td data-label="Insumos" className={row.inputs === '—' ? 'bo-nb-cell-empty' : undefined} title={row.inputsTitle || undefined}>
          {hasDetail ? <button type="button" className="bo-nb-detail-toggle" aria-expanded={open} aria-controls={detailId}
            aria-label={`${open ? 'Ocultar' : 'Ver'} los insumos de la orden ${row.numberTitle}`} onClick={() => toggle(key)}>
            <span className="bo-nb-detail-chevron" aria-hidden="true">{open ? '▾' : '▸'}</span>
            <span className="bo-nb-cell-clip">{row.inputs}</span>
            <span className="bo-nb-detail-count">{row.details.length}</span></button>
            : <span className="bo-nb-cell-clip">{row.inputs}</span>}</td>
        <td data-label="Estado" className={row.pill ? undefined : 'bo-nb-cell-empty'}>{row.pill ? <span className={row.pill.className}>{row.pill.label}</span> : '—'}</td>
        <td data-label="Imprimir" className={row.printId ? undefined : 'bo-nb-cell-empty'}>{row.printId ? <PrintLink compact id={row.printId} label={row.printLabel} /> : '—'}</td>
      </tr>;
      if (!hasDetail) return [main];
      return [main, <tr key={`${key}:detail`} className="bo-nb-detail-row" id={detailId} hidden={!open}>
        <td colSpan={columns.length}>
          <table className="bo-nb-subtable" aria-label={`Insumos de la orden ${row.numberTitle}`}>
            <thead><tr><th scope="col">Insumo</th><th scope="col">Dosis</th><th scope="col">En este lote</th>
              {row.detailsInOrder && <th scope="col">En la orden</th>}</tr></thead>
            <tbody>{row.details.map(detail => <tr key={detail.id}>
              <td data-label="Insumo"><Breakable text={detail.name} /></td>
              <td data-label="Dosis">{detail.dose}</td>
              <td data-label="En este lote">{detail.total ?? '—'}</td>
              {row.detailsInOrder && <td data-label="En la orden">{detail.orderTotal}</td>}
            </tr>)}</tbody>
          </table>
        </td>
      </tr>];
    })}</tbody>
  </table></div>;
}

// round-polish S7 e: the informative message (not a question), a calm banner closed for the browser session.
function NotebookNotice() {
  const [closed, setClosed] = useState(() => readNoticeDismissed(sessionStore()));
  if (closed) return null;
  return <div className="bo-nb-info" id="bo-nb-info" role="note">
    <svg className="bo-nb-info-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round"><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5h.01" /></svg>
    <p>{notebookNotice}</p>
    <button type="button" className="bo-nb-info-close" aria-label="Cerrar mensaje" title="Cerrar mensaje"
      onClick={() => { writeNoticeDismissed(sessionStore()); setClosed(true); }}><Icon name="close" size={16} /></button>
  </div>;
}

// "02 / Órdenes": the newest issued order as the order paper of the local notebook, with its print link. In Ancho completo
// (round-polish S7 c) the paper is the first card of the strip and carries its own title.
function OrderPaper({ entry, ready, empty, title }) {
  return <div className="bo-nb-paper" id="bo-nb-paper">
    {title && <h4 className="bo-nb-paper-heading">{title}</h4>}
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

function PlotPage({ entry, refs, imports, onBack, focusOnOpen, view, onView, note }) {
  const { plot, field, client } = entry;
  const heading = useRef(null);
  const [filter, setFilter] = useState('all');
  useEffect(() => { if (focusOnOpen.current) heading.current?.focus(); focusOnOpen.current = false; }, [plot.id, focusOnOpen]);
  const crops = useRead(`nb-crops-${plot.id}`, () => api(`plot-crops?plotId=${encodeURIComponent(plot.id)}`));
  const soil = useRead(`nb-soil-${plot.id}`, () => api(`soil-analyses?plotId=${encodeURIComponent(plot.id)}`));
  // The orders wait for the catalogs, so their names never show as "Sin referencia" first.
  const orders = usePlotOrders(plot.id, Boolean(refs.data));
  const ref = useMemo(() => refs.data ?? {}, [refs.data]);
  const rotations = useMemo(() => importedRotations(imports.data, plot.id), [imports.data, plot.id]);
  const firms = (ref.firms ?? []).filter(firm => firm.clientId === client?.id).map(firm => firm.name);

  const timeline = useMemo(() => notebookTimeline({ plotId: plot.id, orders: orders.details, plotCrops: crops.data ?? [], soilAnalyses: soil.data ?? [],
    rotations, refs: ref }), [plot.id, orders.details, crops.data, soil.data, rotations, ref]);
  // The current state comes from every summary of the plot, so it holds with hundreds of orders; only loaded details render.
  const now = currentState({ plotId: plot.id, plotCrops: crops.data ?? [], campaigns: ref.campaigns, crops: ref.crops, rotations,
    orders: orders.details, summaries: orders.candidates, soilAnalyses: soil.data ?? [] });
  const byEntryId = new Map(timeline.map(item => [item.id, item]));
  const pinned = new Map(orders.pinned.map(order => [order.id, order]));
  // A state order is shown from its detail when read, else from its summary (without products).
  const stateEntry = order => order && (byEntryId.get(order.id) ?? orderEntry(pinned.get(order.id) ?? order, plot.id, ref));
  const refsReady = refs.data !== undefined;
  // Without the catalogs the orders cannot be narrowed to the client, so they never load: the cards say so.
  const refsFailed = Boolean(refs.error);
  const ordersSettled = orders.settled || refsFailed;
  const noOrders = orders.noData || refsFailed;
  const unchecked = orders.unchecked;
  const cropReady = (refsReady || refsFailed) && (crops.data !== undefined || Boolean(crops.error)) && (imports.data !== undefined || Boolean(imports.error));

  // Each source of the history: whether it is still loading, and its error.
  const sources = [
    { key: 'order', label: 'Cargando órdenes de trabajo…', loading: refsReady && !orders.settled,
      error: orders.error || (orders.noData ? `No se pudieron leer ${orders.failed} de las órdenes posibles.` : '') },
    { key: 'crop', label: 'Cargando cultivos…', loading: crops.data === undefined && !crops.error, error: crops.error },
    { key: 'soil', label: 'Cargando análisis de suelo…', loading: soil.data === undefined && !soil.error, error: soil.error },
    { key: 'rotation', label: 'Cargando la planilla importada…', loading: imports.data === undefined && !imports.error, error: imports.error },
  ];
  const shown = filter === 'all' ? timeline : timeline.filter(item => item.type === filter);
  const pendingSources = sources.filter(source => (filter === 'all' || filter === source.key) && (source.loading || (source.key === 'order' && !refsReady && !refs.error)));
  const errors = [...(refs.error ? [`No se pudieron cargar los catálogos: ${refs.error}`] : []),
    ...sources.filter(source => source.error && (filter === 'all' || filter === source.key)).map(source => `${typeLabel[source.key]}: ${source.error}`)];
  // The order chip counts every order of the plot, also those whose detail is not loaded yet.
  const loadedOrders = timeline.filter(item => item.type === 'order').length;
  const count = key => key === 'order' ? Math.max(orders.total, loadedOrders) : timeline.filter(item => item.type === key).length;
  const allCount = timeline.length - loadedOrders + count('order');
  const orderNote = unchecked > 0 ? ` Se muestran ${loadedOrders} de ${orders.total} órdenes.` : '';
  const older = orders.candidates && unchecked === 0 && orders.total > orders.candidates.length ? orders.total - orders.candidates.length : 0;

  const lastDone = stateEntry(now.lastDone);
  const [current, ...otherPending] = now.pending.map(stateEntry);
  const stamp = plotStamp({ crop: now.crop, latestOrder: ordersSettled ? timeline.find(item => item.type === 'order') : null });
  const status = !ordersSettled ? 'Cargando…' : noOrders ? 'Sin datos de órdenes'
    : orderStatusSummary({ pending: now.pending.length, lastDone: lastDone?.date ?? null, lastLabel: lastDone?.statusLabel.toLowerCase() });

  // round-polish S7 c: Dos columnas keeps 01 and 02 side by side; Ancho completo puts 02 as a strip of cards above 01;
  // Lista reports every entry as a dense table (the orders' state is in its rows, so 02 is left out).
  const historyBlock = <section className="bo-nb-block bo-nb-history" aria-labelledby="bo-nb-history-title">
    <div className="bo-nb-heading"><p className="bo-nb-eyebrow">01 / Bitácora</p><h3 id="bo-nb-history-title">Historial</h3></div>
    <div className="bo-nb-chips" role="group" aria-label="Filtrar el historial por tipo">
      {[{ key: 'all', plural: 'Todo' }, ...entryTypes].map(type => <button key={type.key} type="button" id={`bo-nb-chip-${type.key}`} className="bo-nb-chip"
        aria-pressed={filter === type.key} onClick={() => setFilter(type.key)}>
        {type.plural} <span className="bo-nb-chip-count">{type.key === 'all' ? allCount : count(type.key)}</span></button>)}
    </div>
    {errors.map(message => <p key={message} className="bo-error" role="alert">{message}</p>)}
    {pendingSources.map(source => <Loading key={source.key} label={source.label} />)}
    {shown.length ? view === 'list' ? <ListTable entries={shown} />
      : <ol className="bo-nb-timeline" id="bo-nb-timeline">{shown.map(item => <HistoryEntry key={`${item.type}:${item.id}`} entry={item} />)}</ol>
      : !pendingSources.length && <p className="bo-empty">{emptyHistory[filter]}{(filter === 'all' || filter === 'order') && orderNote}</p>}
    {(filter === 'all' || filter === 'order') && unchecked > 0 && <div className="bo-nb-more">
      <p className="bo-list-note">Se muestran {loadedOrders} de {orders.total} órdenes de este lote, de la más nueva a la más antigua.</p>
      <button type="button" id="bo-nb-more" disabled={orders.busy} onClick={orders.more}>{orders.busy ? 'Cargando…' : 'Ver más'}</button>
    </div>}
    {(filter === 'all' || filter === 'order') && older > 0 && <p className="bo-list-note" id="bo-nb-older">
      Las {older} órdenes más antiguas de este lote están en Órdenes de trabajo.</p>}
  </section>;

  const wide = view === 'wide';
  const ordersBlock = <section className="bo-nb-block bo-nb-orders" aria-labelledby="bo-nb-orders-title">
    <div className="bo-nb-heading"><p className="bo-nb-eyebrow">02 / Órdenes</p><h3 id="bo-nb-orders-title">{wide ? 'Órdenes' : 'Orden vigente'}</h3></div>
    <div className="bo-nb-orders-body">
      <OrderPaper entry={current} ready={ordersSettled} title={wide ? 'Orden vigente' : undefined}
        empty={noOrders ? 'Sin datos de órdenes.' : 'No hay órdenes emitidas pendientes.'} />
      <div className="bo-nb-state" id="bo-nb-state">
        {otherPending.length > 0 && <StateCard id="bo-nb-state-pending" title="Otras órdenes emitidas" ready label="">
          <ul className="bo-nb-state-list">{otherPending.map(pending => <li key={pending.id}>{pending.date} · {pending.title} · {pending.labor}</li>)}</ul>
        </StateCard>}
        <StateCard id="bo-nb-state-done" title="Última orden" ready={ordersSettled} label="Cargando órdenes…">
          {!lastDone ? <p className="bo-nb-none">{noOrders ? 'Sin datos de órdenes.' : 'Sin órdenes realizadas ni importadas.'}</p> : <>
            <p className="bo-nb-state-value">{lastDone.date} <StatusPill entry={lastDone} /></p>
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
    </div>
  </section>;

  return <article className={sheetViewClass(view)} aria-labelledby="bo-nb-title">
    {backButton(onBack)}
    <div className="bo-nb-detail-top">
      <p className="bo-nb-eyebrow">Ficha de lote{plot.code && <> — <Breakable text={plot.code} /></>}</p>
      <p className="bo-nb-folio">Cuaderno / {stamp.campaign ?? 'sin campaña'}</p>
      <div className="bo-nb-sheet-tools">
        <button type="button" id="bo-nb-note-toggle" className="bo-nb-note-toggle" aria-expanded={note.open} aria-controls="bo-nb-note-region"
          onClick={note.toggle}><span aria-hidden="true">?</span>Pregunta para los ingenieros</button>
        <ViewToggle id="bo-view-notebook-sheet" view={view} onChange={onView} label="Vista de la ficha" options={sheetToggleOptions} />
      </div>
    </div>
    {/* round-polish S7 d: the Q26 note stays closed until asked for, so it never pushes the sheet down. */}
    <div id="bo-nb-note-region" className="bo-nb-note-region" hidden={!note.open}>
      {note.open && <EngineerNote questionKey="notebook-filters" csrfToken={note.csrfToken} />}</div>
    <div className="bo-nb-hero">
      <div className="bo-nb-hero-text">
        <div className="bo-nb-hero-line">
          <h2 id="bo-nb-title" ref={heading} tabIndex={-1}><Breakable text={plot.name} /></h2>
          <span className="bo-nb-hero-code">{plot.code ? <>Código <Breakable text={plot.code} /></> : 'Sin código'}</span>
        </div>
        <p className="bo-nb-overline"><Breakable text={client?.name ?? 'Cliente sin referencia'} /><span aria-hidden="true"> / </span>
          <Breakable text={field?.name ?? 'Campo sin referencia'} /><span aria-hidden="true"> · </span>
          {!refsReady && !refsFailed ? 'Firma: cargando…' : firms.length ? <>Firma: <Breakable text={firms.join(', ')} /></> : 'Sin firma'}</p>
      </div>
      <p className="bo-nb-stamp" id="bo-nb-stamp">
        {!cropReady ? <span aria-hidden="true"><BrandMark /></span> : <>
          <span className="bo-nb-stamp-label">{stamp.campaign ? 'Campaña' : 'Sin campaña'}</span>
          {stamp.campaign && <span className="bo-nb-stamp-campaign">{stamp.campaign}</span>}
          {stamp.note && <span className="bo-nb-stamp-note">{stamp.note}</span>}
          <span aria-hidden="true"><BrandMark /></span></>}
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
      {view === 'list' ? historyBlock : wide ? <>{ordersBlock}{historyBlock}</> : <>{historyBlock}{ordersBlock}</>}
    </div>
  </article>;
}

/** The three sheet views (round-polish S7 c) stored as two list/cards sections (field-notebook.mjs sheetViewChoices). */
function useSheetView() {
  const dense = useSectionLayout(sheetViewSections.dense, sheetViewDefaults);
  const width = useSectionLayout(sheetViewSections.width, sheetViewDefaults);
  const setters = { [sheetViewSections.dense]: dense.setView, [sheetViewSections.width]: width.setView };
  return [sheetViewOf({ dense: dense.view, width: width.view }), mode => sheetViewChoices(mode).forEach(choice => setters[choice.section](choice.view))];
}

export default function FieldNotebookSection({ csrfToken }) {
  const [term, setTerm] = useState('');
  // The open plot follows the URL (?lote=), set on mount and on every back or forward step.
  const [plotId, setPlotId] = useState(null);
  const focusOnOpen = useRef(false);
  const lastOpened = useRef(null);
  const base = useRead('nb-base', async () => {
    const [clients, fields, plots] = await Promise.all([api('clients'), api('fields'), api('plots')]);
    return { clients, fields, plots };
  });
  // The references, read once, when a plot first opens; the import records of the open plot only, since the API pages
  // Procedencia (round-polish S12): the plot's own records carry its workbook rotation.
  const [needRefs, setNeedRefs] = useState(false);
  useEffect(() => { if (plotId) setNeedRefs(true); }, [plotId]);
  const refs = useRead(needRefs ? 'nb-refs' : null, readRefs);
  const imports = useRead(plotId ? `nb-imports-${plotId}` : null, () => api(plotImportsPath(plotId)));
  const index = useMemo(() => base.data ? plotSearchIndex(base.data) : [], [base.data]);
  const found = useMemo(() => searchPlots(index, term), [index, term]);
  const entry = plotId ? index.find(item => item.plot.id === plotId) : null;
  // round-density S5, S16: the index as aligned one-line rows (the default) or as cards of one size, the user's choice.
  const { view, setView } = useSectionLayout(notebookPlotsSection);
  const [sheetView, setSheetView] = useSheetView();
  const [noteOpen, setNoteOpen] = useState(false);
  const note = { open: noteOpen, toggle: () => setNoteOpen(open => !open), csrfToken };
  // round-polish S7 b: the explorer collapses to a rail from 950 px, remembered per user (expanded by default). The
  // width slides only after the first paint, so a stored choice never moves; the focus follows the button pressed.
  const explorer = useSectionLayout(notebookExplorerSection);
  const collapsed = explorerCollapsed(explorer.panel);
  const motion = useMotionReady();
  const explorerFocus = useRef(null);
  const toggleExplorer = next => { explorerFocus.current = next ? 'show' : 'hide'; explorer.setPanel(explorerChoice(next)); };
  useEffect(() => {
    const target = explorerFocus.current;
    explorerFocus.current = null;
    if (target) document.getElementById(`bo-nb-explorer-${target}`)?.focus();
  }, [collapsed]);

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
  const railCode = entry?.plot.code?.trim();
  const classes = ['bo-nb', plotId && 'bo-nb-open', collapsed && 'bo-nb-explorer-collapsed', motion && 'bo-nb-motion'].filter(Boolean).join(' ');
  return <div className={classes}>
    <aside className="bo-nb-index" aria-label="Índice de lotes">
      <button type="button" id="bo-nb-explorer-show" className="bo-nb-rail" aria-expanded="false" aria-controls="bo-nb-index-body"
        aria-label={railCode ? `${explorerLabels.show} (lote ${railCode})` : explorerLabels.show} title={explorerLabels.show} onClick={() => toggleExplorer(false)}>
        <Icon name="menu-expand" size={18} /><span className="bo-nb-rail-label">{explorerLabels.show}</span>
        {railCode && <span className="bo-nb-rail-code">{railCode}</span>}
      </button>
      <div className="bo-nb-index-body" id="bo-nb-index-body">
        <div className="bo-nb-index-head">
          <div className="bo-nb-index-top">
            <p className="bo-nb-eyebrow">Explorar</p>
            <button type="button" id="bo-nb-explorer-hide" className="bo-nb-explorer-hide" aria-expanded="true" aria-controls="bo-nb-index-body"
              title={explorerLabels.hide} onClick={() => toggleExplorer(true)}><Icon name="menu-collapse" size={16} /><span>{explorerLabels.hide}</span></button>
          </div>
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
          <div className="bo-nb-count-bar">
            <p id="bo-nb-count" className="bo-lot-count" role="status">
              {!total ? 'Aún no hay lotes cargados.' : term.trim() ? `${found.total} de ${total} lotes` : `${total} lotes`}
              {found.more && <> · Se muestran {searchLimit}: refina la búsqueda.</>}</p>
            <ViewToggle id="bo-view-notebook-plots" view={view} onChange={setView} label="Vista de los lotes" />
          </div>
          {total > 0 && !found.total ? <p className="bo-empty">Sin lotes para “{term.trim()}”. Prueba con parte del código o del nombre.</p> :
            // Each part is one line cut with an ellipsis; the button's tooltip reads the whole row.
            <nav aria-label="Lotes"><ul className={view === 'cards' ? 'bo-nb-list bo-nb-cards' : 'bo-nb-list'} id="bo-nb-list">{found.results.map(item => {
              const row = notebookPlotRow(item);
              return <li key={row.id}>
                <button type="button" id={`bo-nb-item-${row.id}`} className="bo-nb-item" aria-current={row.id === plotId ? 'page' : undefined}
                  title={row.title} onClick={() => open(row.id)}>
                  <span className="bo-nb-item-code">{row.code}</span>
                  <span className="bo-nb-item-name">{row.name}</span>
                  <span className="bo-nb-item-place">{row.place}</span>
                  <span className="bo-nb-item-area">{row.area}</span>
                  <span className="bo-nb-item-arrow" aria-hidden="true">↗</span>
                </button></li>;
            })}</ul></nav>}
        </>}
      </div>
    </aside>
    <div className="bo-nb-detail">
      <NotebookNotice />
      {entry ? <PlotPage key={entry.plot.id} entry={entry} refs={refs} imports={imports} onBack={back} focusOnOpen={focusOnOpen}
        view={sheetView} onView={setSheetView} note={note} />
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
 * the session errors of the backoffice (a failed theme save shows only in Mi cuenta).
 */
export function FieldNotebookApp({ identity, busy, onAccount, onLogout, notices = [] }) {
  return <div className="bo-nbapp">
    <header className="bo-nb-topbar">
      <a className="bo-nb-brand" href="/cuaderno"><span className="bo-nb-brandmark" aria-hidden="true"><BrandMark /></span>
        <span className="bo-nb-brand-text"><span>CUADERNO</span> <strong>DE CAMPO</strong></span></a>
      <div className="bo-nb-topbar-actions">
        <a className="bo-nb-exit" id="bo-nb-exit" href="/backoffice" title="Volver al sistema"><Icon name="back" size={18} /><span>Volver al sistema</span></a>
        <HelpButton />
        <ThemeToggle />
        <UserMenu identity={identity} busy={busy} onAccount={onAccount} onLogout={onLogout} />
      </div>
    </header>
    <main className="bo-nb-main">
      {notices.map(message => <p key={message} className="bo-error bo-nb-notice" role="alert">{message}</p>)}
      <FieldNotebookSection csrfToken={identity?.csrfToken} />
    </main>
    <HelpPanel />
  </div>;
}
