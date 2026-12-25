'use client';

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { api, apiPage, send } from './api.mjs';
import { Breakable } from './breakable.jsx';
import { ComboField, Field, optionNodes, useFocusAfterRender } from './field.jsx';
import { focusNextEmpty, formFocus, submitButton } from './focus-flow.mjs';
import { FormTopBar, useDirtyState } from './form-actions.jsx';
import { ValidatedForm } from './form-validation.jsx';
import { tableViewClass, useSectionLayout, ViewToggle } from './layout-controls.jsx';
import { pickable, pickerLabel } from './lifecycle.mjs';
import { Busy, Loading, SectionHeader, usePending } from './records.jsx';
import { plotSearchIndex } from './plot-search.mjs';
import { rowLabel } from './schema.mjs';
import { displayUnit } from './units.mjs';
import {
  campaignArea, clientFirms, costTotals, defaultOrderSort, displayDate, doseRange, doseState, editableOrder, emptyOrder, exceedsPlot, fieldNames, isImported,
  laborLabel, laborOptionGroups, latestCampaignCrop, lineCost, lineTotal, lotOptions, newLine, nextOrderSort, orderFromRecord, orderLabel, orderPageSize, orderPagesIdle, orderPagesReducer,
  orderPagesView, orderPayload, orderQuery, orderSortColumns, orderStatusPill, orderSortOptions, plotCropPrefill, plotGroups, readOrderSortOption, responsibleLabel,
  responsibleNote, sortState, statusFilters, withLot, withoutLot, workedTotal, formatAmount } from './work-orders.mjs';

// Catalogs the list, form and detail resolve ids against; firms come back with their next work order number. The
// responsible engineer is chosen among the active engineers of the staff (S3).
const references = ['commercial-firms', 'clients', 'fields', 'labor-types', 'stages', 'contractors', 'campaigns', 'crops', 'inputs', 'engineers'];
const referencePaths = { engineers: 'staff?role=ingeniero&active=true' };
const byId = (rows, id) => rows.find(row => row.id === id);
const nameOf = (rows, id) => byId(rows, id)?.name;
const printHref = id => `/backoffice/work-orders/${encodeURIComponent(id)}/print`;

// Opens the print view in a new tab, so the list or detail keeps its state. Buscar lote uses it too (S8).
export function PrintLink({ id, label, compact = false }) {
  return <a className="bo-print-link" href={printHref(id)} target="_blank" rel="noopener" aria-label={label}
    title={compact ? 'Imprimir / PDF' : undefined}>{compact ? 'PDF' : 'Imprimir / PDF'}</a>;
}

/** The one status pill of an order (round-polish S10): an imported one shows only "Importada, sin verificar". */
export function OrderStatus({ status }) {
  const pill = orderStatusPill(status);
  return <span className={pill.className}>{pill.label}</span>;
}

function Readout({ label, children }) {
  return <div className="bo-readout"><span>{label}</span><output>{children}</output></div>;
}

// Native select, only for the fixed status list; entities use ComboField (S2).
function Select({ id, label, value, onChange, options, placeholder, optional, hint, required = !optional }) {
  return <Field id={id} label={label} optional={optional} hint={hint}>{hintId =>
    <select id={id} value={value} required={required} aria-describedby={hintId} onChange={event => onChange(event.target.value)}>
      <option value="">{placeholder}</option>
      {optionNodes(options)}
    </select>}</Field>;
}

function doseWarning(range, input) {
  if (!range) return null;
  const unit = displayUnit(`${input.unit}/ha`);
  return range === 'below' ? `La dosis está por debajo de la mínima del insumo (${input.doseMin} ${unit}).`
    : `La dosis está por encima de la máxima del insumo (${input.doseMax} ${unit}).`;
}

// One header cell of the sheet; the span applies only where the header is a 12-column grid (orders.css).
const Cell = ({ span, children }) => <div className={`bo-wo-cell bo-wo-span-${span}`}>{children}</div>;

const doseStates = {
  within: { mark: '✓', text: 'dentro del rango' }, below: { mark: '↓', text: 'por debajo del mínimo' },
  above: { mark: '↑', text: 'por encima del máximo' }, none: { mark: '', text: 'sin rango de referencia' },
};
const amount = value => value === null || value === undefined ? '—' : formatAmount(value);

