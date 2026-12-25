import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { passwordVisibility } from '../app/backoffice/accounts.mjs';
import { comboboxIdle, comboboxStep, comboboxTitle } from '../app/backoffice/combobox.mjs';
import { helpKeyFor, helpScreens, loginHelpKey } from '../app/backoffice/help.mjs';
import { parseFrontMatter } from '../app/backoffice/markdown.mjs';

// odd/tasks/fit-screens-lot-search.md, T1.

const backofficeDir = fileURLToPath(new URL('../app/backoffice/', import.meta.url));
const helpDir = fileURLToPath(new URL('../../docs/help/', import.meta.url));

// S1: password visibility

test('S1 the password toggle shows or hides the value and names the next action', () => {
  assert.deepEqual(passwordVisibility(false), { type: 'password', label: 'Mostrar contraseña', pressed: false });
  assert.deepEqual(passwordVisibility(true), { type: 'text', label: 'Ocultar contraseña', pressed: true });
});

// S2: short placeholders and the full label as a tooltip

// Every placeholder written in the backoffice sources: placeholder="…", placeholder={'…'}, placeholder: '…' and the
// two branches of a ternary.
function placeholders() {
  const found = [];
  const files = readdirSync(backofficeDir).filter(name => /\.(jsx|mjs)$/.test(name));
  for (const name of files) {
    const source = readFileSync(path.join(backofficeDir, name), 'utf8');
    const pattern = /placeholder(?:=\{?|:\s*)([^,}\n]*?(?:'[^']*'|"[^"]*")(?:\s*:\s*(?:'[^']*'|"[^"]*"))?)/g;
    for (const match of source.matchAll(pattern)) {
      for (const literal of match[1].matchAll(/'([^']*)'|"([^"]*)"/g)) found.push({ file: name, text: literal[1] ?? literal[2] });
    }
  }
  return found;
}

// The full-width search fields of Buscar lote (S8) and Cuaderno de campo (field-notebook S4) name their four keys; at
// 18 px they show whole on a 390 px phone.
const wide = new Set(['plot-search.jsx: Código, lote, campo o cliente', 'field-notebook.jsx: Código, lote, campo o cliente']);

test('S2 every placeholder is short enough to show whole in its control (25 characters at most)', () => {
  const list = placeholders();
  assert.ok(list.length > 20, `found ${list.length} placeholders`);
  const long = list.filter(item => item.text.length > 25 && !wide.has(`${item.file}: ${item.text}`)).map(item => `${item.file}: ${item.text}`);
  assert.deepEqual(long, []);
});

test('S2 the OT sheet uses the short placeholders', () => {
  const source = readFileSync(path.join(backofficeDir, 'orders.jsx'), 'utf8');
  for (const text of ['Lote, campo o cliente', 'Elige el lote', 'Nombre o abreviatura', 'Contratista', 'Ingeniero', 'Nombre o principio activo']) {
    assert.ok(source.includes(`'${text}'`) || source.includes(`"${text}"`), text);
  }
});

test('S2 a combobox offers its whole chosen label as a tooltip, never while typing or with nothing chosen', () => {
  const options = [{ value: 'a', label: 'Pulverización terrestre con equipo autopropulsado' },
    { label: 'Grupo', options: [{ value: 'b', label: 'Siembra gruesa' }] }];
  assert.equal(comboboxTitle(comboboxIdle, options, 'a'), 'Pulverización terrestre con equipo autopropulsado');
  assert.equal(comboboxTitle(comboboxIdle, options, 'b'), 'Siembra gruesa');
  assert.equal(comboboxTitle(comboboxIdle, options, ''), undefined);
  assert.equal(comboboxTitle(comboboxIdle, options, 'unknown'), undefined);
  const typing = comboboxStep(comboboxIdle, { type: 'input', term: 'pul' }, options).state;
  assert.equal(comboboxTitle(typing, options, 'a'), undefined);
});

// S4: basic login help

test('S4 the login screen and Mi cuenta open the basic sign-in help', () => {
  assert.equal(loginHelpKey, 'ingresar');
  assert.equal(helpKeyFor('account'), 'ingresar');
  assert.equal(helpScreens.ingresar, 'Ingresar');
  assert.equal(helpScreens['acceso-local'], 'Acceso local y administración');
});

test('S4 ingresar.md is short and basic: sign in, temporary password, the eye, forgotten password, sign out', () => {
  const file = path.join(helpDir, 'ingresar.md');
  assert.ok(existsSync(file));
  const text = readFileSync(file, 'utf8');
  const { meta, body } = parseFrontMatter(text);
  assert.equal(meta.screen, 'ingresar');
  assert.equal(meta.title, 'Ingresar');
  assert.ok(meta.summary && meta.reviewed);
  assert.ok(!meta.related.includes('acceso-local'));
  for (const words of ['contraseña temporal', 'Mostrar contraseña', 'administrador', 'Cerrar sesión']) assert.ok(body.includes(words), words);
  for (const technical of ['127.0.0.1', 'puerto', 'Docker', 'PostgreSQL', 'Notas técnicas', '.ps1', 'acceso-local']) {
    assert.ok(!body.includes(technical), `ingresar.md mentions ${technical}`);
  }
  assert.ok(body.split('\n').length <= 60, 'ingresar.md stays short');
});

test('S4 the help README and index list ingresar; usuarios keeps acceso-local as its related sysadmin help', () => {
  const readme = readFileSync(path.join(helpDir, 'README.md'), 'utf8');
  const index = readFileSync(path.join(helpDir, 'index.md'), 'utf8');
  assert.match(readme, /\| Login screen, temporary password change and `account` \(Mi cuenta\) \| `ingresar` \|/);
  assert.match(index, /\| \[ingresar\]\(ingresar\.md\) \| Ingresar \|/);
  assert.ok(parseFrontMatter(readFileSync(path.join(helpDir, 'usuarios.md'), 'utf8')).meta.related.includes('acceso-local'));
});

test('ot-lot-first S1 the sheet opens on Lote: the lot search is never disabled, and only a new order runs the prefill', () => {
  const source = readFileSync(path.join(backofficeDir, 'orders.jsx'), 'utf8');
  const lot = /<ComboField id="bo-wo-lot"[^>]*\/>/s.exec(source)?.[0] ?? '';
  assert.ok(lot, 'Lote combobox found');
  assert.ok(!lot.includes('disabled='), lot);
  assert.match(source, /first && !record\) lotPrefill\(/);
});
