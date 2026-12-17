// Product brand (S4): the one place that names the product, next to brand.css, which holds its colours and fonts.

export const brandName = 'Terra IA';
export const brandTagline = 'Operaciones agronómicas';

/** Document title: the brand and what the page is. */
export const brandTitle = (page = 'Operaciones') => `${brandName} · ${page}`;

/**
 * round-polish S14: the brand mark, an eight-spoked asterisk drawn as one SVG path on a 24px grid (brand-mark.jsx, the
 * icon and the apple-touch-icon). Never a text glyph: iOS draws the asterisk character as a green emoji.
 */
export const brandMarkPath = 'M12 3.5v17M3.5 12h17M6 6l12 12M18 6L6 18';
