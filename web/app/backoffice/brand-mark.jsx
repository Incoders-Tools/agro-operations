import { brandMarkPath } from './brand.mjs';

/**
 * round-polish S14: the brand mark as inline SVG (login, sidebar, top bar, notebook, print headers), never a text glyph
 * that iOS turns into an emoji. It is 1em square and drawn in currentColor, so the CSS that sized and coloured the old
 * glyph (font-size, color) still applies. Decorative: the brand name next to it is the text.
 */
export function BrandMark({ className = 'bo-brand-mark' }) {
  return <svg className={className} width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6"
    strokeLinecap="round" aria-hidden="true" focusable="false"><path d={brandMarkPath} /></svg>;
}
