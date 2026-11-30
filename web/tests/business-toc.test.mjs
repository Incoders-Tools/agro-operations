import test from 'node:test';
import assert from 'node:assert/strict';
import { activeHeading, nearestScrollTop, tocTrail } from '../app/backoffice/business/document.mjs';

const headings = [{ id: 'a', top: -400 }, { id: 'b', top: -20 }, { id: 'c', top: 300 }, { id: 'd', top: 900 }];

test('the active heading is the last one above the reading line, else the first', () => {
  assert.equal(activeHeading(headings, 100), 'b');
  assert.equal(activeHeading(headings, 300), 'c');
  assert.equal(activeHeading(headings, -500), 'a');
  assert.equal(activeHeading([], 100), null);
});

test('at the end of the page the last heading is active, even if it never reaches the line', () => {
  assert.equal(activeHeading(headings, 100, { atBottom: true }), 'd');
});

test('the trail marks the entry and its H2 section', () => {
  const toc = [{ level: 2, id: 'one' }, { level: 3, id: 'one-a' }, { level: 3, id: 'one-b' }, { level: 2, id: 'two' }, { level: 3, id: 'two-a' }];
  assert.deepEqual(tocTrail(toc, 'one-b'), { active: 'one-b', section: 'one' });
  assert.deepEqual(tocTrail(toc, 'two'), { active: 'two', section: 'two' });
  assert.deepEqual(tocTrail(toc, 'two-a'), { active: 'two-a', section: 'two' });
  assert.deepEqual(tocTrail(toc, 'missing'), { active: null, section: null });
  assert.deepEqual(tocTrail([{ level: 3, id: 'lone' }], 'lone'), { active: 'lone', section: null });
});

test('the table of contents scrolls only as far as needed to show the active entry', () => {
  const box = { scrollTop: 100, clientHeight: 300 };
  assert.equal(nearestScrollTop(box, { top: 150, height: 30 }), null);
  assert.equal(nearestScrollTop(box, { top: 40, height: 30 }), 40);
  assert.equal(nearestScrollTop(box, { top: 420, height: 30 }), 150);
});
