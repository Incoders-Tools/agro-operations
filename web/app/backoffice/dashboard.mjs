// "Tablero" (odd/tasks/round-density-notes-dashboard.md, S22, L3): pure helpers of the plot dashboard. It reads only the
// existing endpoints (the plot's work orders and their details, its plot crops and the catalogs), computes everything in
// the browser and draws hand-made SVG. Period A and period B are each a campaign or a date range; every figure compares them.

import { seasonYears } from './field-notebook.mjs';
import { fold } from './schema.mjs';
import { displayUnit } from './units.mjs';
import { displayDate, laborLabel } from './work-orders.mjs';

const text = value => value == null ? '' : String(value);
const number = value => value === null || value === undefined || value === '' ? null : Number(value);
const round = (value, digits = 4) => Math.round(value * 10 ** digits) / 10 ** digits;

export const dashboardBanner = 'Tablero de demostración: combina datos reales de las órdenes con valores de ejemplo donde todavía no hay registros. '
  + 'Sirve para mostrar qué análisis se pueden hacer.';

/** The mark of an illustrative value in the charts and tables. */
export const exampleLabel = 'dato de ejemplo';

// Periods. The campaign catalog has no dates, so the rule is (also in docs/help/tablero.md):
// 1. an order that carries a campaign belongs to that campaign, whatever its date;
// 2. an order without a campaign belongs to the campaign whose dates hold its issue date: the campaign's own dates when the
//    catalog ever has them (startsOn, endsOn), else the agricultural season of its name, July 1 of the first year to June
//    30 of the second ("2023/2024", "Campaña 23-24"; a single year "2024" is the season that ends in it);
// 3. a date range holds every order issued between Desde and Hasta, both included, whatever its campaign.
// Cancelled orders are left out before any of this (the section never reads them as facts).

/** The July 1 to June 30 season of a campaign name; null when the name has no year. */
export function seasonRange(name) {
  const years = seasonYears(name);
  if (!years) return null;
  const start = years.start === years.end ? years.end - 1 : years.start;
  return { from: `${start}-07-01`, to: `${years.end}-06-30` };
}

/** The dates of a campaign: its own when it has both, else the season of its name; null when neither exists. */
export function campaignRange(campaign) {
  if (!campaign) return null;
  if (campaign.startsOn && campaign.endsOn) return { from: text(campaign.startsOn), to: text(campaign.endsOn) };
  return seasonRange(campaign.name);
}

const within = (date, range) => Boolean(range && date) && date >= range.from && date <= range.to;
const byId = (rows, id) => (rows ?? []).find(row => row.id === id);

// Newest season first; campaigns without years after the dated ones, by name.
function newestFirst(a, b) {
  const ya = seasonYears(a.name);
  const yb = seasonYears(b.name);
  return Number(!ya) - Number(!yb) || (yb?.end ?? 0) - (ya?.end ?? 0) || (yb?.start ?? 0) - (ya?.start ?? 0)
    || text(a.name).localeCompare(text(b.name), 'es');
}
export const campaignsNewestFirst = campaigns => [...(campaigns ?? [])].sort(newestFirst);
const oldestFirst = (a, b) => Number(!seasonYears(a.name)) - Number(!seasonYears(b.name)) || -newestFirst(a, b);

/** The campaign of an order: its own, else the campaign whose dates hold its issue date (rule 2); null when none does. */
export function orderCampaign(fact, campaigns) {
  if (fact.campaignId) return fact.campaignId;
  return campaignsNewestFirst(campaigns).find(campaign => within(fact.issuedOn, campaignRange(campaign)))?.id ?? null;
}

/** Whether an order belongs to a period ({ kind: 'campaign', campaignId } or { kind: 'range', from, to }). */
export function inPeriod(fact, period, campaigns) {
  if (!period) return false;
  if (period.kind === 'range') return within(fact.issuedOn, period);
  if (fact.campaignId) return fact.campaignId === period.campaignId;
  return within(fact.issuedOn, campaignRange(byId(campaigns, period.campaignId)));
}

