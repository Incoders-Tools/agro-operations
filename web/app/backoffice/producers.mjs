// The producers of a client as chips (odd/tasks/round-density-notes-dashboard.md, S21). They stay in the client's
// existing `producers` text, one name per line; older values separated by commas or semicolons read the same way.

const separators = /[\r\n,;]+/;
const fold = name => name.trim().toLocaleLowerCase('es');

/** `names` plus every name in `text` (split by newline, comma or semicolon) not already there, ignoring case and spaces. */
export function addProducers(names, text) {
  const result = [...names];
  const seen = new Set(result.map(fold));
  for (const part of String(text ?? '').split(separators)) {
    const name = part.trim();
    if (!name || seen.has(fold(name))) continue;
    seen.add(fold(name));
    result.push(name);
  }
  return result;
}

/** The names stored in a client's `producers` text. */
export const parseProducers = text => addProducers([], text);

/** The `producers` text of a list of names: one per line. */
export const serializeProducers = names => names.join('\n');

/** The names without the one at `index`. */
export const removeProducer = (names, index) => names.filter((_, position) => position !== index);

/**
 * Typed or pasted input: everything up to its last separator becomes chips (`names`) and what follows stays in the
 * input (`rest`), so a comma closes a name and a pasted list adds every name.
 */
export function commitTyped(names, text) {
  const value = String(text ?? '');
  const match = /[\r\n,;](?=[^\r\n,;]*$)/.exec(value);
  if (!match) return { names, rest: value };
  return { names: addProducers(names, value.slice(0, match.index)), rest: value.slice(match.index + 1) };
}

/** The producers as one line for lists and summaries: "Ana, Luis". */
export const producersSummary = text => parseProducers(text).join(', ');
