'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import { formatNumber, soilPlotOptions } from './analyses.mjs';
import { api, apiPage } from './api.mjs';
import {
  averageYield, boardSlots, campaignRange, campaignsNewestFirst, dashboardBanner, defaultPeriods, deltaLabel, exampleLabel, inPeriod, inputUsage,
  laborCounts, mapLimit, orderCropsByCampaign, orderCampaign, orderFacts, percentDelta, periodCampaignIds, periodFromForm, periodHeading, periodSummary,
  pieGeometry, pieSlices, readAllPages, shownSeries, sliceColors, slicePath, usageByUnit, yieldRows, yieldValue,
} from './dashboard.mjs';
import { ComboField, Field } from './field.jsx';
import { Loading } from './records.jsx';
import { orderQuery, plotOrderLimit } from './work-orders.mjs';

// "Tablero" (odd/tasks/round-density-notes-dashboard.md, S22): one plot, period A against period B. The plot's orders
// (cancelled ones left out) and plot crops are read from the existing endpoints; dashboard.mjs computes every figure and
// the charts are plain SVG coloured by the theme variables (brand.css --brand-chart-*). Each chart is an image with a
// spoken summary and a "Ver datos" table.

// A request that hangs ends as an error with "Reintentar" instead of a loader that never stops.
const requestTimeout = 30000;
const detailReads = 6;
const timed = () => (typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? { signal: AbortSignal.timeout(requestTimeout) } : {});
const failure = cause => cause?.name === 'TimeoutError' || cause?.name === 'AbortError'
  ? 'La carga tardó demasiado. Intenta de nuevo.' : cause?.message || 'No se pudieron cargar los datos.';

const kg = value => value === null || value === undefined ? '—' : `${formatNumber(value, 0)} kg/ha`;
const amount = value => formatNumber(value, 2);
const percent = share => `${formatNumber(share * 100, 1)} %`;
const sideTitle = { a: 'Período A', b: 'Período B' };

async function readCatalogs() {
  const paths = ['clients', 'fields', 'plots', 'campaigns', 'crops', 'labor-types', 'inputs'];
  const [clients, fields, plots, campaigns, crops, labors, inputs] = await Promise.all(paths.map(path => api(path, timed())));
  return { clients, fields, plots, campaigns, crops, labors, inputs };
}

// The plot's orders (every page) and their details, a few at a time; a detail that fails keeps the summary's date and labor.
async function readPlot(plotId) {
  const [summaries, plotCrops] = await Promise.all([
    readAllPages((offset, limit) => apiPage(orderQuery({ plotId, limit, offset }), timed()), plotOrderLimit),
    api(`plot-crops?plotId=${encodeURIComponent(plotId)}`, timed()),
  ]);
  const live = summaries.filter(row => row.status !== 'cancelada');
  const facts = await mapLimit(live, detailReads, async row => orderFacts(await api(`work-orders/${row.id}`, timed()), plotId),
    row => ({ ...orderFacts(row, plotId), partial: true }));
  return { facts, plotCrops, partial: facts.filter(fact => fact.partial).length };
}

/** { status: 'idle' | 'loading' | 'ready' | 'error', data, error } of `read(key)`, read again when `key` or `attempt` change. */
function useLoad(key, attempt, read) {
  const [state, setState] = useState({ key: null, status: 'idle', data: null, error: '' });
  useEffect(() => {
    if (!key) return undefined;
    let active = true;
    setState({ key, status: 'loading', data: null, error: '' });
    read(key).then(data => { if (active) setState({ key, status: 'ready', data, error: '' }); })
      .catch(cause => { if (active) setState({ key, status: 'error', data: null, error: failure(cause) }); });
    return () => { active = false; };
  }, [key, attempt]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!key) return { status: 'idle', data: null, error: '' };
  return state.key === key ? state : { status: 'loading', data: null, error: '' };
}

function Retry({ id, error, onRetry }) {
  return <div className="bo-error bo-dash-error" role="alert" id={id}><span>{error}</span>
    <button type="button" className="bo-dash-retry" onClick={onRetry}>Reintentar</button></div>;
}

