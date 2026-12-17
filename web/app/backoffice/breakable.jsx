import { Fragment } from 'react';
import { breakParts } from './field-notebook.mjs';

/**
 * A name that wraps at its spaces and after its underscores, hyphens and slashes, never inside a word (field-notebook
 * S3, round-polish S11): "AGROPECUARIA_EL_REFUGIO" offers a line break after each underscore (<wbr>).
 */
export function Breakable({ text }) {
  const parts = breakParts(text);
  return parts.map((part, n) => <Fragment key={n}>{part}{n < parts.length - 1 && <wbr />}</Fragment>);
}
