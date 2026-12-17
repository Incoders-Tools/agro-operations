// odd/tasks/round-density-notes-dashboard.md, T5: the engineer notes (S15, S20) and the producer chips of the client
// form (S21), with their questions Q23-Q25 in docs/engineer-questions.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { errorMessage } from '../app/backoffice/api.mjs';
import { engineerQuestions, noteKeyPattern, questionText } from '../app/backoffice/engineer-questions.mjs';
import {
  appendNote, canReply, listNotes, noteDate, noteErrorMessage, noteStorageKey, noteToggleLabel, postNote, readNoteCollapsed, writeNoteCollapsed,
} from '../app/backoffice/engineer-notes.mjs';
import { addProducers, commitTyped, parseProducers, producersSummary, removeProducer, serializeProducers } from '../app/backoffice/producers.mjs';
import { entities, fieldWidth } from '../app/backoffice/schema.mjs';

const webDir = fileURLToPath(new URL('../', import.meta.url));
const read = file => readFileSync(path.join(webDir, file), 'utf8');

// S21: producer chips

test('S21 reading the stored producers splits by newline, comma or semicolon, trims and drops empty names', () => {
  assert.deepEqual(parseProducers('Ana Pérez\nLuis Gómez'), ['Ana Pérez', 'Luis Gómez']);
  assert.deepEqual(parseProducers(' Ana Pérez , Luis Gómez; Marta Ruiz \r\n\n'), ['Ana Pérez', 'Luis Gómez', 'Marta Ruiz']);
  assert.deepEqual(parseProducers(''), []);
  assert.deepEqual(parseProducers(null), []);
  assert.deepEqual(parseProducers(undefined), []);
});

test('S21 duplicates are ignored without case or surrounding spaces; the first spelling stays', () => {
  assert.deepEqual(parseProducers('Ana Pérez, ana pérez ,ANA PÉREZ\nLuis'), ['Ana Pérez', 'Luis']);
  assert.deepEqual(addProducers(['Ana Pérez'], '  ana pérez  '), ['Ana Pérez']);
  assert.deepEqual(addProducers(['Ana Pérez'], 'Luis'), ['Ana Pérez', 'Luis']);
  assert.deepEqual(addProducers(['Ana Pérez'], '   '), ['Ana Pérez']);
});

test('S21 a paste with commas or newlines adds several names at once', () => {
  assert.deepEqual(addProducers([], 'Ana, Luis\nMarta;Pedro'), ['Ana', 'Luis', 'Marta', 'Pedro']);
  assert.deepEqual(addProducers(['Luis'], 'Ana,\nluis, Marta'), ['Luis', 'Ana', 'Marta']);
});

test('S21 typed text adds a chip up to its last comma and keeps the rest in the input', () => {
  assert.deepEqual(commitTyped(['Ana'], 'Luis,'), { names: ['Ana', 'Luis'], rest: '' });
  assert.deepEqual(commitTyped(['Ana'], 'Luis, Mar'), { names: ['Ana', 'Luis'], rest: ' Mar' });
  assert.deepEqual(commitTyped(['Ana'], 'Lu'), { names: ['Ana'], rest: 'Lu' });
  assert.deepEqual(commitTyped([], 'Ana\nLuis\nMa'), { names: ['Ana', 'Luis'], rest: 'Ma' });
});

test('S21 a chip is removed by its position; stored as one name per line; the list view joins with ", "', () => {
  assert.deepEqual(removeProducer(['Ana', 'Luis', 'Marta'], 1), ['Ana', 'Marta']);
  assert.deepEqual(removeProducer(['Ana'], 5), ['Ana']);
  assert.equal(serializeProducers(['Ana Pérez', 'Luis Gómez']), 'Ana Pérez\nLuis Gómez');
  assert.equal(serializeProducers([]), '');
  assert.equal(producersSummary('Ana Pérez\nLuis Gómez'), 'Ana Pérez, Luis Gómez');
  assert.equal(producersSummary('Ana; Luis, Marta'), 'Ana, Luis, Marta');
  assert.equal(producersSummary(null), '');
});