/** The period of the filter form ({ mode, campaignId, from, to }), or null with the reason it is not complete. */
export function periodFromForm(form) {
  if (form?.mode === 'range') {
    if (!form.from || !form.to) return { period: null, problem: 'Indica Desde y Hasta.' };
    if (form.from > form.to) return { period: null, problem: 'Desde debe ser anterior o igual a Hasta.' };
    return { period: { kind: 'range', from: form.from, to: form.to }, problem: null };
  }
  if (!form?.campaignId) return { period: null, problem: 'Elige una campaña.' };
  return { period: { kind: 'campaign', campaignId: form.campaignId }, problem: null };
}

/** The title of a period: the campaign name, or "dd/mm/yyyy – dd/mm/yyyy". */
export function periodLabel(period, campaigns) {
  if (!period) return 'Sin definir';
  if (period.kind === 'range') return `${displayDate(period.from)} – ${displayDate(period.to)}`;
  return byId(campaigns, period.campaignId)?.name ?? 'Campaña sin referencia';
}

/** The summary of a period card header, "2022-23 · 1 orden": its title and its orders; null while the period is incomplete. */
export function periodHeading(form, facts, campaigns) {
  const { period } = periodFromForm(form);
  if (!period) return null;
  const count = facts.filter(fact => inPeriod(fact, period, campaigns)).length;
  return `${periodLabel(period, campaigns)} · ${count} ${count === 1 ? 'orden' : 'órdenes'}`;
}

/** The campaigns of a period, oldest first: its own campaign, or every campaign whose dates overlap the range. */
export function periodCampaignIds(period, campaigns) {
  if (!period) return [];
  if (period.kind === 'campaign') return [period.campaignId];
  return [...campaigns].sort(oldestFirst).filter(campaign => {
    const range = campaignRange(campaign);
    return range && range.from <= period.to && range.to >= period.from;
  }).map(campaign => campaign.id);
}

const campaignForm = campaignId => ({ mode: 'campaign', campaignId: campaignId ?? '', from: '', to: '' });

/**
 * The default periods: A the newest campaign with orders of the plot and B the one before it. Missing ones come from the
 * plot's crops, then from the catalog, newest first.
 */
export function defaultPeriods(facts, campaigns, plotCrops) {
  const sorted = campaignsNewestFirst(campaigns);
  const withOrders = new Set(facts.map(fact => orderCampaign(fact, campaigns)).filter(Boolean));
  const withCrops = new Set((plotCrops ?? []).map(row => row.campaignId));
  const ids = [...sorted.filter(row => withOrders.has(row.id)), ...sorted.filter(row => withCrops.has(row.id)), ...sorted].map(row => row.id);
  const [a, b] = [...new Set(ids)];
  return { a: campaignForm(a), b: campaignForm(b) };
}

// Orders

/**
 * What the dashboard needs of one order for this plot: from its detail, the worked area of this plot, its campaign, crop
 * and product lines; a list summary (its detail could not be read) has only the date and the labor.
 */
export function orderFacts(order, plotId) {
  const worked = order.plots?.find(row => row.plotId === plotId)?.workedAreaHectares;
  return {
    id: order.id, issuedOn: text(order.issuedOn), laborTypeId: order.laborTypeId, campaignId: order.campaignId ?? null, cropId: order.cropId ?? null,
    worked: number(worked),
    lines: (order.lines ?? []).map(line => ({ inputId: line.inputId, dose: Number(line.dosePerHectare), unit: line.unit })),
  };
}

/** Every summary of a paged list: pages of `limit` from offset 0 until the total (or a short page without one). */
export async function readAllPages(readPage, limit = 500) {
  const rows = [];
  for (;;) {
    const { data, total } = await readPage(rows.length, limit);
    rows.push(...data);
    if (!data.length || (total !== null && total !== undefined ? rows.length >= total : data.length < limit)) return rows;
  }
}

