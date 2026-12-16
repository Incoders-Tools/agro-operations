import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Next's App Router treats these file names as route files (layout, loading, error...); a helper module with one of
// them breaks the route at runtime (for example "The default export is not a React Component in /backoffice/layout").
const reserved = /^(layout|loading|error|global-error|template|not-found|default|route|forbidden|unauthorized)\.(jsx?|tsx?|mjs)$/;

test('backoffice helper modules never use a Next route file name', () => {
  const directory = fileURLToPath(new URL('../app/backoffice/', import.meta.url));
  assert.deepEqual(readdirSync(directory).filter(name => reserved.test(name)), []);
});
