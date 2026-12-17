# Polish, delete and deactivate, notebook views and provenance paging

Owner round of 2026-12-17. Screenshots are described in L2. Every UI rule of earlier rounds still holds (no horizontal
overflow, labels on one line, list and form side by side without page scroll at 1440x900, help docs updated).

## Specs
- S1 (item 1): "Se está agregando un scroll horizontal innecesario." No section shows a page-level horizontal
  scrollbar at 1280, 1440, 1920 or 390 px (Contratistas with three list columns was the case).
- S2 (item 2): "Cuando se haga nuevo 'entity' que posicione el cursor el sistema en el primer campo." Starting a new
  record (Nuevo ..., after Descartar, after a create) focuses the form's first field; editing focuses it too.
- S3 (item 3): "El caso que probé el cierre de notificación estuvo bien la funcionalidad pero la estética no es la
  adecuada quedó mal maquetada [...] y estimo que así estará en todos los forms." The error notice sits under the
  form's top bar, aligned with the fields' left and right edges, with a proper icon close button vertically centred;
  same in every form.
- S4 (item 4): "Se podrá centralizar en el centro de la columna." Buscar lote list view: rows use one fixed column grid
  (code + name | field · client | area); the field · client text is centred in its column and the column is the same
  on every row.
- S5 (item 5): "En clientes (habría que revisar también los demás forms) que comprimida la descripción junto al switch
  view list and cards." List panel headers: title and actions (Nuevo, Actualizar, Lista/Tarjetas) on one row, the
  description on its own full-width row below; never squeezed. Every list panel.
- S6 (item 6): "En el tablero de rendimiento quedó muy comprimido este componente [...] además desalineados lote y
  períodos [...] y quizá podría subir a la derecha de insumos utilizados para poder visualizar todo dentro de la
  misma pantalla, siempre tiene que ser responsivo de todas maneras [...] y el título de Período A y Período B con
  las campañas no me convence del todo porque pareciera que tiene un problema de estilos, busquémosle otra forma
  similar." Yields chart readable (wider bars and labels, values not squeezed); Lote and the two periods aligned on
  one top line; layout at >= 1280: Insumos utilizados and Rendimiento side by side, Labores por tipo next to them as
  space allows, so the board fits more on one screen; stacked on smaller screens; Período A/B shown as a card header
  (colour chip + title inside the card), not a fieldset legend cutting the border.
- S7 (item 7): "Cuaderno de campo sigue teniendo que mejorar el reporte de información ya que está todo muy
  verticalizado [...]" a) the plot header (name, code, crop, area, state) uses less vertical space (not cramped);
  b) the plot explorer (left index) can be collapsed to the side like the form panels, with animation, only if the
  user wants, remembered per user; c) a view switch for the plot sheet: "Dos columnas" (current: 01 history and 02
  orders side by side) and "Ancho completo" (02 orders as a horizontal strip above, then 01 history using the full
  width), plus a compact "Lista" view that reports labors and OTs as a dense table (date, Nº, labor, stage,
  contractor, area, inputs, state); remembered per user; mobile stays vertical; d) an engineer note (answerable,
  key `notebook-filters`): "¿Hace falta filtrar el cuaderno por fecha y por campaña? ¿Está bien que el historial se
  ordene por fecha descendente (lo más reciente primero)?"; e) an informative message (not answerable): "Esta
  herramienta, como tantas otras, se trabajará en detalle con ustedes hasta encontrar la forma que mejor se ajuste a
  la operación."