/** `run` over every item, at most `limit` at a time, results in item order; a failed item gives fallback(item). */
export async function mapLimit(items, limit, run, fallback) {
  const out = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next;
      next += 1;
      try { out[index] = await run(items[index]); } catch { out[index] = fallback(items[index]); }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

// Inputs. Quantities in different units never add up, so each unit family has its own pie: volumes in litres (cc and ml
// converted), masses in kilograms (g and t converted), and any other unit on its own.

const volume = { l: 1, lt: 1, lts: 1, litro: 1, litros: 1, cc: 0.001, ml: 0.001, cm3: 0.001 };
const mass = { kg: 1, kgs: 1, kilo: 1, kilos: 1, g: 0.001, gr: 0.001, grs: 0.001, t: 1000, tn: 1000, tm: 1000, ton: 1000 };

/** The unit family of a line's unit and the factor that converts it: { unit: 'L' | 'kg' | <unit>, factor }. */
export function unitFamily(unit) {
  const key = fold(unit).trim().replace(/\.$/, '');
  if (!key) return { unit: 'sin unidad', factor: 1 };
  if (volume[key] !== undefined) return { unit: 'L', factor: volume[key] };
  if (mass[key] !== undefined) return { unit: 'kg', factor: mass[key] };
  return { unit: displayUnit(text(unit).trim()), factor: 1 };
}

/**
 * The products used in the orders, one row per product and unit family: quantity = dose × worked area of this plot (an
 * order without a worked area adds no quantity), and how many lines applied it. Largest quantity first.
 */
export function inputUsage(facts, inputs) {
  const rows = new Map();
  for (const fact of facts) {
    for (const line of fact.lines) {
      const family = unitFamily(line.unit);
      const key = `${line.inputId}|${family.unit}`;
      const row = rows.get(key) ?? { key, inputId: line.inputId, name: byId(inputs, line.inputId)?.commercialName ?? 'Sin referencia', unit: family.unit,
        quantity: 0, applications: 0 };
      if (fact.worked !== null && Number.isFinite(line.dose)) row.quantity = round(row.quantity + line.dose * fact.worked * family.factor);
      row.applications += 1;
      rows.set(key, row);
    }
  }
  return [...rows.values()].sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name, 'es'));
}

/** The usage rows per unit family: the family with more products first, then by unit. */
export function usageByUnit(usage) {
  const groups = new Map();
  for (const row of usage) groups.set(row.unit, [...(groups.get(row.unit) ?? []), row]);
  return [...groups].map(([unit, items]) => ({ unit, items }))
    .sort((a, b) => b.items.length - a.items.length || a.unit.localeCompare(b.unit, 'es', { sensitivity: 'base' }));
}

/** A pie's slices: the `top` largest quantities and the rest as one "Otros" slice, each with its share of the total. */
export function pieSlices(items, top = 6) {
  const shown = items.filter(item => item.quantity > 0).sort((a, b) => b.quantity - a.quantity);
  const slices = shown.slice(0, top).map(item => ({ ...item }));
  const rest = shown.slice(top);
  if (rest.length) slices.push({ key: 'other', name: 'Otros', quantity: round(rest.reduce((sum, item) => sum + item.quantity, 0)), other: true, count: rest.length });
  const total = slices.reduce((sum, slice) => sum + slice.quantity, 0);
  return slices.map(slice => ({ ...slice, share: slice.quantity / total }));
}

/** One colour per product across both pies (1 to 6, by combined quantity); "Otros" has its own. */
export function sliceColors(...pies) {
  const totals = new Map();
  for (const slice of pies.flat()) if (!slice.other) totals.set(slice.key, (totals.get(slice.key) ?? 0) + slice.quantity);
  const colors = new Map([...totals].sort((a, b) => b[1] - a[1]).map(([key], index) => [key, (index % 6) + 1]));
  colors.set('other', 'other');
  return colors;
}

// Board layout (round-polish S6). From 1280 px the cards share a 12-column grid: the first unit family of Insumos
// utilizados (7) beside Rendimiento (5), the second family beside Labores por tipo; with one family Labores takes the
// next full row, and any further family a full row of its own. Below 1280 px every card is one column.

/** The cards of the board in order, each with its column span: { kind: 'inputs', unit } | { kind: 'yields' | 'labors' }. */
export function boardSlots(units) {
  const [first = null, second, ...rest] = units;
  const slots = [{ kind: 'inputs', unit: first, span: 7 }, { kind: 'yields', span: 5 }];
  if (second === undefined) slots.push({ kind: 'labors', span: 12 });
  else slots.push({ kind: 'inputs', unit: second, span: 7 }, { kind: 'labors', span: 5 });
  return [...slots, ...rest.map(unit => ({ kind: 'inputs', unit, span: 12 }))];
}

