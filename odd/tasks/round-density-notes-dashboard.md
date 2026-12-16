# Dense lists, aligned forms, per-user layout, engineer notes and a plot dashboard

Owner round of 2026-12-16 (second). Screenshots are named by item in L2. Every UI rule of earlier rounds still holds
(one searchable ComboField per entity picker, no label overlap, no horizontal overflow at 390 px, fill desktop and TV,
list and form side by side without page scroll at 1440x900, help docs updated when a screen changes).

## Specs
- S1 (item 1): "Los resultados del buscador de lotes deberían arrojar cards idénticas en tamaños, de lo contrario
  generan desorden." Every plot card in Buscar lote has the same height and width in a row and across rows; long
  names truncate with ellipsis (full text in title) instead of growing the card.
- S2 (item 2): "Cuando selecciono un lote para ver sus datos, veo demasiada información verticalizada con las órdenes,
  intentemos mostrar la mayor cantidad de info posible en la pantalla [...] en el recuadro rojo se ve como va todo
  hacia abajo eso no es correcto. aprovechemos toda la pantalla para armar listados." The plot detail in Buscar lote
  shows the orders as a full-width listing (table: number, date, labor, stage, contractor, area, inputs summary,
  status, print) below the plot data/crops/soil row; no text breaks per letter.
- S3 (item 3): "Cuando desde el lote voy a ver el lote en el cliente veo campos desalineados [...] rendimiento de
  grano." Fields of one form row align (inputs share a top line) in the plot-crop form and every other form.
- S4 (item 4): "Proveedores para reducir espacio sitio web puede ir en la misma línea que email, entrarían bien.
  además, como comentamos todos los campos email deben validar en real-time el formato para ayudar al usuario y
  evitar crear emails incorrectos. También validar si el proveedor ya existe por nro de cuit, el campo teléfono
  numérico. Cuando selecciono el campo tipo en el filtro se rompe la ui [...] además alinearía el formulario de
  creación al listado en vez de que estén desalineados."
  a) Provider form: Email and Sitio web on one row.
  b) Every email input shows the S4 email message while typing (after the first character typed and on blur), not
     only on submit; the submit stays blocked while invalid.
  c) Provider CUIT duplicate: while typing, a provider with the same CUIT digits (excluding the one being edited)
     shows "Ya existe un proveedor con este CUIT: <name>." and blocks saving; the API answers 409
     "Provider tax id already exists" on create and update (same digits, other provider), mapped to that message.
  d) Phone fields (every form) accept only digits, spaces, "+", "-", "(" and ")" (other characters are not typed),
     inputmode tel; the API rejects other characters with 400 "Invalid phone" (stored values not rewritten).
  e) The filter row and the list column start at the same top as the create form (list and form aligned).
- S5 (item 5): "El listado de lotes en cuaderno de campo también verticaliza mucho la información, necesitamos ver
  más información en pantalla. Y al menos en PC nota como los lotes aparecen desalineados, tratemos de alinear eso
  así queda todo prolijo y ordenado." Notebook plot rows: code, name, field · client and the arrow in fixed aligned
  columns, one line each where they fit (ellipsis), denser rows.
- S6 (item 6): "En todos los formularios que tienen scroll intentemos dejar fijado el encabezado con los botones
  fíjate el caso de análisis de suelo queda superpuesto al form trasero." The form header with Descartar/Crear stays
  fixed at the top of the scrolling form with an opaque background; content scrolls under it and is never visible
  above or behind it (soil analysis, OT sheet, every CRUD editor).
- S7 (item 7): "En análisis de suelo el campo método de muestreo no se llega a visualizar." Sampling method shows
  its selected option whole.
- S8 (item 8): "La búsqueda de lote lo mismo que 7." The plot picker in the soil form shows the selected plot whole
  and its options are readable.
- S9 (item 9): "El caso que te planteé en otro punto de rotura de UI pasa en todos lados que existan filtros [...] y
  en ambos laterales de los input filter no solo a la izquierda." When a filter combobox or select opens, its list
  lines up with the field on both sides (left and right) with the focus ring; the focus ring is not cut or offset
  from the open list. Everywhere there are filters and pickers.