// S5: the workbook helper columns. Per chosen input, its reference dose range with the dose coloured within or out of
// range, the hollow cone flag and the estimated cost from the input's reference cost; then the cost totals.
function OrderChecks({ lines, inputs, worked, crop }) {
  const rows = lines.flatMap((line, index) => {
    const input = byId(inputs, line.inputId);
    return input ? [{ line, index, input, state: doseState(line.dose, input), cost: lineCost(line.dose, worked, input) }] : [];
  });
  const totals = costTotals(rows.map(row => row.cost));
  const name = row => `${row.index + 1}. ${rowLabel('inputs', row.input)}`;
  return <section className="bo-wo-checks" aria-labelledby="bo-wo-checks-title">
    <h3 id="bo-wo-checks-title">Chequeos</h3>
    <p className="bo-wo-check-crop">Cultivo y variedad: <strong>{crop || 'Sin indicar'}</strong></p>
    {!rows.length ? <p className="bo-muted">Elige insumos para ver su dosis de referencia y su costo estimado.</p> : <>
      <table className="bo-wo-check-table bo-wo-check-doses"><caption>Dosis de referencia por ha</caption>
        <thead><tr><th scope="col">Insumo</th><th scope="col" className="bo-num">Mínimo</th><th scope="col" className="bo-num">Máximo</th>
          <th scope="col" className="bo-num">Dosis</th><th scope="col">Cono hueco</th></tr></thead>
        <tbody>{rows.map(row => {
          const state = doseStates[row.state];
          return <tr key={row.line.key}><th scope="row" title={name(row)}>{name(row)}</th>
            <td className="bo-num">{amount(row.input.doseMin)}</td><td className="bo-num">{amount(row.input.doseMax)}</td>
            <td className={`bo-num bo-wo-dose${row.state ? ` bo-wo-dose-${row.state}` : ''}`}>
              {row.state ? <>{formatAmount(row.line.dose)}{state.mark && <span aria-hidden="true"> {state.mark}</span>}<span className="bo-sr">, {state.text}</span></> : '—'}</td>
            <td>{row.input.hollowCone ? 'Sí' : <span className="bo-muted">No</span>}</td></tr>;
        })}</tbody></table>
      <table className="bo-wo-check-table bo-wo-check-costs"><caption>Costo estimado (referencia)</caption>
        <thead><tr><th scope="col">Insumo</th><th scope="col" className="bo-num">Por ha</th><th scope="col" className="bo-num">Total</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.line.key}><th scope="row" title={name(row)}>{name(row)}</th>
          {row.cost ? <><td className="bo-num">{amount(row.cost.perHectare)}</td><td className="bo-num">{amount(row.cost.total)}</td></>
            : <td colSpan={2} className="bo-muted">Sin costo de referencia</td>}</tr>)}</tbody>
        <tfoot><tr><th scope="row">Total</th><td className="bo-num">{amount(totals.perHectare)}</td><td className="bo-num">{amount(totals.total)}</td></tr></tfoot></table>
      <p className="bo-hint">Valores según costo de referencia del insumo; moneda por confirmar (Q19).</p>
    </>}
  </section>;
}