- S8 (item 8): "En los formularios no tengo posibilidad de eliminación ni de baja." Per L3: master and catalog records
  (clients, commercial firms, fields, plots, inputs, contractors, labor types, stages, crops, campaigns, providers,
  provider contacts, recipes, staff) get "Dar de baja" / "Reactivar" (reversible; hidden from pickers for new
  records; listed with a "De baja" pill; lists hide them unless "Mostrar dados de baja" is on) and "Eliminar" only
  when nothing references the record (409 otherwise, message: "No se puede eliminar porque está en uso. Puedes darlo
  de baja."). Dependent records without history (soil and seed analyses, plot crops, plot campaign areas, recipe
  lines, quotes) get "Eliminar". Every delete asks for confirmation ("¿Eliminar <name>? Esta acción no se puede
  deshacer."). Work orders keep their existing cancel flow; imported orders stay read-only.
- S9 (items 9 and 13): "Edité una labor, fijé el form de alta/edición y lo fijé y al guardar se desfija y se oculta
  el panel. La idea de fijarlo es que si el usuario quiere trabajarlo siempre fijado se fija y la próxima vez que
  entre a esa herramienta lo encuentra fijado. O colapsado según haya decidido. Siempre se guarda la última opción.
  [...] Mientras está fijado no puede ocultarse, debe desfijarse, ese es el funcionamiento." / "El funcionamiento de
  pin form es se abre lo próximo es pinnear. Si pinnea para poder ocultar debe despinnear." Panel states: hidden ->
  (Nuevo / Editar) open; open: buttons "Fijar" and "Ocultar"; pinned: only "Desfijar" (no hide); unpinning returns
  to open. Saving or discarding never changes a pinned panel; an open (unpinned) panel closes after save/discard.
  The stored choice is pinned or hidden (the last one taken), default pinned.
- S10 (item 9b): "El estado de importar sin verificar lo veo muy pegado al otro pill, ¿es correcto?" No: everywhere
  an imported order shows one pill, "Importada, sin verificar" (OT list, OT cards, notebook history and last order,
  plot detail); pills that do appear together have an 8 px gap.
- S11 (item 10): "Tampoco visualizo correctamente alineado los estados cuando son cards y importados sin verificar."
  OT cards: label/value rows aligned; the state value sits in the value column like the others.
- S12 (item 11): "En procedencia podríamos aprovechar toda la pantalla y manejar paginación tanto de back como de
  front porque son muchos datos." Procedencia uses the full width (no empty right half) and pages: API
  GET /import-records with limit (default 100, max 500), offset and X-Total-Count (newest first, optional filters
  kept); web shows "Mostrando N de T" and "Cargar más" like the OT list, plus a text search if the API supports it.
- S13 (item 12): "Cuando mostramos el loader que bloquea la pantalla mientras cargamos información no queda centrado
  perfectamente en la pantalla, debería quedar centrado y establecer readonly todo lo que el usuario no puede
  modificar ni tocar mientras tanto." The blocking loader is centred in the viewport (both axes, any scroll) and the
  content behind is inert (no focus, no clicks, no typing) while it shows.
- S14 (item 14): "Cuando accedo desde mobile iPhone veo otro ícono de terra IA que el que veo en la web." The brand
  mark is drawn as SVG everywhere (login, shell, notebook), never as a text glyph that iOS renders as an emoji; the
  apple-touch-icon and icons match the web mark.

## Tasks
- T1 (S8 API, S12 API): migration 018 (active flags), delete and deactivate routes, import-records paging. worker | done
- T2 (S1, S2, S3, S5, S9, S13): shell and form behaviour. worker | done
- T3 (S8 web, S12 web): delete, deactivate and reactivate UI; Procedencia paging. worker | done
- T4 (S4, S10, S11, S14): lists, pills, cards, brand mark. worker | done
- T5 (S6): dashboard layout. worker | done
- T6 (S7): notebook density, collapsible explorer, view modes, notes. worker | done
- T7: verify API, browser check, backups, push, deploy api and web by commit, staging check.

## Log
- L1 (owner, 2026-12-17, verbatim): "Algunos ajustes. 1. Se esta agregando un scroll horizontal innecesario [captura]
  2. Cuando se haga nuevo "entity" que posicione el cursor el sistema en el primer campo. 3. El caso que probe el
  cierre de notificacion estuvo bien la funcionalidad pero la estetica no es la adecuada quedo mal maquetada:
  [captura] y estimo que asi estara en todos los forms 4. Se podra centralizar en el centro de la "columna" [captura]
  5. En clientes (habria que revisar tambien los demas forms) que comprimida la descripcion junto al switch view list
  and cards. [captura] 6. En el tablero de rendimiento quedo muy comprimido este componente: [captura] ademas
  desalineados lote y periodos [captura] y quiza podria subir a la derecha de insumos utilizado para poder visualizar
  todo dentro de la misma pantalla, siempre tiene que ser responsivo de todas maneras: [captura] y el titulo de
  Periodo A y Periodo B con las campanias no me convence del todo porque pareciera que tiene un problema de estilos,
  busquemosle otra forma similar. 7. Cuaderno de campo sigue teniendo que mejorar el reporte de informacion ya que
  esta todo muy verticalizado, tengo que scrollear demasiado para ver informacion relevante, quiza podemos subir un
  poco toda la parte inicial de cultivo, superfice, nombre de lote etc ( no muy comprimido pero si reducir espacios).
  Poder comprimir hacia el lateral tipo menu colapsable como hacemos con los forms (con su animacion de collapsed) el
  explorador de lotes: [captura] solo si el usuario lo desea. Ademas, tener la posibilidad de usar otra vista mucho
  mas colapsada tipo listas donde reportemos los labores y las OT. Y quiza para aprovechar el ancho de la pantalla
  Ordenes puede quedar renderizado de manera horizontal arriba de 01 (que siempre tiene mas datos) y luego todo el
  ancho de la pantalla para mostrar 01 [captura] quiza esa sea el cambio de vista. Dos columnas o unica columna. Es
  decir mostramos los datos aprovechando todo el monitor horizontal, o mostramos con dos columnas como se ve ahora,
  se me ocurren esas opciones para mejorar la visibilidad de esa herramienta al menos en desktop. Y que en mobile se
  adapte tambien. Aunque en mobile siempre se busca verticalidad. Dejemos una nota para los ingenieros con la
  pregunta de si seria necesario un filtro por fecha y campania y si el orden del reporte esta bien que sea
  descendente por fecha (es decir las ultimas primero). Ademas dejemos una nota o mensaje (no para responder) pero si
  que indique que esta herramienta como otras tantas debe trabajarse detalladamente hasta encontrar la que mejor se
  ajuste a la operacion. 8. En los formularios no tengo posibilidad de eliminacion ni de baja. 9. Edite una labor
  fije el form de alta/edicion y lo fije y al guardar se desfija y se oculta el panel. La idea de fijarlo es que si
  el usuario quiere trabajarlo siempre fijado se fija y la proxima vez que entre a esa herramienta lo encuentra
  fijado. O colapsado segun haya decidido. Siempre se guarda la ultima opcion. Es decir ese panel se tiene que poder
  fijar y ocultar, si se fija debe desfijarse y ahi se cuenta con la posibilidad de ocultar. Mientras esta fijado no
  puede ocultarse, debe desfijarse, ese es el funcionamiento. 9. El estado de importar sin verificar lo veo muy
  pegado al otro pill, es correcto? [captura] 10. Tampoco visualizo correctamente alineado los estados cuando son
  cards y importados sin verificar, debemos buscar ordenar eso [captura] 11. En procedencia podriamos aprovechar toda
  la pantalla y manejar paginacion tanto de back como de front porque son muchos datos [captura] 12. Cuando
  mostramos el loader que bloquea la pantalla mientras cargamos informacion no queda centrado perfectamente en la
  pantalla, deberia quedar centrado y establecer readonly todo lo que el usuario no puede modificar ni tocar
  mientras tanto 13. El funcionamiento de pinn form es se abre lo proximo es pinnear. Si pinnea para poder ocultar
  debe despinnear. 14. Cuando accedo desde mobile iPHone veo otro icono de terra IA que el que veo en la web:
  [captura]"
- L2 (evidence, screenshots read by the parent): 1 Contratistas at about 1900 px with a page-level horizontal
  scrollbar; 3 Insumos form: the notice "Revisa los 2 campos marcados antes de guardar." with a small "x" sits above
  the top bar, out of line with the fields; 4 Buscar lote list rows: field · client text starts at different x; 5
  Clientes list header: description wrapped under the title beside the toggle; 6 dashboard: yields bars narrow with
  values squeezed at the right, Lote field top lower than the period fieldsets, legend "Período A" cutting the
  fieldset border, Labores por tipo card leaving an empty area at the right of Insumos; 7 notebook: plot explorer
  cards on the left, sheet with large "3A" header, crop/area/state row, then 01 Historial and 02 Órdenes in two
  columns; 9b OT list: "Importada" and dashed "Importada, sin verificar" stacked tight; 10 OT cards: state pills out
  of the value column; 11 Procedencia: 6,670 records in a half-width two-column card grid; 14 iPhone login: the mark
  shows as the green "eight-spoked asterisk" emoji.
- L3 (decision by the parent for S8, reported to the owner): deactivation is reversible and keeps history; hard delete
  only for unreferenced records, always confirmed; dependent records without history are delete-only; staff keeps its
  existing active flag; accounts keep their own deactivate flow.
- L4 (T7 evidence): independent verify of c301d73: no blockers; 018 additive with no table rewrite, every FK RESTRICT,
  nothing with history deletable (imported orders and provenance included), deletes transactional and revision
  guarded, paging bounded and parameterized, auth and CSRF on every route. Follow-ups (not blockers): the workbook
  importer would stop on a new field under a deactivated client; new orders check the firm but not its client or the
  plots' fields for being active; deleting a decided comparison removes its decision. Local: before-018 dump taken,
  018 applied (5,369 orders kept). Browser check at 1440x900 and 390: no page overflow; pin model unpin/hide/show/pin
  and reload as specified; notice under the top bar aligned with the fields, 32 px centred close; edit focuses the
  first field and shows Dar de baja/Eliminar with a confirmation that Escape closes; list header description below;
  OT list and cards one pill; plot list column aligned; dashboard filters on one line, yields beside inputs; notebook
  explorer rail, three views, list table, choices kept after reload; brand mark is SVG with apple-icon and
  theme-color. Found and fixed: React warned about an unstable server snapshot in the blocking overlay (32aa01e,
  guard test), Nuevo from a hidden panel did not focus the first field, Procedencia had the big header and a narrow
  column (both fixed and re-measured: focus on the first field, 1132 of 1180 px, 30 px title).
- L5 (owner, 2026-12-17, verbatim): "Existen fechas dentro del listado de OT que estan haciendo saltos de lineas.
  Deberiamos corregir eso y aprovechar el espacio. Si colapso el menu lateral se reacomoda, pero no deberia pasar
  esto. Siempre deberia verse completo el valor. [captura] en tal caso reducimos el campo estado o la columna de
  impresion PDF si es posible para ganar espacio." Done: OT list dates and the state pill never wrap, the print
  column says "PDF" (full name kept for screen readers and as a tooltip), and the OT list uses the full width with the
  compact header; checked at 1280, 1440 and 1920 with the menu open (no wrap, no page overflow).