- S10 (item 10): "Cuando un form da error tendría que poder cerrar la notif y con eso se borraría el errorMessage
  porque puede que el usuario desee no avanzar." The form error notice has a close button ("Cerrar aviso"); closing
  it removes the notice and the field error messages of that form; the values stay.
- S11 (item 11): "Lo marcados en rojo son campos desalineados [...] es más, trataría de que los nameFields sean en
  una única línea sin hacer saltos de línea." Labels (with "(opcional)") stay on one line in every form at 1440 px;
  inputs of one row align; a checkbox in a row aligns with the inputs.
- S12 (item 12): "Revisar todos los campos con selectores de entidades en el sistema que no permiten visualizar todo
  el nombre completo de lo que se está agregando (no exagerar el tamaño para que entren pero considerar los tamaños
  según lo más grande que sean los textos de esas entidades creadas, ejemplo: lote en superficie por campaña)."
  Entity pickers get widths sized to the longest typical label of their entity (plot, campaign, input, contractor,
  client, field, provider, crop, labor), never wider than needed.
- S13 (item 13): "Los lugares donde indicamos esta descripción 'Consulta y administra los datos guardados en
  PostgreSQL local.' no deberían existir esos textos, primero porque no estamos en local y segundo porque desde esta
  demo vamos a partir la herramienta o app real en caso de que avancemos en su construcción." No screen shows that
  text; each section gets a short description of what it holds, or none.
- S14 (item 14): "Me gustaría que todos los formularios donde manejamos alta, si bien por defecto pueda venir el
  form de alta ya abierto, que tenga un pinneable o botón para ocultar o pinnear por usuario. [...] Si el usuario lo
  oculta guardamos esa decisión para esa herramienta así la próxima vez la mostramos de esa manera. La última
  decisión del usuario queda guardada para renderizar eso. Que sea un dato rápido este y no haga que el sistema
  pierda velocidad de carga por esto. Pero que exista la posibilidad de ocultar ese panel y al ocultarse/visibilizarse
  que haga una animación entrando o yéndose." Every CRUD section with a create panel has a pin/hide button; hidden,
  the list takes the full width and a "Nuevo ..." button brings the panel back; editing a record shows the panel.
  The choice is stored per user and per section (local cache read synchronously at render, saved to the server in
  the background, loaded at login); the panel slides in and out (reduced motion: no animation).
- S15 (item 15): "En las herramientas recetas y líneas de recetas agreguemos una alerta para cuando entren los
  ingenieros a revisar la demo, que es algo a definir porque no recordamos si es algo fijo o que cambia en el tiempo.
  Quizá la herramienta pueda prescindirse." A yellow engineer note (S20 component) on Recetas and Líneas de receta
  asking whether a recipe is fixed or changes over time and whether the tool is needed.
- S16 (item 16): "Agreguemos a todas las herramientas que contengan listas [...] la posibilidad de manejar también
  visual de cards. Es decir lista o cards. View Switcher (selector de vista) o Layout Toggle." Every list (CRUD
  lists, OT list, Buscar lote, plot orders, notebook list, soil and seed analyses) has a List/Cards toggle; cards use
  equal sizes (S1); the choice is stored per user and per section like S14.
- S17 (item 17): "El listado de órdenes de trabajo que permita en cada header de cada columna clickear para ordenar
  por ese campo en número y en fecha. desc y asc." Each OT list column header sorts by that column asc/desc on
  click (aria-sort, an arrow); numbers and dates sort by value, server-side over the whole filtered list (paging
  keeps the order); default stays newest first.
- S18 (item 18): "La herramienta de comparación de presupuestos la bajaría a planificación." Menu: Comparación de
  presupuestos moves into Planificación.
- S19 (item 19): "La herramienta de buscar lotes que dentro cuenta con órdenes de trabajo también debe tener view
  switcher una vez corrijamos la verticalización." Plot detail orders get the S16 toggle.
