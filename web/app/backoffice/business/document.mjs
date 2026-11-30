// Business documentation (S4): which docs/business/<key>.md files the backoffice shows, and the table of contents built
// from their H2 and H3 headings. The route (help-file.mjs businessDocFile) accepts only these keys.

/** A document key is a file name without extension, like a help key, so it can never leave docs/business. */
export const businessDocKeyPattern = /^[a-z0-9-]+$/;

/** Every document the backoffice shows, with its menu title. README.md describes the folder and is not one. */
export const businessDocs = { 'operacion-del-negocio': 'Operación del negocio' };

/** The text of inline nodes (markdown.mjs parseInline), without markup. */
export const plainText = nodes => nodes.map(node => node.type === 'text' || node.type === 'code' ? node.value : plainText(node.children ?? [])).join('');

/** An anchor id from a heading: lowercase ASCII words joined by hyphens. */
export function slugify(text) {
  const slug = String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return slug || 'seccion';
}

/**
 * [{ level, text, id }] for every H2 and H3 block, in order. A repeated heading gets -2, -3… so every id is unique;
 * the document title (H1) and deeper headings are left out.
 */
export function tableOfContents(blocks) {
  const used = new Set();
  return blocks.filter(block => block.type === 'heading' && (block.level === 2 || block.level === 3)).map(block => {
    const text = plainText(block.inline).trim();
    const base = slugify(text);
    let id = base;
    for (let count = 2; used.has(id); count += 1) id = `${base}-${count}`;
    used.add(id);
    return { level: block.level, text, id };
  });
}

// S6 (menu round): the scroll spy of the table of contents.

/**
 * The id of the heading being read: the last of `headings` ([{ id, top }] in viewport order, `top` from the viewport)
 * whose top is at or above the reading `line`, else the first; the last one when the page is scrolled to its end.
 */
export function activeHeading(headings, line, { atBottom = false } = {}) {
  if (!headings.length) return null;
  if (atBottom) return headings[headings.length - 1].id;
  let active = headings[0].id;
  for (const heading of headings) if (heading.top <= line) active = heading.id;
  return active;
}

/** { active, section }: the active entry of `toc` and the H2 it belongs to (itself when it is an H2). */
export function tocTrail(toc, id) {
  const index = toc.findIndex(item => item.id === id);
  if (index === -1) return { active: null, section: null };
  const section = toc.slice(0, index + 1).reverse().find(item => item.level === 2);
  return { active: id, section: section?.id ?? null };
}

/**
 * The scrollTop that brings `item` ({ top, height } inside the content of `box`) into view inside `box`
 * ({ scrollTop, clientHeight }) with the least movement, like scrollIntoView block 'nearest'; null when already visible.
 */
export function nearestScrollTop(box, item) {
  if (item.top < box.scrollTop) return item.top;
  if (item.top + item.height > box.scrollTop + box.clientHeight) return item.top + item.height - box.clientHeight;
  return null;
}
