import test from 'node:test';
import assert from 'node:assert/strict';
import { brandName, brandTagline, brandTitle } from '../app/backoffice/brand.mjs';
import {
  groupOf, groupOpen, landingSection, menuReducer, menuStorageKey, navigationGroups, navigationPinned, railStorageKey, readMenuState, readRailState,
  sectionTitle } from '../app/backoffice/navigation.mjs';
import { entities, formFor, payloadFor } from '../app/backoffice/schema.mjs';
import { displayUnit } from '../app/backoffice/units.mjs';

test('litres display as L in any case and spelling; other units are unchanged', () => {
  for (const unit of ['l', 'L', 'lt', 'LT', 'lts', 'Lts', 'litro', 'Litros', 'LITROS', ' l ']) assert.equal(displayUnit(unit), 'L', unit);
  for (const unit of ['kg', 'cc', 'g', 'ml', 'ppm', '%', 'dosis', 'bolsa']) assert.equal(displayUnit(unit), unit, unit);
});

test('a composite unit maps only its litre part', () => {
  assert.equal(displayUnit('l/ha'), 'L/ha');
  assert.equal(displayUnit('Lts/ha'), 'L/ha');
  assert.equal(displayUnit('litros / ha'), 'L/ha');
  assert.equal(displayUnit('kg/ha'), 'kg/ha');
  assert.equal(displayUnit('g/l'), 'g/L');
  assert.equal(displayUnit('lote'), 'lote');
});

test('an empty unit displays as an empty string', () => {
  assert.equal(displayUnit(null), '');
  assert.equal(displayUnit(undefined), '');
  assert.equal(displayUnit(''), '');
});

test('the brand comes from one constant used by the page titles', () => {
  assert.equal(brandName, 'Terra IA');
  assert.equal(brandTagline, 'Operaciones agronómicas');
  assert.equal(brandTitle(), 'Terra IA · Operaciones');
  assert.equal(brandTitle('Orden de trabajo'), 'Terra IA · Orden de trabajo');
});

test('the menu is an accordion: by default only the active section group is open, and a pinned section opens none', () => {
  const state = readMenuState(null);
  assert.deepEqual(state, {});
  assert.equal(groupOpen(state, 'catalogs', 'catalogs'), true);
  assert.equal(groupOpen(state, 'planning', 'catalogs'), false);
  // Órdenes de trabajo is pinned: it belongs to no group, so no group opens for it.
  assert.equal(groupOf('work-orders'), undefined);
  for (const group of navigationGroups) assert.equal(groupOpen(state, group.key, groupOf('work-orders')), false, group.key);
});

test('opening a group closes the others, so the menu always fits without a scrollbar', () => {
  const catalogs = menuReducer({}, { type: 'toggle', group: 'catalogs', active: undefined });
  assert.deepEqual(catalogs, { open: 'catalogs' });
  const audit = menuReducer(catalogs, { type: 'toggle', group: 'audit', active: 'catalogs' });
  assert.deepEqual(audit, { open: 'audit' });
  assert.equal(groupOpen(audit, 'catalogs', 'catalogs'), false);
  assert.equal(groupOpen(audit, 'audit', 'catalogs'), true);
});

test('any open group closes, also the one holding the active section, leaving every group closed', () => {
  // The default state follows the active section's group; its toggle closes it.
  const closed = menuReducer({}, { type: 'toggle', group: 'catalogs', active: 'catalogs' });
  assert.deepEqual(closed, { open: null });
  for (const group of navigationGroups) assert.equal(groupOpen(closed, group.key, 'catalogs'), false, group.key);
  assert.deepEqual(menuReducer({ open: 'audit' }, { type: 'toggle', group: 'audit', active: 'catalogs' }), { open: null });
  // From all closed, a toggle opens that group only.
  assert.deepEqual(menuReducer(closed, { type: 'toggle', group: 'planning', active: 'catalogs' }), { open: 'planning' });
});

test('navigating opens only the group of the new section', () => {
  const state = menuReducer({ open: 'catalogs' }, { type: 'navigate', group: 'administration' });
  assert.deepEqual(state, { open: 'administration' });
  assert.equal(groupOpen(state, 'catalogs', 'administration'), false);
  assert.deepEqual(menuReducer({ open: null }, { type: 'navigate', group: 'planning' }), { open: 'planning' });
});