// The filter row (round-polish S6): three cards on one top line, each with a header (title, summary, controls) and one
// field row below, so the labels and the controls line up. A section with a heading groups each card (no fieldset legend).
// Period A or B: a campaign or a date range, chosen with a small segmented control in the card header.
function PeriodField({ side, form, onChange, campaignOptions, campaigns, problem, summary }) {
  const id = `bo-dash-period-${side}`;
  function mode(next) {
    if (next === form.mode) return;
    if (next === 'range' && !form.from && !form.to) {
      const range = campaignRange(campaigns.find(row => row.id === form.campaignId));
      onChange({ ...form, mode: next, from: range?.from ?? '', to: range?.to ?? '' });
    } else onChange({ ...form, mode: next });
  }
  const controls = <div className="bo-view-toggle bo-dash-mode" role="group" aria-label={`Tipo de ${sideTitle[side]}`}>
    {[['campaign', 'Campaña'], ['range', 'Fechas']].map(([value, label]) => <button key={value} type="button" id={`${id}-mode-${value}`}
      aria-pressed={form.mode === value} onClick={() => mode(value)}><span>{label}</span></button>)}
  </div>;
  return <section className={`bo-dash-filter bo-dash-period bo-dash-period-${side}`} id={id} role="group" aria-labelledby={`${id}-title`}>
    <div className="bo-dash-filter-head">
      <h2 className="bo-dash-filter-title" id={`${id}-title`}><span className={`bo-dash-swatch bo-dash-swatch-${side}`} aria-hidden="true" />
        <span className="bo-dash-filter-name">{sideTitle[side]}</span>
        {summary && <span className="bo-dash-filter-summary" title={summary}>{summary}</span>}</h2>
      {controls}
    </div>
    {form.mode === 'range' ? <div className="bo-dash-dates">
      <Field id={`${id}-from`} label="Desde"><input id={`${id}-from`} type="date" value={form.from} max={form.to || undefined}
        onChange={event => onChange({ ...form, from: event.target.value })} /></Field>
      <Field id={`${id}-to`} label="Hasta"><input id={`${id}-to`} type="date" value={form.to} min={form.from || undefined}
        onChange={event => onChange({ ...form, to: event.target.value })} /></Field>
    </div> : <ComboField id={`${id}-campaign`} label="Campaña" required={false} value={form.campaignId} options={campaignOptions}
      placeholder="Elige una campaña" onChange={campaignId => onChange({ ...form, campaignId })} />}
    {problem && <p className="bo-warning-inline" id={`${id}-problem`}>{problem}</p>}
  </section>;
}

// A chart card: its title, the chart as one image with a spoken summary, and its data table behind "Ver datos".
function ChartCard({ id, title, note, summary, table, children, span }) {
  const [open, setOpen] = useState(false);
  return <section className={`bo-dash-card bo-dash-span-${span}`} id={id} aria-labelledby={`${id}-title`}>
    <div className="bo-dash-card-head"><h2 id={`${id}-title`}>{title}</h2>
      <button type="button" className="bo-dash-data-toggle" id={`${id}-toggle`} aria-expanded={open} aria-controls={`${id}-data`}
        onClick={() => setOpen(!open)}>{open ? 'Ocultar datos' : 'Ver datos'}</button></div>
    {note && <p className="bo-dash-note">{note}</p>}
    <div className="bo-dash-chart" role="img" aria-label={summary}>{children}</div>
    <div className="bo-dash-data" id={`${id}-data`} hidden={!open}>{table}</div>
  </section>;
}

// The stripes of an example value: the series colour with paper-coloured lines.
function Hatch({ id, color }) {
  return <defs><pattern id={id} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <rect width="6" height="6" style={{ fill: color }} /><line x1="0" y1="0" x2="0" y2="6" className="bo-dash-hatch-line" /></pattern></defs>;
}

const sliceFill = color => `var(--brand-chart-${color})`;

function Pie({ side, slices, colors, unit }) {
  const angles = pieGeometry(slices.map(slice => slice.quantity));
  if (!slices.length) return <div className="bo-dash-pie"><p className="bo-dash-pie-title">{sideTitle[side]}</p>
    <p className="bo-dash-empty">Sin cantidades en {unit} en este período.</p></div>;
  // The body puts the legend beside the pie when the pie is wide enough, else below it (a container query in dashboard.css).
  return <div className="bo-dash-pie"><p className="bo-dash-pie-title">{sideTitle[side]}</p>
    <div className="bo-dash-pie-body">
      <svg viewBox="0 0 200 200" className="bo-dash-pie-svg" aria-hidden="true" focusable="false">
        {slices.map((slice, index) => <path key={slice.key} d={slicePath(100, 100, 92, angles[index].start, angles[index].end)}
          style={{ fill: sliceFill(colors.get(slice.key)) }} className="bo-dash-slice" />)}
      </svg>
      <ul className="bo-dash-legend">{slices.map(slice => <li key={slice.key}>
        <span className="bo-dash-swatch" style={{ background: sliceFill(colors.get(slice.key)) }} aria-hidden="true" />
        <span className="bo-dash-legend-name" title={slice.name}>{slice.other ? `Otros (${slice.count})` : slice.name}</span>
        <span className="bo-dash-legend-value">{amount(slice.quantity)} {unit} · {percent(slice.share)}</span></li>)}</ul>
    </div>
  </div>;
}

