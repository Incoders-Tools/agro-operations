# Collapsible menu rail, landing on OT, keyboard flow in the OT sheet and document scroll spy

Owner round of 2026-11-30. UI only (web/app/backoffice).

## Specs
- S1: "El menu lateral debe poder colapsarse para que el usuario gane espacio en la pantalla y mostramos con iconos
  representativos los items mas significativos. Los del catalogo son los menos utilizados, podemos con criterio elegir
  de momento los que consideramos que mas se utilizarian segun el negocio, y mas adelante medimos y mostramos en funcion
  de lo que los usuarios mas usan, para no mostrar absolutamente todas las herramientas que son muchas, o si encontras
  una forma de mostrarlo por agrupadores seria genial." Per L2: a collapse toggle at the top of the sidebar switches
  between the expanded menu and an icon rail (state remembered per browser). Both modes show pinned primary items
  (Órdenes de trabajo, Clientes, Insumos, Contratistas, Comparación de presupuestos) with icons, then the remaining
  groups (Catálogos, Planificación, Auditoría, Administración, Documentación). In the rail every group is one icon that
  opens a flyout with its items; every icon has a tooltip and an accessible name. The active section is highlighted in
  both modes.
- S2: "Si el usuario desea minimiza todos los agrupadores del sistema, actualmente no puedo minimizar Operacion sin
  abrir otro agrupador." Any group can be closed, including the active section's; all groups may be closed at once.
  Opening a group still closes the others, so the menu fits without a scrollbar.
- S3: "El login que sea un poco mas ancho asi no hay que saltar de linea esto" — the login panel is wider so "La
  demostración de cuaderno de campo no usa estos datos." fits on one line at 1280 px.
- S4: "Ni bien inicia sesion un usuario la primer pantalla que aparece debe ser OT." After login (and after logout and a
  new login) the first section is Órdenes de trabajo.
- S5: "En la carga de Ot cada vez que un usuario hace input en un campo debemos saltar al campo mas cercano sin completar
  con el cursor." In the OT sheet, completing a field moves focus to the next empty field in reading order: on choosing
  a combobox option, a date or a native select value, and on Enter in a text or number field (Enter no longer submits
  the sheet; Ctrl+Enter or the "Emitir orden" button does). If nothing is left empty, focus goes to "Emitir orden".
  Typing characters never moves focus.
- S6: "En el documento de operacion del negocio, mientras se va scroleando deberia ir moviendose por las opciones e
  items del contenido menu lateral, es decir el sistema debe ir indicando claramente donde esta posicionado el usuario."
  The table of contents highlights the section being read (H2 and H3, aria-current="location"), updates while
  scrolling, keeps the highlighted entry visible inside the TOC, and clicking an entry scrolls to it.

## Tasks
- T1 (S1-S6) worker: navigation model + rail + icons, login width, landing, OT focus flow, scroll spy, tests. | done
- T2: browser verification at 1440x900 and 390 px, push. | done

## Log
- L1 (owner, 2026-11-30, verbatim): "Algunos ajustes: 1. El menu lateral debe poder colapsarse para que el usuario gane
  espacio en la pantalla y mostramos con iconos representativos los items mas significativos. Los del catalogo son los
  menos utilizados, podemos con criterio elegir de momento los que consideramos que mas se utilizarian segun el
  negocio, y mas adelante medimos y mostramos en funcion de lo que los usuarios mas usan, para no mostrar absolutamente
  todas las herramientas que son muchas, o si encontras una forma de mostrarlo por agrupadores seria genial. Menu tipo
  este de otr sistema mio: [captura] 2. Si el usuario desea minimiza todos los agrupadores del sistema, actualmente no
  puedo minimizar Operacion sin abrir otro agrupador. 3. El login que sea un poco mas ancho asi no hay que saltar de
  linea esto: [captura] 4. Ni bien inicia sesion un usuario la primer pantalla que aparece debe ser OT. 5. En la carga
  de Ot cada vez que un usuario hace input en un campo debemos saltar al campo mas cercano sin completar con el cursor.
  6. En el documento de operacion del negocio, mientras se va scroleando deberia ir moviendose por las opciones e items
  del contenido menu lateral, es decir el sistema debe ir indicando claramente donde esta posicionado el usuario."
- L2 (decision): pinned primary items chosen by business use until usage is measured (OT is the core document; clients
  hold fields, plots and soil analyses; inputs and contractors are picked on every OT; quotes are a recurring client
  request). Usage measurement is a later round. The reference screenshot shows a rail with a collapse toggle, a home
  icon and icon groups separated by dividers.
- L3 (decision): "saltar" happens when a field is completed, not on each keystroke, so typing a variety, a dose or an
  area is never interrupted; Enter completes a typed field.
- L4 (T2 evidence, browser on real data, nothing saved): login footer on one line at 1440 px (20 px); landing is
  Órdenes de trabajo; all groups closed with 0 open; Catálogos open leaves 0 px overflow; pinned items OT, Clientes,
  Insumos, Contratistas, Comparación de presupuestos; rail 64 px with 5 pinned icons, Catálogos flyout lists its 6
  sections, Escape closes it and returns focus to the icon, choosing "Labores" navigates; OT sheet focus moves client ->
  labor (firm preselected) -> stage -> contractor -> campaign, typing keeps focus, Enter in Variedad moves on and does
  not submit; TOC follows reading (0 px: first section, 1,500 px: Campañas, 5,000 px: Labores y etapas) with its H2
  marked and the active entry visible inside the TOC; 390 px without overflow and without the rail toggle; no page
  errors. The dev server had stopped and was restarted with the BAT (web 3200, API 5081).
