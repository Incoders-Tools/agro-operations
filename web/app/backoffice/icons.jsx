// S1 (menu round): simple line icons for the menu, drawn inline (no icon dependency). Every icon is decorative
// (aria-hidden); the button around it carries the accessible name. 24px viewBox, stroke in currentColor, so the icons
// follow the sidebar colours in both themes.

const paths = {
  // Pinned sections.
  'work-orders': 'M9 4h6v3H9zM7 5.5H5.5v15h13v-15H17M8.5 11h7M8.5 14.5h7M8.5 18h4',
  'plot-search': 'M10.5 20.5S4.5 15 4.5 9.8a6 6 0 0 1 12 0M10.5 12a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4zM17 20a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.2 19.2l2.3 2.3',
  'field-notebook': 'M7 3h11.5v18H7zM4.5 7H9M4.5 12H9M4.5 17H9M11.5 8h4.5M11.5 11.5h4.5',
  dashboard: 'M4 20h16M6.5 20v-6M11 20V9M15.5 20v-8M13 3.5a4 4 0 1 0 4 4h-4z',
  clients: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.8c2 .7 3.2 2.4 3.5 5.2',
  inputs: 'M9 3h6M10 3v6l-5.3 9.2A1.9 1.9 0 0 0 6.4 21h11.2a1.9 1.9 0 0 0 1.7-2.8L14 9V3M7.5 15h9',
  contractors: 'M3 17V9h8l2 4h4.5l2.5 2v2M6 9V6h4l1 3M7 20.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM17.5 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM9.5 18h6',
  'quote-comparisons': 'M12 3v18M7 21h10M5 7h14M5 7l-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0z',
  // Groups.
  catalogs: 'M4 5.5C4 4.7 4.7 4 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5zM13 4h5.5c.8 0 1.5.7 1.5 1.5v13c0 .8-.7 1.5-1.5 1.5H13zM6.5 8h2M15.5 8h2',
  planning: 'M4 5.5h16v15H4zM4 10h16M8.5 3v5M15.5 3v5M8 14h3M8 17h6',
  audit: 'M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6zM9 12l2 2 4-4',
  administration: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 13.5l1.6 1.2-2 3.4-1.9-.7a7 7 0 0 1-2 1.2L14.8 21h-4l-.3-2.1a7 7 0 0 1-2-1.2l-1.9.7-2-3.4 1.6-1.2a7 7 0 0 1 0-2.4L4.6 9.9l2-3.4 1.9.7a7 7 0 0 1 2-1.2L10.8 3h4l.3 2a7 7 0 0 1 2 1.2l1.9-.7 2 3.4-1.6 1.2a7 7 0 0 1 0 2.4z',
  documentation: 'M3 5c3-1 6-1 9 1.2C15 4 18 4 21 5v14c-3-1-6-1-9 1.2C9 18 6 18 3 19zM12 6.2v14',
  // Sections inside groups.
  providers: 'M3 7l9-4 9 4-9 4zM3 7v10l9 4 9-4V7M12 11v10',
  'labor-types': 'M14.7 6.3a4 4 0 0 0-5.4 5.2L3.5 17.3a1.8 1.8 0 0 0 2.5 2.5l5.8-5.8a4 4 0 0 0 5.2-5.4l-2.4 2.4-2.3-.4-.4-2.3z',
  stages: 'M4 20h4v-4h4v-4h4V8h4M4 20V4',
  crops: 'M12 21V10M12 14c-4 0-6-2.5-6-6 4 0 6 2.5 6 6zM12 10c0-3.5 2-6 6-6 0 3.5-2 6-6 6zM7 21h10',
  campaigns: 'M4 5.5h16v15H4zM4 10h16M8.5 3v5M15.5 3v5',
  'soil-analyses': 'M4 9c2.7-1.3 5.3-1.3 8 0s5.3 1.3 8 0M4 14c2.7-1.3 5.3-1.3 8 0s5.3 1.3 8 0M4 19h16M12 3v8',
  'seed-analyses': 'M12 3c4.5 2 6.5 6 6.5 9.5S15.6 20 12 20s-6.5-4-6.5-7.5S7.5 5 12 3zM12 7.5V20',
  'plot-campaign-areas': 'M4 4h16v16H4zM4 12h16M12 4v16',
  recipes: 'M6 3h9l3 3v15H6zM9 9h6M9 13h6M9 17h3',
  'recipe-lines': 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  'import-records': 'M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4M12 8v4l3 2',
  staff: 'M4 5h16v14H4zM9 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6 16c.4-2 1.5-3 3-3s2.6 1 3 3M14.5 9h3M14.5 13h3',
  users: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.6-3.6 3.2-5.5 6.5-5.5 1.6 0 3 .4 4.1 1.3M17 12.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM17 17.5v4M17 20h2',
  'operacion-del-negocio': 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
  // Controls.
  'menu-collapse': 'M4 4h16v16H4zM9 4v16M15.5 9.5L13 12l2.5 2.5',
  'menu-expand': 'M4 4h16v16H4zM9 4v16M13 9.5l2.5 2.5-2.5 2.5',
  menu: 'M4 6.5h16M4 12h16M4 17.5h16',
  close: 'M6 6l12 12M18 6L6 18',
  back: 'M19 12H5.5M11 5.5L4.5 12l6.5 6.5',
  // round-density S14, S16: the create panel (hide, show, pin) and the list or cards view.
  'panel-hide': 'M4 4h16v16H4zM14 4v16M8 9.5l2.5 2.5L8 14.5',
  'panel-show': 'M4 4h16v16H4zM14 4v16M10.5 9.5L8 12l2.5 2.5',
  pin: 'M9 4h6M10 4v6l-3 4h10l-3-4V4M12 14v6',
  'view-list': 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  'view-cards': 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
};

/** One line icon by name; an unknown name draws a small dot, so a new section never breaks the menu. */
export function Icon({ name, size = 20, className = 'bo-icon' }) {
  const d = paths[name];
  return <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    {d ? <path d={d} /> : <circle cx="12" cy="12" r="2.5" />}</svg>;
}