- S20 (item 20): "Contratistas lo bajaría a catálogos. [...] Y en contratistas dejemos una alerta también o
  comentario amarillo [...] dentro del form en: Los contratistas ofrecen una o más labores? Para definir la
  cardinalidad. Y qué tal si dejamos una nota para que los propios Ingenieros cuando revisen puedan cargarnos la
  respuesta y nosotros luego la tomamos para trabajarlas? Que queden respondidas en la misma pantalla en una nota,
  al estilo notas de whimsical." Contratistas moves into Catálogos. A yellow note component (question, existing
  answers with author initials and date, a text box and "Responder") stored in the database (append-only answers,
  any signed-in user); shown in the contractor form with "¿Los contratistas ofrecen una o más labores?".
- S21 (item 20b): "En el ABM de clientes el campo de productores debería ser tipo chips, es decir que se puedan
  agregar o eliminar varios sobre el input. De momento no tenemos ABM, lo deberíamos dejar también anotado para
  investigarlo y que nos respondan si son eventuales o sería mejor darlos de alta en el sistema." Producers become
  a chips input (Enter or comma adds, x removes, stored as one name per line in the existing column) plus a yellow
  note asking whether producers are occasional or should have their own catalog.
- S22 (item 21): "Habría que tener un tablero donde indiquemos que la información no es del todo real pero que por
  ejemplo tomemos un filtro por lote y le mostremos el rendimiento de ese lote usando gráficos y demás [...] ver de
  manera más visual rendimientos de lotes por campañas por ejemplo según cultivos, mostrar gráficos de tortas de los
  insumos y cantidad utilizadas en el lote en una campaña y permitir comparar contra otra campaña. Todo debe poder
  compararse entre una campaña y la otra. La cantidad de labores que se realizaron en una campaña (siempre por
  campaña o período de tiempo específico cargado por el usuario). Mostrar también rendimiento promedio de cosecha,
  tanto de grano como de biomasa de forraje." A "Tablero" section: banner that the board is a demonstration and part
  of the data is illustrative; filter by plot (combobox) and period A vs period B (campaign or custom date range);
  pie charts of inputs and quantities used per period; labor counts per period; yields by campaign and crop (grain
  and forage biomass, from stored plot crops when present, otherwise illustrative values labelled as such); average
  harvest yield of grain and forage. Charts are hand-made SVG (no new dependency), readable in light and dark theme.

## Tasks
- T1 (S4c, S4d, S14 storage, S16 storage, S17 API, S20 storage): API, migration 017. worker | done
- T2 (S1, S3, S4a, S4b, S4e, S6-S13): form and list fixes. worker | done
- T3 (S14, S16, S17 web, S18, S20 menu): per-user panel and view toggles, sortable OT list, menu moves. worker | done
- T4 (S2, S5, S19): plot detail and notebook density. worker | done
- T5 (S15, S20 note, S21): engineer notes and producer chips; docs/engineer-questions Q23-Q25. worker | done
- T6 (S22): plot dashboard. worker | done
- T7: browser check, backup, push, deploy api and web by commit, staging check. | done