const spokenPie = (side, slices, unit) => slices.length
  ? `${sideTitle[side]}: ${slices.map(slice => `${slice.name} ${amount(slice.quantity)} ${unit} (${percent(slice.share)})`).join('; ')}.`
  : `${sideTitle[side]}: sin cantidades en ${unit}.`;

// One pie per period for each unit family: litres and kilograms never add up, so each family has its own pair. A null
// unit is the card of a board without inputs.
function InputPies({ unit, usageA, usageB, span }) {
  if (unit === null) return <section className={`bo-dash-card bo-dash-span-${span}`} id="bo-dash-inputs" aria-labelledby="bo-dash-inputs-title">
    <div className="bo-dash-card-head"><h2 id="bo-dash-inputs-title">Insumos utilizados</h2></div>
    <p className="bo-dash-empty">Ninguna orden de los dos períodos tiene insumos.</p></section>;
  const a = pieSlices(usageA.filter(row => row.unit === unit));
  const b = pieSlices(usageB.filter(row => row.unit === unit));
  const colors = sliceColors(a, b);
  const products = [...new Set([...usageA, ...usageB].filter(row => row.unit === unit).map(row => row.inputId))];
  const find = (usage, inputId) => usage.find(row => row.unit === unit && row.inputId === inputId);
  const id = `bo-dash-inputs-${unit.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;
  return <ChartCard id={id} title={`Insumos utilizados (${unit})`} span={span}
    note="Cantidad = dosis × ha trabajadas del lote. Las 6 mayores y el resto en «Otros»."
    summary={`${spokenPie('a', a, unit)} ${spokenPie('b', b, unit)}`}
    table={<table className="bo-table bo-dash-table"><thead><tr><th>Producto</th><th>Período A ({unit})</th><th>Aplic. A</th>
      <th>Período B ({unit})</th><th>Aplic. B</th></tr></thead>
      <tbody>{products.map(inputId => {
        const rowA = find(usageA, inputId);
        const rowB = find(usageB, inputId);
        return <tr key={inputId}><td data-label="Producto">{(rowA ?? rowB).name}</td>
          <td data-label={`Período A (${unit})`}>{rowA ? amount(rowA.quantity) : '—'}</td><td data-label="Aplic. A">{rowA?.applications ?? 0}</td>
          <td data-label={`Período B (${unit})`}>{rowB ? amount(rowB.quantity) : '—'}</td><td data-label="Aplic. B">{rowB?.applications ?? 0}</td></tr>;
      })}</tbody></table>}>
    <div className="bo-dash-pies"><Pie side="a" slices={a} colors={colors} unit={unit} /><Pie side="b" slices={b} colors={colors} unit={unit} /></div>
  </ChartCard>;
}

/**
 * Horizontal bars, one row per item: its label, then one line per series with a flexible track and a fixed value column
 * (round-polish S6). A series without a value is left out of its row (shownSeries). In a narrow card the label goes on
 * its own line above the bars (a container query in dashboard.css). `rows` are
 * { key, label, sub, tag, values: { [series]: { value, example } } }.
 */
function BarRows({ rows, series, unit }) {
  const hatch = `h${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const max = Math.max(0, ...rows.flatMap(row => series.map(item => row.values[item.key]?.value ?? 0)));
  return <ul className="bo-dash-bars">{rows.map(row => <li key={row.key} className={row.tag ? 'bo-dash-bar-row bo-dash-highlight' : 'bo-dash-bar-row'}>
    <span className="bo-dash-bar-label">{row.tag && <span className="bo-dash-tag">{row.tag}</span>}
      <span className="bo-dash-bar-name" title={row.label}>{row.label}</span>
      {row.sub && <span className="bo-dash-bar-sub" title={row.sub}>{row.sub}</span>}</span>
    <span className="bo-dash-bar-set">{shownSeries(row.values, series).map(item => {
      const cell = row.values[item.key];
      const value = cell?.value ?? null;
      const width = max > 0 && value ? Math.max((value / max) * 100, 0.5) : 0;
      const pattern = `${hatch}-${row.key.replace(/[^a-z0-9]/gi, '')}-${item.key}`;
      return <span key={item.key} className="bo-dash-bar">
        <svg className="bo-dash-bar-svg" width="100%" height="14" aria-hidden="true" focusable="false">
          {cell?.example && <Hatch id={pattern} color={item.color} />}
          <rect x="0" y="0" width={`${width}%`} height="14" rx="2" style={{ fill: cell?.example ? `url(#${pattern})` : item.color }} /></svg>
        <span className="bo-dash-bar-value"><span>{value === null ? '—' : `${formatNumber(value, 0)}${unit ? ` ${unit}` : ''}`}</span>
          {cell?.example && <em className="bo-dash-example">{exampleLabel}</em>}</span>
      </span>;
    })}</span></li>)}</ul>;
}

function Legend({ series, example }) {
  return <ul className="bo-dash-key">{series.map(item => <li key={item.key}>
    <span className="bo-dash-swatch" style={{ background: item.color }} aria-hidden="true" />{item.label}</li>)}
    {example && <li><span className="bo-dash-swatch bo-dash-swatch-example" aria-hidden="true" />Rayado: {exampleLabel}</li>}</ul>;
}

const periodSeries = [{ key: 'a', label: 'Período A', color: 'var(--brand-chart-a)' }, { key: 'b', label: 'Período B', color: 'var(--brand-chart-b)' }];
const yieldSeries = [{ key: 'grain', label: 'Grano', color: 'var(--brand-chart-grain)' }, { key: 'forage', label: 'Biomasa de forraje', color: 'var(--brand-chart-forage)' }];

function Kpi({ id, title, a, b, delta, format = value => formatNumber(value, 2), note }) {
  return <div className="bo-dash-kpi" id={id}><p className="bo-dash-kpi-title">{title}</p>
    <p className="bo-dash-kpi-values"><span><small>A</small><strong>{format(a)}</strong></span><span><small>B</small><strong>{format(b)}</strong></span></p>
    {delta !== undefined && <p className="bo-dash-kpi-delta">A frente a B: <strong>{deltaLabel(delta)}</strong></p>}
    {note && <p className="bo-dash-kpi-note">{note}</p>}</div>;
}

function YieldKpi({ id, title, all, a, b }) {
  const examples = [all, a, b].some(item => item.example);
  return <div className="bo-dash-kpi" id={id}><p className="bo-dash-kpi-title">{title}</p>
    <p className="bo-dash-kpi-values"><span><small>Lote</small><strong>{kg(all.value)}</strong></span></p>
    <p className="bo-dash-kpi-sub">A: {kg(a.value)} · B: {kg(b.value)}</p>
    {examples && <p className="bo-dash-kpi-note"><em className="bo-dash-example">Incluye {exampleLabel}</em></p>}</div>;
}

function Board({ plotId, catalogs, data, periods }) {
  const { campaigns, crops, labors, inputs } = catalogs;
  const { facts, plotCrops, partial } = data;
  const a = periodFromForm(periods.a).period;
  const b = periodFromForm(periods.b).period;
  const factsA = facts.filter(fact => inPeriod(fact, a, campaigns));
  const factsB = facts.filter(fact => inPeriod(fact, b, campaigns));
  const summaryA = periodSummary(factsA);
  const summaryB = periodSummary(factsB);
  const usageA = inputUsage(factsA, inputs);
  const usageB = inputUsage(factsB, inputs);
  const campaignsA = periodCampaignIds(a, campaigns);
  const campaignsB = periodCampaignIds(b, campaigns);
  const withOrders = facts.map(fact => orderCampaign(fact, campaigns)).filter(Boolean);
  const yields = yieldRows({ plotId, plotCrops, campaigns, crops, campaignIds: [...withOrders, ...campaignsA, ...campaignsB],
    orderCrops: orderCropsByCampaign(facts, campaigns) });
  const yieldsOf = ids => yields.filter(row => ids.includes(row.campaignId));
  const labor = laborCounts(factsA, factsB, labors);
  const tag = campaignId => [campaignsA.includes(campaignId) && 'A', campaignsB.includes(campaignId) && 'B'].filter(Boolean).join(' · ');
  const units = usageByUnit([...usageA, ...usageB]).map(group => group.unit);

  const laborCard = span => <ChartCard key="labors" id="bo-dash-labors" title="Labores por tipo" span={span}
    summary={labor.length ? `Órdenes por labor, A frente a B: ${labor.map(row => `${row.name} ${row.a} y ${row.b}`).join('; ')}.` : 'Sin labores en los dos períodos.'}
    table={<table className="bo-table bo-dash-table"><thead><tr><th>Labor</th><th>Período A</th><th>Período B</th></tr></thead>
      <tbody>{labor.map(row => <tr key={row.id}><td data-label="Labor">{row.name}</td><td data-label="Período A">{row.a}</td>
        <td data-label="Período B">{row.b}</td></tr>)}</tbody></table>}>
    {labor.length ? <><Legend series={periodSeries} />
      <BarRows series={periodSeries} rows={labor.map(row => ({ key: row.id, label: row.name, values: { a: { value: row.a }, b: { value: row.b } } }))} /></>
      : <p className="bo-dash-empty">Sin labores en los dos períodos.</p>}
  </ChartCard>;
  const yieldCard = span => <ChartCard key="yields" id="bo-dash-yields" title="Rendimiento por campaña y cultivo" span={span}
    note="Las campañas de los períodos A y B están resaltadas."
    summary={`Rendimientos del lote: ${yields.map(row => `${row.campaign} ${row.crop}: grano ${kg(row.grain)}, biomasa ${kg(row.forage)}${row.example ? `, ${exampleLabel}` : ''}`).join('; ')}.`}
    table={<table className="bo-table bo-dash-table"><thead><tr><th>Campaña</th><th>Cultivo</th><th>Grano</th><th>Biomasa de forraje</th><th>Origen</th></tr></thead>
      <tbody>{yields.map(row => <tr key={row.key}><td data-label="Campaña">{row.campaign}{tag(row.campaignId) && ` (${tag(row.campaignId)})`}</td>
        <td data-label="Cultivo">{row.crop}</td><td data-label="Grano">{kg(row.grain)}</td><td data-label="Biomasa de forraje">{kg(row.forage)}</td>
        <td data-label="Origen">{row.example ? <em className="bo-dash-example">{exampleLabel}</em> : 'Registrado'}</td></tr>)}</tbody></table>}>
    {yields.length ? <><Legend series={yieldSeries} example={yields.some(row => row.example)} />
      <BarRows series={yieldSeries} unit="kg/ha" rows={yields.map(row => ({ key: row.key, label: row.campaign, sub: row.crop, tag: tag(row.campaignId),
        values: { grain: yieldValue(row.grain, row.example), forage: yieldValue(row.forage, row.example) } }))} /></>
      : <p className="bo-dash-empty">Este lote no tiene campañas para mostrar.</p>}
  </ChartCard>;

  // The period names and order counts are in the period card headers (DashboardSection); the cards follow boardSlots.
  return <>
    {!facts.length && <p className="bo-notice" id="bo-dash-no-orders" role="status">Este lote no tiene órdenes de trabajo (sin contar las canceladas).
      Los rendimientos se muestran igual, con {exampleLabel} donde no hay registros.</p>}
    {partial > 0 && <p className="bo-warning" role="status">{partial === 1 ? '1 orden no se pudo leer completa' : `${partial} órdenes no se pudieron leer completas`}:
      cuenta{partial === 1 ? '' : 'n'} en labores por su fecha, sin insumos ni superficie.</p>}

    <div className="bo-dash-kpis" id="bo-dash-kpis" aria-label="Indicadores" role="group">
      <Kpi id="bo-dash-kpi-labors" title="Labores realizadas" a={summaryA.labors} b={summaryB.labors} format={value => String(value)}
        delta={percentDelta(summaryA.labors, summaryB.labors)} />
      <Kpi id="bo-dash-kpi-hectares" title="Hectáreas tratadas" a={summaryA.hectares} b={summaryB.hectares} format={value => `${formatNumber(value, 2)} ha`}
        delta={percentDelta(summaryA.hectares, summaryB.hectares)} note="Ha trabajadas de las órdenes con insumos." />
      <Kpi id="bo-dash-kpi-inputs" title="Insumos distintos" a={summaryA.inputs} b={summaryB.inputs} format={value => String(value)}
        delta={percentDelta(summaryA.inputs, summaryB.inputs)} />
      <YieldKpi id="bo-dash-kpi-grain" title="Rendimiento promedio de grano" all={averageYield(yields, 'grain')}
        a={averageYield(yieldsOf(campaignsA), 'grain')} b={averageYield(yieldsOf(campaignsB), 'grain')} />
      <YieldKpi id="bo-dash-kpi-forage" title="Biomasa de forraje promedio" all={averageYield(yields, 'forage')}
        a={averageYield(yieldsOf(campaignsA), 'forage')} b={averageYield(yieldsOf(campaignsB), 'forage')} />
    </div>

    <div className="bo-dash-grid" id="bo-dash-grid">
      {boardSlots(units).map(slot => {
        if (slot.kind === 'yields') return yieldCard(slot.span);
        if (slot.kind === 'labors') return laborCard(slot.span);
        return <InputPies key={`inputs-${slot.unit}`} unit={slot.unit} usageA={usageA} usageB={usageB} span={slot.span} />;
      })}
    </div>
  </>;
}

// The help is the section's own (help.mjs maps dashboard to tablero).
export default function DashboardSection() {
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [plotAttempt, setPlotAttempt] = useState(0);
  const [plotId, setPlotId] = useState('');
  const [periods, setPeriods] = useState(null);
  const catalogs = useLoad('catalogs', catalogAttempt, readCatalogs);
  const plot = useLoad(catalogs.status === 'ready' ? plotId : '', plotAttempt, readPlot);
  const plotOptions = useMemo(() => catalogs.data ? soilPlotOptions(catalogs.data) : [], [catalogs.data]);
  const campaignOptions = useMemo(() => campaignsNewestFirst(catalogs.data?.campaigns).map(row => ({ value: row.id, label: row.name })), [catalogs.data]);

  // The default periods follow each plot once its orders arrive; the user's choices stay until another plot is chosen.
  useEffect(() => {
    if (plot.status === 'ready' && periods?.plotId !== plotId) {
      setPeriods({ plotId, ...defaultPeriods(plot.data.facts, catalogs.data.campaigns, plot.data.plotCrops) });
    }
  }, [plot.status, plot.data, plotId, periods, catalogs.data]);

  const current = periods?.plotId === plotId ? periods : null;
  const problems = current ? { a: periodFromForm(current.a).problem, b: periodFromForm(current.b).problem } : { a: null, b: null };
  const setPeriod = side => form => setPeriods(value => ({ ...value, [side]: form }));

  let body;
  if (catalogs.status === 'error') body = <Retry id="bo-dash-catalogs-error" error={catalogs.error} onRetry={() => setCatalogAttempt(n => n + 1)} />;
  else if (catalogs.status !== 'ready') body = <Loading label="Cargando lotes y catálogos…" />;
  else if (!plotId) body = <p className="bo-empty" id="bo-dash-hint">Elige un lote para ver sus gráficos: rendimientos, insumos y labores del período A frente al B.</p>;
  else if (plot.status === 'error') body = <Retry id="bo-dash-plot-error" error={plot.error} onRetry={() => setPlotAttempt(n => n + 1)} />;
  else if (plot.status !== 'ready' || !current) body = <Loading label="Cargando las órdenes y los cultivos del lote…" />;
  else if (problems.a || problems.b) body = <p className="bo-empty" id="bo-dash-incomplete">Completa los dos períodos para comparar.</p>;
  else body = <Board plotId={plotId} catalogs={catalogs.data} data={plot.data} periods={current} />;

  return <div className="bo-dash" id="bo-dash">
    <div className="bo-dash-head"><h1>Tablero</h1>
      <p>Rendimientos, insumos y labores de un lote, comparando dos campañas o dos rangos de fechas.</p></div>
    <p className="bo-dash-banner" id="bo-dash-banner" role="note">{dashboardBanner}</p>
    <div className="bo-filters bo-dash-filters">
      <section className="bo-dash-filter bo-dash-lote" id="bo-dash-lote" role="group" aria-labelledby="bo-dash-lote-title">
        <div className="bo-dash-filter-head"><h2 className="bo-dash-filter-title" id="bo-dash-lote-title"><span className="bo-dash-filter-name">Lote</span></h2></div>
        <ComboField id="bo-dash-plot" label="Buscar lote" required={false} value={plotId} options={plotOptions} placeholder="Lote, campo o cliente"
          hint="Cada opción muestra lote · campo · cliente." disabled={catalogs.status !== 'ready'} onChange={setPlotId} />
      </section>
      {current && ['a', 'b'].map(side => <PeriodField key={side} side={side} form={current[side]} onChange={setPeriod(side)} problem={problems[side]}
        summary={plot.data ? periodHeading(current[side], plot.data.facts, catalogs.data.campaigns) : null}
        campaignOptions={campaignOptions} campaigns={catalogs.data.campaigns} />)}
    </div>
    {body}
  </div>;
}
