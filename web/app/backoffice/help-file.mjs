// Server side of the help route (S10): where a help file lives and when the route answers. Kept apart from help.mjs,
// which the browser also loads, because it uses node:path.

import path from 'node:path';
import { backofficeEnabled, docsRoot } from '../deployment.mjs';
import { businessDocKeyPattern, businessDocs } from './business/document.mjs';
import { helpKeyPattern } from './help.mjs';

/** The help route answers wherever the backoffice page does (deployment.mjs backofficeEnabled). */
export const helpEnabled = backofficeEnabled;

// docs/<folder>/<key>.md under the docs root (AGRO_DOCS_DIR, else ../docs from the web app's working directory); the key
// is checked before it names a path.
const docFile = (folder, pattern, key, cwd, env) => typeof key === 'string' && pattern.test(key) ? path.join(docsRoot(env, cwd), folder, `${key}.md`) : null;

/** Absolute path of docs/help/<key>.md; null for an invalid key. */
export const helpFile = (key, cwd, env = {}) => docFile('help', helpKeyPattern, key, cwd, env);

/** Absolute path of docs/business/<key>.md (S4); null for a key that is not a listed business document. */
export const businessDocFile = (key, cwd, env = {}) => Object.hasOwn(businessDocs, String(key)) ? docFile('business', businessDocKeyPattern, key, cwd, env) : null;