## Log
- L1 (owner, 2026-12-16, verbatim): "1. Los resultados del buscador de lotes deberian arrojar cards identicas en
  tamaos, de lo contrario generan desorden. [captura] 2. Cuando selecciono un lote para ver sus datos, veo demasiada
  informacion verticalizada con las ordenes, intentemos mostrar la mayor cantidad de info posible en la pantalla:
  [captura] en el recuadro rojo se ve como va todo hacia abajo eso no es correcto. aprovechemos toda la pantalla para
  armar listados. 3. Cuando desde el lote voy a ver el lote en el cliente veo campos desalineados [captura]
  rendimiento de grano. 4. Proveedores para reducir espacio sitio web puede ir en la misma linea que email,
  entrarian bien. [captura] ademas, como comentamos todos los campos email deben validar en real-time el formato
  para ayudar al usuario y evitar crear emails incorrectos. Tambien validar si el proveedor ya existe por nro de
  cuit, el campo telefono numerico. Cuando selecciono el cmapo tipo en el filtro se rompe la ui [captura] ademas
  alinearia el formulario de creacion al listado en vez de que esten desalineados. 5. El listado de lotes en
  cuaderno de campo tambien verticalia mucho la informacion, necesitamos ver mas informacion en pantalla. Y al menos
  en PC nota como los lotes aparecen desalineados, tratemos de alinear eso asi queda todo prolijo y ordenado
  [captura] 6. En todos los formularios que tienen scroll intentemos dejar fijado el encabezado con los botones
  fijate el caso de analisis de suelo queda superpuesto al form trasero: [captura] 7. En analisis de suelo el campo
  metodo de muestreo no se llega a visualizar [captura] 8. La busqueda de lote lo mismo que 7 [captura] 9. El caso
  que te plantie en otr punto de rotura de UI pasa en todos lados que existan filtros: [captura] y en ambos
  laterales de los input filter no solo a la izquierda. [captura] 10. Cuando un form da error tendria que poder
  cerrar la notif y con eso se borraria el errorMessage porque puede que el usuario desee no avanzar. [captura] 11.
  Lo marcados en rojo son campos desalineados [captura] es mas, trataria de que los nameFields sean en una unica
  linea sin hacer saltos de linea. 12. Revisar todos los campos con selectores de entidades en el sistema que no
  permiten visualizar todo el nombre completo de lo que se esta agregando (no exagerar el tamanio para que entren
  pero considerar los tamanios segun lo mas grande que sean los textos de esas entidades creadas, ejemplo: lote en
  superficie por campania) [captura] 13. Los lugares donde indicamos esta descripcion "Consulta y administra los
  datos guardados en PostgreSQL local." no deberian existir esos textos, primero porque no estamos en local y
  segundo porque desde esta demo vamos a partir la herramienta o app real en caso de que avancemos en su
  construccion. 14. Me gustaria que todos los formularios donde manejamos alta, si bien por defecto pueda venir el
  form de alta ya abierto, que tenga un pinneable o boton para ocultar o pinnear por usuario. Depende lo que desee
  cada usuario es como lo expondria en la UI el sistema. Si el usuario lo oculta guardamos esa decision para esa
  herramienta asi la proxima vez la mostramos de esa manera. La ultima decision del usuario queda guardada para
  renderizar eso. Que sea un dato rapido este y no haga que el sistema pierda velocidad de carga por esto. Pero que
  exista la posibilidad de ocultar ese panel y al ocultarse/visaibilizarse que haga una animacion entrando o
  yendose. 15. En las herramientas recetas y lineas de recetas agreguemos una alerta para cuando entren los
  ingenieros a revisar la demo, que es algo a definir porque no recordamos si es algo fijo o que cambia en el
  tiempo. Quiza la herramienta pueda prescindirse. 16. Agreguemos a todas las herramientas que contengan listas, es
  decir en toda la UI donde existan listados la posibilidad de manejar tambien visual de cards. Es decir lista o
  cards. View Switcher (selector de vista) o Layout Toggle (conmutador de diseño) 17. El listado de ordenes de
  trabajo que permita en cada header de cada columna clickear para ordenar por ese campo en numero y en fecha. desc
  y asc. 18. La herramienta de comparacion de presupuestos la bajaria a planificacion. 19. La herramienta de buscar
  lotes que dentro cuenta con ordenes de trabajo tambien debe tener view swticher una vez corrijamos la
  verticalizacion 20. Contratistas lo bajaria a catalogos. Se cargan muy eventualmente nuevos y una vez cargados
  casi no se editan. Y en contratistas dejemos una alerta tambien o comentario amarillo o como se te ocurra mejor
  dentro del form en: Los contratistas ofrecen una o mas labores? Para definir la cardinalidad. Y que tal si dejamos
  una nota para que los propios Ingenieros cuando revisen puedan cargarnos la respuesta y nosotros luego la tomamos
  para trabajarlas? Que queden respondidas en la misma pantalla en una nota, al estilo notas de whimsical: [captura]
  20. En el ABM de clientes el campo de productores deberia ser tipo cheaps, es decir que se puedan agregar o
  eliminar varios sobre el input. De momento no tenemos ABM, lo deberiamos dejar tambien anotado para investigarlo y
  que nos respondan si son eventuales o seria mejor darlos de alta en el sistema. 21. Habria que tener un tablero
  donde indiquemos que la informacion no es del todo real pero que por ejemplo tomemos un filtro por lote y le
  mostremos el rendimiento de ese lote usando graficos y demas para mostrarles que pueden hacerse ese tipo de cosas,
  ver de manera mas visual rendimientos de lotes por campanias por ejemplo segun cultivos, mostrar graficos de
  tortas de los insumos y cantidad utilizadas en el lote en una campania y permitir comparar contra otra campana.
  Todo debe poder compararse entre una campania y la otra. La cantidad de labores que se realizaron en una campania
  (siempre por campania o periodo de tiempo especifico cargado por el usuario). Mostrar tambien rendimiento promedio
  de cosecha, tanto de grano como de biomasa de forraje."