test('the stored menu state round-trips, keeps "all closed" and ignores invalid data', () => {
  assert.equal(menuStorageKey, 'terra-ia.backoffice.menu');
  const stored = JSON.stringify(menuReducer({}, { type: 'toggle', group: 'planning', active: undefined }));
  assert.deepEqual(readMenuState(stored), { open: 'planning' });
  assert.deepEqual(menuReducer({ open: 'audit' }, { type: 'load', state: readMenuState(stored) }), { open: 'planning' });
  assert.deepEqual(readMenuState('{"open":null}'), { open: null });
  assert.deepEqual(readMenuState(JSON.stringify(menuReducer({}, { type: 'toggle', group: 'audit', active: 'audit' }))), { open: null });
  for (const raw of ['', 'not json', '[1,2]', '"text"', '42', 'null', '{"open":3}', '{"catalogs":true}', '{}']) assert.deepEqual(readMenuState(raw), {}, raw);
});

test('the menu pins the primary sections and groups the rest, with every section still reachable', () => {
  assert.deepEqual(navigationPinned.map(item => item.key),
    ['work-orders', 'plot-search', 'field-notebook', 'dashboard', 'clients', 'inputs']);
  assert.deepEqual(navigationGroups.map(group => group.key), ['catalogs', 'planning', 'audit', 'administration', 'documentation']);
  // round-density S20: Contratistas moved into Catálogos; S18: Comparación de presupuestos into Planificación.
  assert.deepEqual(navigationGroups[0].items.map(item => item.key),
    ['providers', 'contractors', 'labor-types', 'stages', 'crops', 'campaigns', 'soil-analyses', 'seed-analyses']);
  const reachable = [...navigationPinned, ...navigationGroups.flatMap(group => group.items)].map(item => item.key);
  // Buscar lote (odd/tasks/fit-screens-lot-search.md, S8), Cuaderno de campo (odd/tasks/field-notebook.md, S1) and
  // Análisis de suelo (odd/tasks/soil-section-provider-email.md, S1) are the sections added since, then Tablero (round-density S22).
  const before = ['work-orders', 'plot-search', 'field-notebook', 'dashboard', 'clients', 'quote-comparisons', 'contractors', 'providers', 'inputs', 'labor-types', 'stages', 'crops',
    'campaigns', 'soil-analyses', 'seed-analyses', 'plot-campaign-areas', 'recipes', 'recipe-lines', 'import-records', 'staff', 'operacion-del-negocio'];
  assert.deepEqual([...reachable].sort(), [...before].sort());
  assert.equal(new Set(reachable).size, reachable.length);
  for (const item of [...navigationPinned, ...navigationGroups.flatMap(group => group.items)]) assert.ok(item.title, item.key);
  assert.equal(groupOf('providers'), 'catalogs');
  assert.equal(groupOf('staff'), 'administration');
  assert.equal(groupOf('operacion-del-negocio'), 'documentation');
  assert.equal(sectionTitle('work-orders'), 'Órdenes de trabajo');
  assert.equal(sectionTitle('recipes'), 'Recetas');
});

test('the backoffice opens on Órdenes de trabajo, also after logging out and in again', () => {
  assert.equal(landingSection, 'work-orders');
});

test('the rail mode is remembered per browser; only a stored true turns it on', () => {
  assert.equal(railStorageKey, 'terra-ia.backoffice.rail');
  assert.equal(readRailState('true'), true);
  for (const raw of [null, '', 'false', 'not json', '1', '"true"', '{"rail":true}']) assert.equal(readRailState(raw), false, String(raw));
});

test('the inputs list shows litres as L while the payload keeps the stored unit', () => {
  const row = { commercialName: 'Producto ficticio', activeIngredient: null, category: null, unit: 'l', doseMin: 1, doseMax: 2, hollowCone: false };
  assert.equal(entities.inputs.detail(row), '1–2 L/ha');
  assert.equal(entities.inputs.detail({ ...row, doseMin: null, doseMax: null }), 'L');
  assert.equal(payloadFor('inputs', { ...formFor('inputs'), commercialName: 'P', unit: 'l' }).unit, 'l');
});
