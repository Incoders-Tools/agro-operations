import test from 'node:test';
import assert from 'node:assert/strict';
import { describeControl, nextEmptyId } from '../app/backoffice/focus-flow.mjs';

const control = (id, changes = {}) => ({ id, empty: true, disabled: false, hidden: false, ...changes });

test('the next control is the first empty one after the current, in reading order', () => {
  const controls = [control('client', { empty: false }), control('firm', { empty: false }), control('date', { empty: false }),
    control('labor'), control('stage'), control('contractor')];
  assert.equal(nextEmptyId(controls, 'client', 'submit'), 'labor');
  assert.equal(nextEmptyId(controls, 'labor', 'submit'), 'stage');
  // A filled control after the current one is passed over.
  assert.equal(nextEmptyId([control('a'), control('b', { empty: false }), control('c')], 'a', 'submit'), 'c');
});

test('disabled and hidden controls are never targets', () => {
  const controls = [control('client'), control('firm', { disabled: true }), control('labor', { hidden: true }), control('stage')];
  assert.equal(nextEmptyId(controls, 'client', 'submit'), 'stage');
});

test('with nothing empty after the current control, the fallback (the submit button) is next', () => {
  const controls = [control('client'), control('firm', { empty: false }), control('notes', { empty: false })];
  // An earlier empty control is not revisited: it was left empty on purpose or the validation will point at it.
  assert.equal(nextEmptyId(controls, 'firm', 'submit'), 'submit');
  assert.equal(nextEmptyId(controls, 'notes', 'submit'), 'submit');
  assert.equal(nextEmptyId(controls, 'notes'), null);
  assert.equal(nextEmptyId([], 'notes', 'submit'), 'submit');
});

test('an unknown current control starts the search at the top', () => {
  const controls = [control('client', { empty: false }), control('labor')];
  assert.equal(nextEmptyId(controls, 'missing', 'submit'), 'labor');
  assert.equal(nextEmptyId(controls, undefined, 'submit'), 'labor');
});

const element = ({ id = 'x', value = '', role = null, dataset = {}, disabled = false, visible = true } = {}) => ({
  id, value, disabled, dataset, getAttribute: name => name === 'role' ? role : null, getClientRects: () => visible ? [{}] : [],
});

test('a control is described as empty from its value; a combobox from its chosen value', () => {
  assert.deepEqual(describeControl(element({ id: 'variety', value: '  ' })), { id: 'variety', empty: true, disabled: false, hidden: false });
  assert.equal(describeControl(element({ value: 'Soja' })).empty, false);
  // The combobox text may be a half-typed search; only its data-value says whether something is chosen.
  assert.equal(describeControl(element({ role: 'combobox', value: 'Clie', dataset: { value: '' } })).empty, true);
  assert.equal(describeControl(element({ role: 'combobox', value: 'Cliente A', dataset: { value: 'c1' } })).empty, false);
  assert.equal(describeControl(element({ disabled: true })).disabled, true);
  assert.equal(describeControl(element({ visible: false })).hidden, true);
});

test('data-flow-empty overrides the value, so a filter can stand for the block it filters', () => {
  assert.equal(describeControl(element({ value: '', dataset: { flowEmpty: 'false' } })).empty, false);
  assert.equal(describeControl(element({ value: 'norte', dataset: { flowEmpty: 'true' } })).empty, true);
});
