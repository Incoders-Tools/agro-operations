# Field notebook with real data: plot current state and history

Owner round of 2026-12-16. Web only (existing protected API routes).

## Specs
- S1: "me refería a una búsqueda de lote ... que un usuario del sistema podía entrar a revisar el estado actual del
  lote. ... Ver el histórico de lo que pasó con ese lote y demás. Es cuando el ingeniero está en el campo y necesita
  información para enviar decisiones." / "Es el histórico del lote, eso lo teníamos funcionando en local era un cuaderno
  donde entraba y permitía buscar lotes y la pantalla tiene que ser responsive justamente porque acceden desde el
  teléfono. Es para usuarios logueados. Generalmente la accede un Ingeniero. En este caso Esteban debería poder."
  A "Cuaderno de campo" section at `/cuaderno` (and pinned in the menu), logged-in users of any role, mobile-first,
  with the look of the local synthetic notebook (index of plots with search + plot page with hero, facts, history).
- S2: Plot page "Estado actual": crop of the current campaign (plot crops of the latest campaign, else the imported
  workbook rotation for the latest season, marked "Importado, sin verificar"), last completed work order (date, labor,
  products), pending (emitida) work orders, latest soil analysis with key parameters, area.
- S3: Plot page "Historial", newest first, one timeline of: work orders that include the plot (date, number, labor,
  stage, contractor, status pill, products with dose/ha and unit, worked area, "Imprimir / PDF"), crops per campaign
  (crop, variety, renta/servicio, grain and forage yields), soil analyses (date, lab, method, results), and the imported
  workbook rotations per season from the plot's provenance raw payload (season label and raw text, e.g. "TRIGO/SOJA",
  marked "Importado, sin verificar"). Filters by type are optional chips.
- S4: Search by code, plot, field or client (reuse plot-search.mjs); the browser back button returns from a plot to the
  index; deep link `/cuaderno?lote=<plotId>` opens a plot directly. "Buscar lote" stays as it is.

## Tasks
- T1 (S1-S4) worker: notebook section, route, helpers, tests, help. | done
- T2: browser check (390 px and 1440x900, ingeniero-visible), push, staging check. | done

## Log
- L1 (owner, 2026-12-16, verbatim): "El buscador de lotes de momento lo podemos dejar, pero me referia a una busqueda de
  lote publica, que un usuario del sistema podia entrar a revisar el estado actual del lote. Eso donde quedo? Ver el
  historico de lo que paso con ese lote y demas. Es cuando el ingeniero esta en el campo y necesita informacion para
  enviar decisiones."
- L2 (owner answer to who may see it, verbatim): "Es el historico del lote, eso lo teniamos funcionando en local era un
  cuaderno donde entraba y permitia buscar lotes y la pantalla tiene que ser responsive justamente porque acceden desde
  el telefono. Es para usuarios logueados. Generlamente la accede un Ingeniero. En este caso Esteban deberia poder"
- L3 (evidence): the local notebook at `/` (web/app/preview.jsx, web/src/demo.mjs) used only invented data and was
  never connected to the API; staging redirects `/` to the backoffice.
- L4 (T2 evidence, local browser on real data, nothing saved): /cuaderno lands on Cuaderno de campo after login;
  "blanco cami" finds the plot; the plot page shows Estado actual (current crop SOJA 26-27 imported and unverified, no
  completed orders, 1 issued order BLANCO Nº 1511, no soil analysis) and a 6-entry history (1 order with product,
  dose/ha and total; 5 imported rotations 22-23..26-27); the rotation chip filters; browser back returns to the index;
  /cuaderno?lote=<id> opens the plot on desktop with the index beside it; no horizontal overflow, no page errors.