/** The series a bar row draws: those with a value (zero counts); a row without any draws the first one, as "—". */
export function shownSeries(values, series) {
  const shown = series.filter(item => values[item.key]?.value !== null && values[item.key]?.value !== undefined);
  return shown.length ? shown : series.slice(0, 1);
}

// Labors and KPIs

/** Orders per labor type in A and in B, the most frequent first. */
export function laborCounts(factsA, factsB, labors) {
  const rows = new Map();
  const add = (facts, side) => facts.forEach(fact => {
    const row = rows.get(fact.laborTypeId) ?? { id: fact.laborTypeId, name: laborLabel(byId(labors, fact.laborTypeId)), a: 0, b: 0 };
    row[side] += 1;
    rows.set(fact.laborTypeId, row);
  });
  add(factsA, 'a');
  add(factsB, 'b');
  return [...rows.values()].sort((x, y) => y.a + y.b - (x.a + x.b) || x.name.localeCompare(y.name, 'es'));
}

/** A period's figures: labors (orders), treated hectares (worked area of the orders with inputs) and distinct inputs. */
export function periodSummary(facts) {
  const treated = facts.filter(fact => fact.lines.length && fact.worked !== null);
  return {
    labors: facts.length, hectares: round(treated.reduce((sum, fact) => sum + fact.worked, 0)),
    inputs: new Set(facts.flatMap(fact => fact.lines.map(line => line.inputId))).size,
  };
}

/** The change of A against B in percent; 0 when both are zero, null when B is zero and A is not (no base). */
export function percentDelta(a, b) {
  if (!b) return a ? null : 0;
  return ((a - b) / b) * 100;
}

const percentFormat = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 });
/** "+20 %", "−12,3 %", "0 %"; "Sin base en B" when B is zero. */
export function deltaLabel(delta) {
  if (delta === null) return 'Sin base en B';
  if (!delta) return '0 %';
  return `${delta > 0 ? '+' : '−'}${percentFormat.format(Math.abs(delta))} %`;
}

// Yields. A campaign without any stored yield gets an illustrative value per crop: a typical kg/ha range of the crop and
// a fraction seeded by plot, campaign and crop, so it never changes between reloads.

const profiles = [
  { words: ['forraj', 'pastura', 'alfalfa', 'festuca', 'agropiro', 'pradera', 'moha'], forage: [7000, 13000] },
  { words: ['verdeo', 'avena', 'raigras', 'ryegrass', 'centeno', 'triticale'], forage: [3500, 7000] },
  { words: ['soja'], grain: [2600, 3800] },
  { words: ['maiz'], grain: [6500, 10500] },
  { words: ['trigo'], grain: [2800, 4600] },
  { words: ['girasol'], grain: [1800, 2800] },
  { words: ['sorgo'], grain: [4500, 7500] },
  { words: ['cebada'], grain: [3200, 5000] },
];
const generic = { grain: [3000, 5000] };

/** A number in [0, 1) from a text (FNV-1a), the same on every load. */
function seededFraction(seed) {
  let hash = 0x811c9dc5;
  for (const char of seed) { hash ^= char.codePointAt(0); hash = Math.imul(hash, 0x01000193) >>> 0; }
  return hash / 2 ** 32;
}
const inRange = ([min, max], fraction) => Math.round((min + fraction * (max - min)) / 10) * 10;

/** The illustrative { grain, forage } kg/ha of a crop in a campaign of a plot; the side the crop does not yield is null. */
export function illustrativeYield(plotId, campaignId, crop) {
  const name = fold(crop?.name);
  const profile = profiles.find(item => item.words.some(word => name.includes(word))) ?? generic;
  const fraction = seededFraction(`${plotId}|${campaignId}|${crop?.id ?? ''}`);
  return { grain: profile.grain ? inRange(profile.grain, fraction) : null, forage: profile.forage ? inRange(profile.forage, fraction) : null };
}

/**
 * The yield rows of the plot, oldest campaign first, one per crop: every campaign of its plot crops plus `campaignIds`
 * (campaigns with orders, periods A and B). Stored yields show as they are; a campaign with no stored yield at all gets
 * illustrative values for each of its crops (or for the crop of its orders, `orderCrops`), marked `example`.
 */