- L2 (evidence, screenshots read by the parent): 1 cards of Buscar lote with different heights (names on 1 or 2
  lines); 2 plot detail: orders card in a third-width column, firm name broken letter by letter; 3 plot-crop form,
  "Rendimiento de grano (kg/ha) (opcional)" wraps and pushes its input down; 4 provider form, Email alone in a row
  and Sitio web full width; the Tipo filter select opened; 5 notebook rows with plot name and field · client
  starting at different x; 6 soil form scrolled: field labels and hints visible above and behind the sticky header;
  7 "Estaciones de mu" clipped; 8 plot picker "REF - CANUTA -" clipped, options wrapping; 9 combobox list narrower
  than the focus ring on the right; 10 contractor form error notice "Revisa el campo marcado antes de guardar."
  without a close button; 11 Insumos: "Dosis mínima por ha (opcional)" wraps and its input drops below the row,
  checkbox "Requiere cono hueco" off-line; 12 Superficie por campaña plot picker shows "DON CARLOS-VA"; description
  "Consulta y administra los datos guardados en PostgreSQL local."; 20 Whimsical yellow note with author avatar.
- L3 (decisions by the parent, no product fork): layout choices (S14, S16) live in a new `layout` jsonb column of
  user_preferences, saved last-write-wins through PUT /me/preferences/layout so theme revisions are unaffected;
  engineer note answers are append-only rows in a new table; the dashboard computes from existing endpoints in the
  browser and draws SVG; producers stay in the existing text column, one per line; Q23-Q25 are added to
  docs/engineer-questions.md for the notes.
- L4 (T7 evidence): independent verify of 742c5ba: no blockers, 017 additive and rerunnable, no table rewrite, sort
  whitelist safe, tax id lock without deadlocks; follow-up applied: the phone message names the six-digit minimum
  (5d35c88). Local: the pre-017 dump failed (Git Bash path conversion) and the stack applied 017 anyway; data counts
  unchanged (5,369 orders) and a post-017 dump was taken (.local/backups/after-017.dump). The browser check found
  /backoffice 500 because T3 named a module layout.jsx (Next route file): renamed to layout-controls.jsx with a
  guard test (6650a53). It also found the plot order number hidden by the firm, duplicate status pills, mid-word
  breaks, a narrow plot page, cut notebook codes and empty forage values labelled as examples: fixed (ff33d79) and
  re-measured (one 49 px row per order, 1 pill, no broken values, codes whole, 5 KPI in one row, 0 overflow at 390).
  Staging pre-check (read-only): 0 phones failing the new rule, 0 shared provider tax ids, 0 client emails failing
  the email rule; Railway backup before-017-layout-notes.
- L5 (T7 deploy): main 6a4e933 pushed; api and web deployed by commit, both SUCCESS; staging records 017, keeps 5,469
  orders, serves the new strings (dashboard banner, engineer note, panel hide, close notice, CUIT duplicate) and
  answers 401 to anonymous /engineer-notes; /backoffice, /lotes and /cuaderno 200.

