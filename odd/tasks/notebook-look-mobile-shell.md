# Field notebook with the local notebook's look, modern mobile shell, imported rotation fix

Owner round of 2026-12-16 after seeing /cuaderno on staging from a phone. Web only.

## Specs
- S1: "no estoy del todo conforme con la versión online que estamos presentando parece un poco anticuada con el botón de
  ayuda, el usuario y theme entre medio de la operación, el scroll horizontal..." On phones and tablets (<= 950 px) the
  backoffice shell is one compact top app bar (brand mark, Ayuda as an icon button, theme and the user avatar menu)
  and the navigation opens from a menu button as a drawer (pinned items first, then the groups); no horizontal
  scrolling strip and no second bar between the header and the content. No horizontal page overflow anywhere at 390 px.
- S2: "este no era el caso que yo visualizaba en local, lo que veo en local fíjate cómo es ... no entiendo porque no
  estamos alineados. Qué diferencia existe entre uno y el otro?" Per L2, /cuaderno adopts the local notebook's design:
  its own full-screen layout without the backoffice sidebar — dark top bar "CUADERNO DE CAMPO" with the brand mark,
  Ayuda, theme and the user menu (plus a link back to the backoffice); left index ("Explorar", title "Lotes" with count,
  search, numbered list items with code · plot, field · client, arrow); right plot page with the big hero title (plot
  name / code), client / field kicker, a round stamp (e.g. the current campaign or "Sin verificar" when the current crop
  is imported), the facts row (current crop, area, status), then "01 / Bitácora — Historial" and "02 / Estado — Órdenes"
  side by side on desktop with the latest issued order shown as the "order paper". Real data and every behaviour of the
  current notebook (search, deep link, history filters, browser back, phone single column) stay.
- S3: Bug seen on staging: the current crop shows "[object Object]" and "Campaña campanias" for plots whose provenance
  came from the first import, which stores rotations as `campanias: {"22-23": "PASTURA", ...}` instead of
  `"CAMPAÑA 22-23": "PASTURA"` keys. Both payload shapes yield the same rotations. Long names wrap at word or underscore
  boundaries, never in the middle of a word ("AGROPECUARIA_EL_REF / UGIO").

## Tasks
- T1 (S1-S3) worker. | done
- T2: browser check at 390 px and 1440x900 (light and dark), push, confirm the deployed commit on Railway, staging check. | done

## Log
- L1 (owner, 2026-12-16, verbatim): "Ahora si lo puedo ver aunque no estoy del todo conforme con la version online que
  estamos presentando parece un poco anticuada con el boton de ayuda, el usuario y theme entre medio de la operacion, el
  scroll horizontal...[captura staging móvil] ademas este no era el caso que yo visualizaba en local, lo que veo en local
  fijate como es: [captura local] no entiendo porque no estamos alineados. Que diferencia existe entre uno y el otro?"
- L2 (evidence): the local screenshot is `/` on 127.0.0.1:3200, the original synthetic notebook (web/app/preview.jsx,
  invented data, local only). Staging shows `/cuaderno`, the new real-data notebook rendered inside the backoffice
  shell. Same code base and same version in both environments; they are two different pages. 10 plots (first import)
  carry the `campanias` payload shape; the rest carry `CAMPAÑA yy-yy` keys.
- L3 (T2 evidence, local browser on real data, nothing saved): phone shell is one 60 px top bar, sidebar hidden, the
  menu opens a modal drawer with focus inside and Escape returns focus to the menu button, no horizontal overflow;
  first-import plot "Chico" shows PASTURA 22 for 26-27 (no "[object Object]", no "campanias"), stamp "Campaña 26-27 ·
  importado · sin verificar"; /cuaderno on desktop has no backoffice sidebar and shows BLANCO Nº 1511 as the order
  paper. The local dev server had gone stale after builds (/lotes and /cuaderno 404) and was restarted.