test('S21 the client producers field is a full-row chips field with the Q25 note; the client row shows the producers', () => {
  const producers = entities.clients.fields.find(field => field.key === 'producers');
  assert.equal(producers.type, 'chips');
  assert.equal(producers.optional, true);
  assert.equal(producers.note, 'client-producers');
  assert.equal(fieldWidth(producers), 'full');
  assert.equal(entities.clients.detail({ taxId: '20123456789', producers: 'Ana\nLuis', phone: '351 555' }), 'CUIT 20123456789 · 351 555 · Ana, Luis');
  assert.equal(entities.clients.detail({ taxId: null, producers: null, email: 'a@b.com' }), 'a@b.com');
});

// S15, S20, S21: the questions

test('S15 S20 S21 every question key is valid for the API and its text is Q23-Q25 of docs/engineer-questions.md', () => {
  const doc = read('../docs/engineer-questions.md');
  // round-polish S7 d adds Q26 (tests/round-polish-notebook.test.mjs).
  assert.deepEqual(Object.keys(engineerQuestions), ['contractor-labors', 'recipes-fixed', 'client-producers', 'notebook-filters']);
  for (const [key, question] of Object.entries(engineerQuestions)) {
    assert.match(key, noteKeyPattern, key);
    assert.match(key, /^[a-z0-9-]{1,64}$/, key);
    assert.ok(doc.includes(`${question.id}.`), question.id);
    assert.ok(doc.includes(`\`${key}\``), `${key} in the doc`);
  }
  assert.equal(engineerQuestions['contractor-labors'].id, 'Q23');
  assert.equal(questionText('contractor-labors'),
    '¿Los contratistas ofrecen una o más labores? Lo necesitamos para definir la relación entre contratistas y labores.');
  assert.equal(engineerQuestions['recipes-fixed'].id, 'Q24');
  assert.equal(questionText('recipes-fixed'), '¿Una receta es fija o cambia con el tiempo? ¿Necesitan esta herramienta o puede prescindirse?');
  assert.equal(engineerQuestions['client-producers'].id, 'Q25');
  assert.equal(questionText('client-producers'),
    '¿Los productores de un cliente son eventuales o conviene darlos de alta en el sistema con su propio catálogo?');
  assert.match(doc, /answer on screen/i);
});

test('S15 S20 the contractor form, Recetas and Líneas de receta show their note', () => {
  assert.equal(entities.contractors.note, 'contractor-labors');
  const generic = read('app/backoffice/generic.jsx');
  assert.equal((generic.match(/note: 'recipes-fixed'/g) ?? []).length, 2);
  assert.match(generic, /<EngineerNote /);
  assert.match(read('app/backoffice/records.jsx'), /<EngineerNote /);
});

// S20: the notes API

function withFetch(answer, run) {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options = {}) => { calls.push({ url, options }); return answer(url, options); };
  return Promise.resolve().then(() => run(calls)).finally(() => { globalThis.fetch = original; });
}
const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });
const note = { id: 'n1', questionKey: 'recipes-fixed', body: 'Cambia por campaña.', authorName: 'Ana Pérez', authorInitials: 'AP', createdAt: '2026-12-16T15:00:00Z' };