// Alta and edit of one OT as one screen (S5), like the workbook `Orden` sheet: the header band, then the plots, the
// inputs and the checks side by side, and the observations. The number always comes from the server. The form starts
// from the lot (ot-lot-first S1): the first lot sets the client, its firm, its latest campaign and crop and the ha; later
// lots come from any field of that client (S3). round-polish S8: the pickers offer active records only, plus the ones the
// edited order already references, marked "(de baja)".
function OrderForm({ record, refs, csrfToken, onSaved, onCancel, onOpenStaff }) {
  const [form, setForm] = useState(() => record ? orderFromRecord(record, { engineers: refs.engineers }) : emptyOrder());
  const { dirty } = useDirtyState(form);
  const [allPlots, setAllPlots] = useState([]);
  const [areas, setAreas] = useState([]);
  const [plotsLoading, setPlotsLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const focusLater = useFocusAfterRender();
  // S5 (menu round): completing a field moves the focus to the next empty one, after the render that may enable it.
  const sheet = useRef(null);
  const typedDate = useRef(false);
  const [flowFrom, setFlowFrom] = useState(null);
  useEffect(() => { if (flowFrom) focusNextEmpty(sheet.current, flowFrom.id); }, [flowFrom]);
  const advance = id => setFlowFrom({ id });
  const advanceFrom = id => () => advance(id);
  const firm = byId(refs['commercial-firms'], form.firmId);
  // Editing keeps the firm, so the client follows from it.
  const clientId = record ? firm?.clientId ?? '' : form.clientId;
  const client = byId(refs.clients, clientId);
  const keptPlots = (record?.plots ?? []).map(row => row.plotId);
  const lotIndex = useMemo(() => plotSearchIndex({ clients: refs.clients, fields: refs.fields, plots: allPlots }), [refs.clients, refs.fields, allPlots]);
  const set = changes => setForm(current => ({ ...current, ...changes }));
  const fixedClient = Boolean(record);

  // Every lot with its field and client, and the areas per campaign, read once: the Lote search runs on the device (S1).
  useEffect(() => {
    let active = true;
    Promise.all([api('plots'), api('plot-campaign-areas')])
      .then(([plots, campaignAreas]) => { if (active) { setAllPlots(plots); setAreas(campaignAreas); } })
      .catch(cause => { if (active) setError(cause.message); })
      .finally(() => { if (active) setPlotsLoading(false); });
    return () => { active = false; };
  }, []);

  // S4: the first lot of a new order brings its latest campaign with a crop, that crop and variety, and its area of that
  // campaign, as long as it is still the only lot, the campaign was not changed meanwhile and its ha were not typed over.
  function lotPrefill(plot, campaignId) {
    api(`plot-crops?plotId=${plot.id}`).then(rows => {
      const crop = latestCampaignCrop(rows, pickable(refs.campaigns));
      if (!crop) return;
      setForm(current => {
        if (current.plots.length !== 1 || current.plots[0].plotId !== plot.id || current.campaignId !== campaignId) return current;
        const [row] = current.plots;
        const worked = row.worked === campaignArea(areas, plot, current.campaignId) ? campaignArea(areas, plot, crop.campaignId) : row.worked;
        return { ...current, ...crop, plots: [{ ...row, worked }] };
      });
    }).catch(cause => setError(cause.message));
  }
  function chooseLot(plotId) {
    const entry = lotIndex.find(item => item.plot.id === plotId);
    if (!entry) return;
    const first = !form.plots.length;
    setForm(withLot(form, entry, { firms: pickable(refs['commercial-firms']), worked: campaignArea(areas, entry.plot, form.campaignId), fixedClient }));
    // An edited order keeps its stored campaign and crop (L4).
    if (first && !record) lotPrefill(entry.plot, form.campaignId);
  }
  const removeLot = plotId => setForm(current => withoutLot(current, plotId, { fixedClient }));

  // With a campaign and a single plot, the crop and variety start from that plot's first crop of the campaign.
  function prefill(next) {
    if (!next.campaignId || next.plots.length !== 1) return;
    const { plotId } = next.plots[0];
    const { campaignId } = next;
    api(`plot-crops?plotId=${plotId}`).then(rows => {
      const crop = plotCropPrefill(rows, campaignId);
      if (crop) setForm(current => current.campaignId === campaignId && current.plots.length === 1 && current.plots[0].plotId === plotId
        ? { ...current, ...crop } : current);
    }).catch(cause => setError(cause.message));
  }
  const setWorked = (plotId, worked) => set({ plots: form.plots.map(row => row.plotId === plotId ? { ...row, worked } : row) });
  const setLine = (key, changes) => set({ lines: form.lines.map(line => line.key === key ? { ...line, ...changes } : line) });
  // The new line's input search gets the focus (S3); choosing its input moves the focus to the dose (S8).
  function addLine() {
    const line = newLine();
    set({ lines: [...form.lines, line] });
    focusLater(`bo-wo-line-${line.key}-input`);
  }

  async function save() {
    setError('');
    if (!form.plots.length) { setError('Selecciona al menos un lote.'); return; }
    setBusy(true);
    try {
      const saved = await send(record ? `work-orders/${record.id}` : 'work-orders', record ? 'PUT' : 'POST',
        orderPayload(form, { revision: record?.revision }), csrfToken);
      onSaved(saved, Boolean(record));
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  }

  const options = (rows, keep, label = row => row.name, detail = row => row.taxId ? `CUIT ${row.taxId}` : undefined) =>
    pickable(rows, keep).map(row => ({ value: row.id, label: pickerLabel(label(row), row), detail: detail(row) }));
  const inputOptions = options(refs.inputs, (record?.lines ?? []).map(line => line.inputId), row => rowLabel('inputs', row),
    row => [row.activeIngredient, displayUnit(row.unit)].filter(Boolean).join(' · '));
  const { firms } = clientFirms(pickable(refs['commercial-firms'], record?.firmId), clientId);
  const laborGroups = laborOptionGroups(pickable(refs['labor-types'], record?.laborTypeId)).map(group => ({
    ...group, options: group.options.map(option => ({ ...option, label: pickerLabel(option.label, byId(refs['labor-types'], option.value)) })),
  }));
  const lots = lotOptions(lotIndex, { clientId, chosen: form.plots.map(row => row.plotId), keep: keptPlots });
  const chosenPlots = form.plots.map(row => allPlots.find(plot => plot.id === row.plotId)).filter(Boolean);
  const groups = plotGroups(refs.fields.filter(field => chosenPlots.some(plot => plot.fieldId === field.id)), chosenPlots, '');
  const lotHint = plotsLoading ? 'Cargando lotes…' : client ? `Cliente: ${client.name}. Suma otros lotes de este cliente.`
    : `${lots.length} lotes. Busca por código, lote, campo o cliente.`;
  const total = workedTotal(form.plots);
  const ready = refs['commercial-firms'].length && refs['labor-types'].length && refs.contractors.length;
  const title = record ? `Editar orden ${orderLabel(firm, record.number)}` : 'Nueva orden de trabajo';
  const firmHint = firm ? `Se emitirá con el Nº ${firm.nextWorkOrderNumber}.`
    : client && !firms.length ? 'Este cliente aún no tiene firmas comerciales. Créala en Clientes.'
    : client ? 'El cliente tiene varias firmas: elige una.' : undefined;
  // An order written before staff existed keeps its free text until a staff member is chosen; a new order needs one.
  const note = responsibleNote(record, refs.engineers);
  const engineerHint = note.legacy ? `Registrado como texto: “${note.legacy}”. Elige a la persona de la lista para reemplazarlo; si no eliges, se conserva el texto.`
    : note.inactive ? `${note.inactive} ya no es un ingeniero activo: elige otro responsable.`
    : 'Ingenieros activos de Personal.';
  const crop = [nameOf(refs.crops, form.cropId), form.variety.trim()].filter(Boolean).join(' · ');

  // Enter completes a typed field and moves on instead of submitting; Ctrl+Enter submits. Typing never moves the focus;
  // a date counts as chosen only from the picker (a change without a key pressed), so typing its parts stays put.
  function sheetKey(event) {
    const { target } = event;
    if (event.key !== 'Enter') { if (target.type === 'date') typedDate.current = true; return; }
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      const formElement = target.closest('form');
      if (formElement && submitButton(formElement)) formElement.requestSubmit();
      return;
    }
    if (event.defaultPrevented || event.altKey || event.shiftKey || target.tagName !== 'INPUT' || ['checkbox', 'radio'].includes(target.type)) return;
    event.preventDefault();
    advance(target.id);
  }
  function sheetChange(event) {
    const { target } = event;
    if (target.value && (target.tagName === 'SELECT' || (target.type === 'date' && !typedDate.current))) advance(target.id);
  }

  return <section ref={sheet} className="bo-editor bo-order-form bo-wo-sheet" aria-labelledby="bo-wo-form-title"
    onKeyDown={sheetKey} onKeyUp={() => { typedDate.current = false; }} onChange={sheetChange}>
    <h2 id="bo-wo-form-title" className="bo-sr">{title}</h2>
    <ValidatedForm onSubmit={save}>
      <FormTopBar id="bo-wo-form" title={title} dirty={dirty} onDiscard={onCancel} busy={busy} disabled={!ready}
        submitLabel={busy ? 'Guardando…' : record ? 'Guardar cambios' : 'Emitir orden'} />
      <div className="bo-wo-head">
        {/* S1: the lot comes first; picking one adds it and leaves the search empty for the next one. */}
        <Cell span={3}><ComboField id="bo-wo-lot" label="Lote" noun="el lote" required={false} value="" onChange={chooseLot} onPick={advanceFrom('bo-wo-lot')} options={lots}
          placeholder="Lote, campo o cliente" hint={lotHint} /></Cell>
        {record ? <Cell span={3}><div className="bo-wo-fixed">
          <Readout label="Cliente">{client?.name ?? 'Sin referencia'}</Readout>
          <Readout label="Firma comercial">{firm?.name ?? 'Sin referencia'}</Readout>
          <p className="bo-hint">La firma y el número no cambian.</p></div></Cell>
          : <Cell span={3}><ComboField id="bo-wo-firm" label="Firma comercial" value={form.firmId} disabled={!client} onChange={firmId => set({ firmId })} onPick={advanceFrom('bo-wo-firm')}
            options={options(firms)} placeholder={client ? 'Nombre de la firma' : 'Elige el lote'} hint={firmHint} /></Cell>}
        <Cell span={2}><Field id="bo-wo-date" label="Fecha" noun="la fecha de la orden">
          <input id="bo-wo-date" type="date" value={form.issuedOn} required onChange={event => set({ issuedOn: event.target.value })} /></Field></Cell>
        <Cell span={4}><ComboField id="bo-wo-labor" label="Labor" value={form.laborTypeId} onChange={laborTypeId => set({ laborTypeId })} onPick={advanceFrom('bo-wo-labor')}
          options={laborGroups} placeholder="Nombre o abreviatura" /></Cell>
        <Cell span={2}><ComboField id="bo-wo-stage" label="Etapa" optional value={form.stageId} onChange={stageId => set({ stageId })} onPick={advanceFrom('bo-wo-stage')}
          options={options(refs.stages, record?.stageId)} none="Sin indicar" /></Cell>
        <Cell span={2}><ComboField id="bo-wo-contractor" label="Contratista" value={form.contractorId} onChange={contractorId => set({ contractorId })} onPick={advanceFrom('bo-wo-contractor')}
          options={options(refs.contractors, record?.contractorId)} placeholder="Contratista" /></Cell>
        <Cell span={2}><ComboField id="bo-wo-campaign" label="Campaña" optional value={form.campaignId} options={options(refs.campaigns, record?.campaignId)} none="Sin indicar"
          onChange={campaignId => { set({ campaignId }); prefill({ ...form, campaignId }); }} onPick={advanceFrom('bo-wo-campaign')}
          hint="Con un solo lote, completa el cultivo del lote." /></Cell>
        <Cell span={2}><ComboField id="bo-wo-crop" label="Cultivo" optional value={form.cropId} onChange={cropId => set({ cropId })} onPick={advanceFrom('bo-wo-crop')}
          options={options(refs.crops, record?.cropId)} none="Sin indicar" /></Cell>
        <Cell span={2}><Field id="bo-wo-variety" label="Variedad o híbrido" optional>
          <input id="bo-wo-variety" type="text" maxLength={200} value={form.variety} onChange={event => set({ variety: event.target.value })} /></Field></Cell>
        <Cell span={2}><ComboField id="bo-wo-engineer" label="Ingeniero responsable" optional={Boolean(note.legacy)} value={form.responsibleStaffId}
          onChange={responsibleStaffId => set({ responsibleStaffId })} onPick={advanceFrom('bo-wo-engineer')} placeholder="Ingeniero" hint={engineerHint}
          options={refs.engineers.map(row => ({ value: row.id, label: row.fullName, detail: [row.title, row.licenseNumber && `Matrícula ${row.licenseNumber}`].filter(Boolean).join(' · ') || undefined }))} /></Cell>
      </div>
      {!refs.engineers.length && <p className="bo-warning" role="status">Aún no hay ingenieros activos para elegir. Agrégalos en Administración › Personal con el rol Ingeniero y marcados como activos.{' '}
        {onOpenStaff && <button type="button" className="bo-link" onClick={onOpenStaff}>Ir a Personal</button>}</p>}

      <div className="bo-wo-body">
        <fieldset className="bo-group bo-wo-plots"><legend>Lotes</legend>
          {plotsLoading ? <Loading label="Cargando lotes…" />
            : !form.plots.length ? <p className="bo-muted">Busca un lote en “Lote”: se cargan su cliente, su firma, su última campaña con el cultivo y las ha. Luego puedes cambiar lo que haga falta.</p>
            : <>
              {/* S5: the client follows from the lots and is never edited here. */}
              <Readout label="Cliente">{client?.name ?? 'Sin referencia'}</Readout>
              <div className="bo-wo-plot-pick">
                {groups.map(({ field, plots }) =>
                  <section key={field.id} className="bo-field-group" aria-labelledby={`bo-wo-group-${field.id}`}>
                    <h3 id={`bo-wo-group-${field.id}`}>Campo {field.name}{field.locality ? <small>{field.locality}</small> : null}</h3>
                    <div className="bo-plots">{plots.map(plot => {
                      const id = `bo-wo-plot-${plot.id}`;
                      const row = form.plots.find(item => item.plotId === plot.id);
                      const workedId = `${id}-worked`;
                      const name = rowLabel('plots', plot);
                      // A chosen plot takes its worked area in the same row, like the workbook's Has / Has tarea columns.
                      return <div key={plot.id} className="bo-plot bo-plot-on">
                        <p className="bo-wo-plot-name"><span title={name}>{pickerLabel(name, plot)}</span> <small>{formatAmount(plot.areaHectares)} ha</small></p>
                        <div className="bo-wo-worked">
                          <Field id={workedId} label={`Has tarea de ${name}`} noun="las ha a trabajar">
                            <input id={workedId} type="number" min="0.0001" max="99999999.9999" step="0.0001" required value={row.worked}
                              onChange={event => setWorked(row.plotId, event.target.value)} /></Field>
                          {exceedsPlot(row.worked, plot.areaHectares) && <span className="bo-warning-inline" role="status">⚠ Supera la superficie ({formatAmount(plot.areaHectares)} ha).</span>}
                          <button type="button" className="bo-link" onClick={() => removeLot(plot.id)} aria-label={`Quitar lote ${name}`}>Quitar</button>
                        </div>
                      </div>;
                    })}</div>
                  </section>)}
              </div>
            </>}
          <p className="bo-total" role="status">Total a trabajar: <strong>{total} ha</strong> en {form.plots.length} {form.plots.length === 1 ? 'lote' : 'lotes'}</p>
        </fieldset>

        <fieldset className="bo-group bo-wo-inputs"><legend>Insumos</legend>
          {!form.lines.length ? <p className="bo-muted">Sin insumos.</p>
            : <div className="bo-wo-line-head" aria-hidden="true"><span>Producto</span><span>Dosis/ha</span><span>Unidad</span><span>Total</span><span /></div>}
          <ol className="bo-lines bo-wo-lines">{form.lines.map((line, index) => {
            const input = byId(refs.inputs, line.inputId);
            const lineTotalValue = input ? lineTotal(line.dose, total) : null;
            const warning = doseWarning(input && doseRange(line.dose, input), input);
            const id = `bo-wo-line-${line.key}`;
            return <li key={line.key} className="bo-line bo-wo-line">
              {/* A line left blank is skipped; one with a dose needs its input. */}
              <ComboField id={`${id}-input`} label={`Insumo ${index + 1}`} noun="el insumo" value={line.inputId} required={Boolean(line.dose.trim())}
                onChange={inputId => { setLine(line.key, { inputId }); if (inputId) focusLater(`${id}-dose`); }} options={inputOptions}
                placeholder="Nombre o principio activo" />
              <Field id={`${id}-dose`} label="Dosis por ha" noun="la dosis">
                <input id={`${id}-dose`} type="number" min="0.0001" max="99999999.9999" step="0.0001" required={Boolean(line.inputId)} value={line.dose}
                  onChange={event => setLine(line.key, { dose: event.target.value })} /></Field>
              <Readout label="Unidad">{input ? displayUnit(input.unit) : '—'}</Readout>
              <Readout label="Total">{lineTotalValue ? `${lineTotalValue} ${displayUnit(input.unit)}` : '—'}</Readout>
              <button type="button" className="bo-link" onClick={() => set({ lines: form.lines.filter(row => row.key !== line.key) })}
                aria-label={`Quitar insumo ${index + 1}`}>Quitar</button>
              {warning && <p className="bo-warning" role="status">⚠ {warning}</p>}
            </li>;
          })}</ol>
          <button type="button" className="bo-link" onClick={addLine}>Agregar insumo</button>
        </fieldset>

        <OrderChecks lines={form.lines} inputs={refs.inputs} worked={total} crop={crop} />
        <div className="bo-wo-notes">
          <Field id="bo-wo-notes" label="Observaciones" optional>
            <textarea id="bo-wo-notes" rows={2} maxLength={2000} value={form.observations} onChange={event => set({ observations: event.target.value })} /></Field>
        </div>
      </div>

      <div className="bo-wo-foot">
        <div className="bo-wo-foot-actions">
          {error && <p className="bo-error" role="alert">{error}</p>}
          {!ready && <p>Primero crea clientes, labores y contratistas.</p>}
          <div className="bo-actions"><button type="submit" disabled={busy || !ready}>{busy ? 'Guardando…' : record ? 'Guardar cambios' : 'Emitir orden'}</button>
            <button type="button" onClick={onCancel}>Cancelar</button></div>
        </div>
      </div>
    </ValidatedForm></section>;
}

// One OT with its plots and lines; emitida orders can be edited, completed or cancelled with a reason (an importada one is
// read-only, import-historical-orders S3). S9: the header
// data in a 2-3 column grid with the status pill (S7) and the actions, then the plots and the inputs side by side when
// the screen is wide.
function OrderDetail({ id, refs, csrfToken, onEdit, onBack, onChanged }) {
  const [order, setOrder] = useState(null);
  const [plots, setPlots] = useState([]);
  const [responsible, setResponsible] = useState(null);
  const [action, setAction] = useState(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      // The order shows once its plots are in too, so the plot table never lists them as missing.
      const loaded = await api(`work-orders/${id}`);
      const fieldIds = [...new Set(loaded.plots.map(row => row.fieldId))];
      setPlots((await Promise.all(fieldIds.map(fieldId => api(`plots?fieldId=${fieldId}`)))).flat());
      // The responsible's current title and licence, also when no longer active.
      setResponsible(loaded.responsibleStaffId ? await api(`staff/${loaded.responsibleStaffId}`).catch(() => null) : null);
      setOrder(loaded);
    } catch (cause) { setError(cause.message); }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  async function close() {
    setBusy(true); setError('');
    try {
      const body = action === 'cancel' ? { revision: order.revision, reason } : { revision: order.revision };
      const saved = await send(`work-orders/${id}/${action === 'cancel' ? 'cancel' : 'complete'}`, 'POST', body, csrfToken);
      setOrder(saved); setAction(null); setReason(''); onChanged();
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  }

  if (!order) return <section className="bo-list"><button type="button" className="bo-link" onClick={onBack}>← Volver al listado</button>
    {error ? <p className="bo-error" role="alert">{error}</p> : <p role="status">Cargando orden…</p>}</section>;
  const firm = byId(refs['commercial-firms'], order.firmId);
  const label = orderLabel(firm, order.number);
  const issued = editableOrder(order.status);
  const facts = [
    ['Firma comercial', firm?.name], ['Cliente', firm && nameOf(refs.clients, firm.clientId)], ['Fecha', displayDate(order.issuedOn)],
    ['Labor', laborLabel(byId(refs['labor-types'], order.laborTypeId))], ['Etapa', nameOf(refs.stages, order.stageId)],
    ['Contratista', nameOf(refs.contractors, order.contractorId)], ['Campaña', nameOf(refs.campaigns, order.campaignId)],
    ['Cultivo y variedad', [nameOf(refs.crops, order.cropId), order.variety].filter(Boolean).join(' · ')],
    ['Ingeniero responsable', responsibleLabel(responsible, order.responsibleEngineer)],
  ];
  const none = <span className="bo-muted">Sin indicar</span>;
  const shown = value => value === null || value === undefined || value === '' ? none : value;
  const dash = <span className="bo-muted">—</span>;
  return <div className="bo-stack bo-wo-detail">
    <div className="bo-section-head"><button type="button" className="bo-link" onClick={onBack}>← Volver al listado</button></div>
    <section className="bo-list bo-wo-summary" aria-labelledby="bo-wo-detail-title">
      <div className="bo-wo-summary-head">
        <div className="bo-wo-heading">
          <h2 id="bo-wo-detail-title">Orden {label} <OrderStatus status={order.status} /></h2>
          {isImported(order.status) && <p className="bo-hint">Viene de la planilla de registros: no se puede editar, marcar realizada ni cancelar.</p>}
          {order.status === 'cancelada' && <p className="bo-wo-reason">Motivo de la cancelación: {shown(order.cancelReason)}</p>}
        </div>
        <div className="bo-wo-actions">
          {issued && <><button type="button" className="bo-link" onClick={() => onEdit(order)}>Editar</button>
            <button type="button" className="bo-link" onClick={() => { setAction('complete'); setError(''); }}>Marcar realizada</button>
            <button type="button" className="bo-link" onClick={() => { setAction('cancel'); setError(''); }}>Cancelar orden</button></>}
          <PrintLink id={order.id} label={`Imprimir o guardar en PDF la orden ${label}`} />
        </div>
      </div>
      <dl className="bo-wo-facts">{facts.map(([term, value]) => <div key={term}><dt>{term}</dt><dd>{shown(value)}</dd></div>)}
        <div className="bo-wo-wide"><dt>Observaciones</dt><dd>{shown(order.observations)}</dd></div></dl>
    </section>
    {error && <p className="bo-error" role="alert">{error}</p>}
    {action && <section className="bo-editor"><h2>{action === 'cancel' ? 'Cancelar orden' : 'Marcar como realizada'}</h2>
      <ValidatedForm onSubmit={close}>
        {action === 'cancel' ? <Field id="bo-wo-reason" label="Motivo de la cancelación" hint="La orden conserva su número y sigue en el listado.">{hintId =>
          <textarea id="bo-wo-reason" rows={3} maxLength={2000} required value={reason} aria-describedby={hintId} onChange={event => setReason(event.target.value)} />}</Field>
          : <p>La orden {label} pasará a Realizada y ya no se podrá editar.</p>}
        <div className="bo-actions"><button type="submit" disabled={busy}>{busy ? 'Guardando…' : action === 'cancel' ? 'Confirmar cancelación' : 'Confirmar realizada'}</button>
          <button type="button" onClick={() => setAction(null)}>Volver</button></div>
      </ValidatedForm></section>}
    <div className="bo-wo-tables">
      <section className="bo-list" aria-labelledby="bo-wo-detail-plots"><h2 id="bo-wo-detail-plots">Lotes</h2>
        <table className="bo-table bo-compact"><thead><tr><th>Campo</th><th>Lote / código</th><th className="bo-num">Has</th><th className="bo-num">Has tarea</th></tr></thead>
          <tbody>{order.plots.map(row => {
            const plot = byId(plots, row.plotId);
            return <tr key={row.plotId}><td data-label="Campo">{nameOf(refs.fields, row.fieldId) ?? 'Sin referencia'}</td>
              <td data-label="Lote / código">{plot ? rowLabel('plots', plot) : 'Sin referencia'}</td>
              <td data-label="Has" className="bo-num">{formatAmount(row.areaHectares)}</td>
              <td data-label="Has tarea" className="bo-num">{formatAmount(row.workedAreaHectares)}
                {row.workedAreaExceedsPlot && <span className="bo-warning-inline">⚠ Supera la superficie del lote</span>}</td></tr>;
          })}</tbody></table>
        <p className="bo-total">Total a trabajar: <strong>{formatAmount(workedTotal(order.plots.map(row => ({ worked: row.workedAreaHectares }))))} ha</strong></p>
      </section>
      <section className="bo-list" aria-labelledby="bo-wo-detail-inputs"><h2 id="bo-wo-detail-inputs">Insumos</h2>
        {!order.lines.length ? <p className="bo-empty">Esta orden no tiene insumos.</p> :
          <table className="bo-table bo-compact"><thead><tr><th>Producto</th><th>Formulación</th><th className="bo-num">Orden de mezcla</th>
            <th className="bo-num">Dosis/ha</th><th>Unidad</th><th className="bo-num">Total</th><th>Cono hueco</th></tr></thead>
            <tbody>{order.lines.map(line => {
              const input = byId(refs.inputs, line.inputId);
              return <tr key={line.id}><td data-label="Producto">{input?.commercialName ?? 'Sin referencia'}</td>
                <td data-label="Formulación">{input?.formulation || dash}</td>
                <td data-label="Orden de mezcla" className="bo-num">{input?.mixOrder ?? dash}</td>
                <td data-label="Dosis/ha" className="bo-num">{formatAmount(line.dosePerHectare)}
                  {line.doseOutOfRange && <span className="bo-warning-inline">⚠ Fuera de rango</span>}</td>
                <td data-label="Unidad">{displayUnit(`${line.unit}/ha`)}</td>
                <td data-label="Total" className="bo-num">{formatAmount(line.total)} {displayUnit(line.unit)}</td>
                <td data-label="Cono hueco">{input?.hollowCone ? 'Sí' : <span className="bo-muted">No</span>}</td></tr>;
            })}</tbody></table>}
      </section>
    </div>
  </div>;
}

// Work orders (S5): list with search, firm and status filters, alta, detail, edit, complete, cancel and print. The list
// reads pages of orderPageSize; "Cargar más" appends the next one and any filter or search starts again (S3). Every
// column header sorts the whole filtered list on the server (round-density S17); a new order also starts again, and
// "Cargar más" keeps it. The list shows as a table or as cards (S16); the cards order with "Ordenar por".
export default function WorkOrdersSection({ identity, navigate }) {
  const [refs, setRefs] = useState(() => Object.fromEntries(references.map(key => [key, []])));
  const [pages, dispatchPages] = useReducer(orderPagesReducer, orderPagesIdle);
  const orders = pages.rows;
  const paging = orderPagesView(pages);
  const [filters, setFilters] = useState({ firmId: '', status: '', q: '' });
  const [sort, setSort] = useState(defaultOrderSort);
  const { view: listView, setView: setListView } = useSectionLayout('work-orders');
  const [term, setTerm] = useState('');
  const request = useRef(0);
  // view: { mode: 'list' } | { mode: 'detail', id } | { mode: 'form', record }
  const [view, setView] = useState({ mode: 'list' });
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  // S5: the list and the form wait for their first load and block while they reload.
  const [loaded, setLoaded] = useState({ refs: false, orders: false });
  const [refsLoading, trackRefs] = usePending();
  const [ordersLoading, trackOrders] = usePending();

  const loadRefs = useCallback(() => trackRefs((async () => {
    try { setRefs(Object.fromEntries(await Promise.all(references.map(async key => [key, await api(referencePaths[key] ?? key)])))); }
    catch (cause) { setError(cause.message); }
    finally { setLoaded(current => ({ ...current, refs: true })); }
  })()), [trackRefs]);
  // Only the latest request updates the list, so a slow earlier search (or page) cannot overwrite a newer one.
  const loadOrders = useCallback(() => trackOrders((async () => {
    const current = ++request.current;
    dispatchPages({ type: 'load' });
    try {
      const { data, total } = await apiPage(orderQuery({ ...filters, sort: sort.key, dir: sort.dir, limit: orderPageSize, offset: 0 }));
      if (current === request.current) { dispatchPages({ type: 'page', rows: data, total, offset: 0 }); setError(''); }
    } catch (cause) { if (current === request.current) { dispatchPages({ type: 'failed' }); setError(cause.message); } }
    finally { if (current === request.current) setLoaded(state => ({ ...state, orders: true })); }
  })()), [filters, sort, trackOrders]);
  async function loadMore() {
    const current = ++request.current;
    const offset = paging.nextOffset;
    dispatchPages({ type: 'more' });
    try {
      const { data, total } = await apiPage(orderQuery({ ...filters, sort: sort.key, dir: sort.dir, limit: orderPageSize, offset }));
      if (current === request.current) dispatchPages({ type: 'page', rows: data, total, offset });
    } catch (cause) { if (current === request.current) { dispatchPages({ type: 'failed' }); setError(cause.message); } }
  }
  useEffect(() => { loadRefs(); }, [loadRefs]);
  useEffect(() => { loadOrders(); }, [loadOrders]);
  // The search is sent 300 ms after the last keystroke.
  useEffect(() => {
    const timer = setTimeout(() => setFilters(current => current.q === term ? current : { ...current, q: term }), 300);
    return () => clearTimeout(timer);
  }, [term]);

  function saved(order, edited) {
    const firm = byId(refs['commercial-firms'], order.firmId);
    setNotice(`Orden ${orderLabel(firm, order.number)} ${edited ? 'actualizada' : 'emitida'}.`);
    setView({ mode: 'detail', id: order.id });
    loadOrders(); loadRefs();
  }
  const show = next => { setView(next); setNotice(''); setError(''); };

  const firmOptions = refs['commercial-firms'].map(row => ({ value: row.id, label: row.name, detail: row.taxId ? `CUIT ${row.taxId}` : undefined }));
  const refsReady = loaded.refs && !refsLoading;
  return <>
    <SectionHeader identity={identity} title="Órdenes de trabajo" count={view.mode === 'list' && loaded.orders ? paging.total : undefined}
      description="Cada orden se numera por firma comercial. Una orden cancelada conserva su número y sigue en el listado." />
    {notice && <p className="bo-notice" role="status">{notice}</p>}
    {error && <p className="bo-error" role="alert">{error}</p>}
    {view.mode === 'form' && <Busy ready={loaded.refs} busy={refsLoading} label="Cargando catálogos de la orden…">
      <OrderForm key={view.record?.id ?? 'new'} record={view.record} refs={refs} csrfToken={identity.csrfToken}
        onSaved={saved} onCancel={() => show(view.record ? { mode: 'detail', id: view.record.id } : { mode: 'list' })}
        onOpenStaff={navigate && (() => navigate('staff'))} /></Busy>}
    {view.mode === 'detail' && <OrderDetail key={view.id} id={view.id} refs={refs} csrfToken={identity.csrfToken}
      onBack={() => show({ mode: 'list' })} onEdit={record => { formFocus.request(); show({ mode: 'form', record }); }} onChanged={loadOrders} />}
    {view.mode === 'list' && <section className="bo-list bo-wo-list" aria-label="Listado de órdenes de trabajo">
      <div className="bo-section-head"><h2>Órdenes</h2><div>
        <button type="button" disabled={!refsReady} onClick={() => { formFocus.request(); show({ mode: 'form', record: null }); }}>Nueva orden</button>
        <button type="button" disabled={refsLoading || ordersLoading} onClick={() => { setNotice(''); loadOrders(); loadRefs(); }}>Actualizar</button>
        <ViewToggle id="bo-view-work-orders" view={listView} onChange={setListView} /></div></div>
      <div className="bo-filters">
        <Field id="bo-wo-filter-q" label="Buscar" optional hint="Número, firma, campo, lote o código de lote.">{hintId =>
          <input id="bo-wo-filter-q" type="search" value={term} aria-describedby={hintId} onChange={event => setTerm(event.target.value)} />}</Field>
        <ComboField id="bo-wo-filter-firm" label="Firma" required={false} value={filters.firmId} options={firmOptions} none="Todas"
          onChange={firmId => setFilters(current => ({ ...current, firmId }))} />
        <Select id="bo-wo-filter-status" label="Estado" required={false} value={filters.status} options={statusFilters} placeholder="Todos"
          onChange={status => setFilters(current => ({ ...current, status }))} />
        {/* S17: the cards have no column headers, so they order here, with the same keys. */}
        {listView === 'cards' && <Field id="bo-wo-sort" label="Ordenar por">{hintId =>
          <select id="bo-wo-sort" value={`${sort.key}:${sort.dir}`} aria-describedby={hintId}
            onChange={event => setSort(readOrderSortOption(event.target.value))}>{optionNodes(orderSortOptions)}</select>}</Field>}
      </div>
      <Busy ready={loaded.orders && loaded.refs} busy={ordersLoading || refsLoading} label="Cargando órdenes…">
      {!orders.length ? <p className="bo-empty">{filters.firmId || filters.status || filters.q.trim() ? 'Ninguna orden coincide con la búsqueda o los filtros.' : 'Aún no hay órdenes de trabajo. Emite la primera con “Nueva orden”.'}</p> :
        <table className={tableViewClass(listView, 'bo-table bo-orders')}><thead><tr>{orderSortColumns.map(column => {
          const { ariaSort, arrow } = sortState(sort, column.key);
          return <th key={column.key} aria-sort={ariaSort}><button type="button" id={`bo-wo-sort-${column.key}`} className="bo-sort"
            onClick={() => setSort(current => nextOrderSort(current, column.key))}>{column.label}
            <span className="bo-sort-arrow" aria-hidden="true">{arrow}</span></button></th>;
        })}<th><span className="bo-sr">Acciones</span></th></tr></thead>
          <tbody>{orders.map(order => {
            const firm = byId(refs['commercial-firms'], order.firmId);
            return <tr key={order.id}>
              <td data-label="Nº"><button type="button" className="bo-link" onClick={() => show({ mode: 'detail', id: order.id })}><Breakable text={orderLabel(firm, order.number)} /></button></td>
              <td data-label="Fecha" className="bo-nowrap">{displayDate(order.issuedOn)}</td>
              <td data-label="Firma">{firm ? <Breakable text={firm.name} /> : 'Sin referencia'}</td>
              <td data-label="Labor">{laborLabel(byId(refs['labor-types'], order.laborTypeId))}</td>
              <td data-label="Campos">{fieldNames(refs.fields, order.fieldIds)}</td>
              <td data-label="Estado" className="bo-nowrap"><OrderStatus status={order.status} /></td>
              <td data-label="PDF"><PrintLink compact id={order.id} label={`Imprimir o guardar en PDF la orden ${orderLabel(firm, order.number)}`} /></td>
            </tr>;
          })}</tbody></table>}
      {orders.length > 0 && <div className="bo-wo-paging" id="bo-wo-paging">
        <p className="bo-list-note" id="bo-wo-paging-count" role="status">{paging.label}</p>
        {paging.hasMore && <button type="button" id="bo-wo-more" disabled={pages.more} onClick={loadMore}>{pages.more ? 'Cargando…' : 'Cargar más'}</button>}
      </div>}
      </Busy>
    </section>}
  </>;
}
