import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// useSyncExternalStore needs a server snapshot that returns the same value on every call: a getter that builds a new
// object or array (`() => ({ ... })`, `() => [...]`) makes React warn "The result of getServerSnapshot should be cached
// to avoid an infinite loop" and can loop. Server snapshot getters must return a constant.
test('server snapshot getters return constants, never a fresh object', () => {
  const directory = fileURLToPath(new URL('../app/backoffice/', import.meta.url));
  const offenders = [];
  for (const name of readdirSync(directory).filter(file => file.endsWith('.jsx'))) {
    const source = readFileSync(directory + name, 'utf8');
    for (const match of source.matchAll(/useSyncExternalStore\([^,]+,[^,]+,\s*([A-Za-z_$][\w$]*)\s*\)/g)) {
      const getter = new RegExp(String.raw`const ${match[1]}\s*=\s*\(\)\s*=>\s*[({\[]`);
      if (getter.test(source)) offenders.push(`${name}: ${match[1]}`);
    }
  }
  assert.deepEqual(offenders, []);
});