export function yieldRows({ plotId, plotCrops = [], campaigns = [], crops = [], campaignIds = [], orderCrops = new Map() }) {
  const ids = new Set([...plotCrops.map(row => row.campaignId), ...campaignIds].filter(Boolean));
  const listed = [...ids].map(id => byId(campaigns, id) ?? { id, name: 'Campaña sin referencia' }).sort(oldestFirst);
  return listed.flatMap(campaign => {
    const own = plotCrops.filter(row => row.campaignId === campaign.id).sort((a, b) => Number(a.position) - Number(b.position));
    const stored = own.some(row => row.grainYieldKgHa != null || row.forageBiomassKgHa != null);
    const sources = own.length ? own.map(row => ({ crop: byId(crops, row.cropId), position: Number(row.position), row }))
      : [{ crop: byId(crops, orderCrops.get(campaign.id)), position: 1, row: null }];
    return sources.map(({ crop, position, row }) => {
      const base = { key: `${campaign.id}|${position}`, campaignId: campaign.id, campaign: campaign.name, crop: crop?.name ?? 'Sin cultivo cargado', position };
      if (stored) return { ...base, grain: number(row.grainYieldKgHa), forage: number(row.forageBiomassKgHa), example: false };
      return { ...base, ...illustrativeYield(plotId, campaign.id, crop), example: true };
    });
  });
}

/**
 * One yield value of a chart: { value, example }, where `example` holds only when an example value is shown (an empty
 * value of an example row is just "—", not "dato de ejemplo").
 */
export const yieldValue = (value, example) => {
  const shown = value === null || value === undefined ? null : value;
  return { value: shown, example: Boolean(example) && shown !== null };
};

/** The average of `key` ('grain' or 'forage') over the rows that have it, and whether an example value is part of it. */
export function averageYield(rows, key) {
  const valued = rows.filter(row => row[key] !== null && row[key] !== undefined);
  if (!valued.length) return { value: null, count: 0, example: false };
  return { value: Math.round(valued.reduce((sum, row) => sum + row[key], 0) / valued.length), count: valued.length, example: valued.some(row => row.example) };
}

/** The crop most orders of each campaign name, for a campaign without plot crops. */
export function orderCropsByCampaign(facts, campaigns) {
  const counts = new Map();
  for (const fact of facts) {
    const campaignId = orderCampaign(fact, campaigns);
    if (!campaignId || !fact.cropId) continue;
    const crops = counts.get(campaignId) ?? new Map();
    crops.set(fact.cropId, (crops.get(fact.cropId) ?? 0) + 1);
    counts.set(campaignId, crops);
  }
  return new Map([...counts].map(([campaignId, crops]) => [campaignId, [...crops].sort((a, b) => b[1] - a[1])[0][0]]));
}

// SVG geometry. Angles in radians, clockwise from 12 o'clock (-π/2), as the SVG y axis points down.

/** The start and end angle of each value's slice; the last ends exactly one full turn after the first starts. */
export function pieGeometry(values) {
  const total = values.reduce((sum, value) => sum + value, 0);
  if (!(total > 0)) return [];
  const first = -Math.PI / 2;
  let start = first;
  return values.map((value, index) => {
    const end = index === values.length - 1 ? first + 2 * Math.PI : start + (value / total) * 2 * Math.PI;
    const slice = { start, end };
    start = end;
    return slice;
  });
}

const coordinate = value => {
  const rounded = Math.round(value * 100) / 100;
  return String(Object.is(rounded, -0) ? 0 : rounded);
};

/** The SVG path of a slice: a wedge from the centre; a whole turn is a circle drawn as two half arcs. */
export function slicePath(cx, cy, r, start, end) {
  const c = coordinate;
  if (end - start >= 2 * Math.PI - 1e-9) return `M${c(cx)} ${c(cy - r)}A${c(r)} ${c(r)} 0 1 1 ${c(cx)} ${c(cy + r)}A${c(r)} ${c(r)} 0 1 1 ${c(cx)} ${c(cy - r)}Z`;
  const point = angle => `${c(cx + r * Math.cos(angle))} ${c(cy + r * Math.sin(angle))}`;
  return `M${c(cx)} ${c(cy)}L${point(start)}A${c(r)} ${c(r)} 0 ${end - start > Math.PI ? 1 : 0} 1 ${point(end)}Z`;
}