test('S20 listing a question asks GET /engineer-notes?question=<key> once and returns the answers', () => withFetch(() => json([note]), async calls => {
  assert.deepEqual(await listNotes('recipes-fixed'), [note]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/api/v1/engineer-notes?question=recipes-fixed');
  assert.equal(calls[0].options.method, undefined);
}));

test('S20 answering posts the key and the trimmed body with the CSRF token and returns the stored answer', () => withFetch(() => json(note, 201), async calls => {
  assert.deepEqual(await postNote('recipes-fixed', '  Cambia por campaña.  ', 'token-1'), note);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/api/v1/engineer-notes');
  assert.equal(calls[0].options.method, 'POST');
  assert.equal(calls[0].options.headers['X-Agro-CSRF'], 'token-1');
  assert.deepEqual(JSON.parse(calls[0].options.body), { questionKey: 'recipes-fixed', body: 'Cambia por campaña.' });
}));

test('S20 "Invalid note" reads as the answer limit; other failures keep the shared messages', async () => {
  assert.equal(errorMessage(400, { error: 'Invalid note' }), 'Escribe una respuesta de hasta 2000 caracteres.');
  await withFetch(() => json({ error: 'Invalid note' }, 400), async () => {
    await assert.rejects(postNote('recipes-fixed', 'x', 't'), error => error.message === 'Escribe una respuesta de hasta 2000 caracteres.');
  });
  await withFetch(() => json({ error: 'Server' }, 500), async () => {
    await assert.rejects(listNotes('recipes-fixed'), error => error.message === 'La API no responde. Inténtalo de nuevo en unos minutos.');
  });
  assert.equal(noteErrorMessage(Object.assign(new Error('Escribe una respuesta de hasta 2000 caracteres.'), { status: 400 })),
    'Escribe una respuesta de hasta 2000 caracteres.');
  assert.equal(noteErrorMessage(null), 'Revisa los datos e intenta de nuevo.');
});

// S20: the note's own state

test('S20 "Responder" is enabled only with text of up to 2000 characters and while not sending', () => {
  assert.equal(canReply('', false), false);
  assert.equal(canReply('   \n ', false), false);
  assert.equal(canReply('Sí', false), true);
  assert.equal(canReply('Sí', true), false);
  assert.equal(canReply('x'.repeat(2000), false), true);
  assert.equal(canReply(` ${'x'.repeat(2000)} `, false), true);
  assert.equal(canReply('x'.repeat(2001), false), false);
});

test('S20 a new answer goes last, once; the date reads dd/mm/yyyy', () => {
  const second = { ...note, id: 'n2' };
  assert.deepEqual(appendNote([note], second), [note, second]);
  assert.deepEqual(appendNote([note, second], second), [note, second]);
  assert.equal(noteDate('2026-03-05T12:00:00Z'), '05/03/2026');
  assert.equal(noteDate('not a date'), '');
});

test('S20 the toggle reads "Ocultar nota" or "Ver nota (N respuestas)"', () => {
  assert.equal(noteToggleLabel(false, 3), 'Ocultar nota');
  assert.equal(noteToggleLabel(true, 0), 'Ver nota (0 respuestas)');
  assert.equal(noteToggleLabel(true, 1), 'Ver nota (1 respuesta)');
  assert.equal(noteToggleLabel(true, 4), 'Ver nota (4 respuestas)');
  assert.equal(noteToggleLabel(true, null), 'Ver nota');
});

test('S20 the collapsed choice is remembered locally per question; a broken storage keeps the note open', () => {
  const memory = new Map();
  const storage = { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value), removeItem: key => memory.delete(key) };
  assert.equal(noteStorageKey('recipes-fixed'), 'terra-ia.backoffice.note:recipes-fixed');
  assert.equal(readNoteCollapsed(storage, 'recipes-fixed'), false);
  writeNoteCollapsed(storage, 'recipes-fixed', true);
  assert.equal(readNoteCollapsed(storage, 'recipes-fixed'), true);
  assert.equal(readNoteCollapsed(storage, 'contractor-labors'), false);
  writeNoteCollapsed(storage, 'recipes-fixed', false);
  assert.equal(readNoteCollapsed(storage, 'recipes-fixed'), false);
  assert.equal(memory.has('terra-ia.backoffice.note:recipes-fixed'), false);
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() { throw new Error('denied'); } };
  assert.equal(readNoteCollapsed(broken, 'recipes-fixed'), false);
  assert.doesNotThrow(() => writeNoteCollapsed(broken, 'recipes-fixed', true));
  assert.equal(readNoteCollapsed(undefined, 'recipes-fixed'), false);
});

// Help and styles

test('S15 S20 S21 the help of Contratistas, Clientes and Recetas describes the note and the chips', () => {
  const help = file => read(`../docs/help/${file}`);
  for (const file of ['contratistas.md', 'clientes.md', 'recetas.md']) {
    assert.match(help(file), /^reviewed: 2026-12-(1[6-9]|2\d|3[01])$/m, file);
    assert.match(help(file), /Pregunta para los ingenieros/, file);
    assert.match(help(file), /Responder/, file);
  }
  assert.match(help('contratistas.md'), /Q23/);
  assert.match(help('recetas.md'), /Q24/);
  assert.match(help('clientes.md'), /Q25/);
  assert.match(help('clientes.md'), /Enter/);
});

test('S20 the note is a yellow paper with a darker amber variant in the dark theme', () => {
  const style = read('app/backoffice/style.css');
  assert.match(style, /\.bo-engineer-note\{/);
  assert.match(style, /\[data-theme=dark\] \.bo-engineer-note\{/);
  assert.match(style, /\.bo-note-answers\{[^}]*max-height:[^}]*overflow:auto/);
  assert.match(style, /\.bo-chips\{/);
});
