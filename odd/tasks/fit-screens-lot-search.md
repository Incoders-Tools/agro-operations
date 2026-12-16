# Password visibility, screen-filling layouts, short placeholders, basic login help and mobile lot search

Owner round of 2026-12-16 after the first staging use. Web only.

## Specs
- S1: "En los campos de contraseña debemos permitir el ojo de visualizar u ocultar el input." Every password input
  (login, forced change, Mi cuenta) has a show/hide button (aria-pressed, accessible name "Mostrar contraseña" /
  "Ocultar contraseña") that keeps focus and caret.
- S2: "En OT intentemos que el buscador reducir a simplemente nombre o principio... y demás placeholders así el usuario
  los ve completos." Short placeholders that fit their control in every combobox and input of the OT sheet (e.g.
  "Nombre o principio activo", "Nombre o CUIT", "Contratista", "Ingeniero"), and the same rule across the app.
- S3: "Aprovechemos toda la pantalla conforme el monitor que use el usuario logueado. Los ingenieros acceden a veces
  con un tv para poder ver mucha info. Que se adapte a sus dispositivos." No fixed max width on the main content; the
  layout grows with the viewport and scales type and spacing on large screens (1920 px, 2560 px and TV) so more data
  fits and stays readable; phones and tablets keep working.
- S4: "En la ayuda de login no se si ofrecería tanta información inclusive como se corre el producto en local, usuarios
  y demás. Esa debe ser una ayuda básica para que el usuario sepa cómo acceder y nada más, recordarle que si no recuerda
  puede recuperar la contraseña etc etc." The login screen and Mi cuenta open a short help (`ingresar`): how to sign
  in, first-login password change, show/hide password, and that a forgotten password is restored by the system
  administrator. Local run and administration content stays out of it.
- S5: "Al agregar más de 1 insumo se superponen los selectores del campo." No text in a combobox overlaps its arrow or a
  neighbour, focused or not, with any number of input lines.
- S6: "De qué manera podemos mejorar la propuesta de los ABMS, de manera tal que no necesiten scroll al menos para alta
  y edición. Me gusta que aparezca en la misma pantalla que el listado porque eso da agilidad al proceso de CRUD pero
  aprovechemos más la pantalla para que no deba usarse el scrolling tantas veces por pantalla. De lo contrario quedan 3
  scrolls ... me gusta también que aparezca directamente el form de alta sin estar oculto". List and form stay side by
  side with the create form visible; the page itself does not scroll on desktop: the list scrolls inside its panel,
  the form lays its fields in columns so create and edit fit without scrolling at 1440x900 (clients, fields, plots,
  contractors, inputs, providers, staff, users, catalogs).
- S7: "Sección mi cuenta corta el email intentemos aprovechar toda la celda de esa fila para que entre en la misma fila
  sin hacer salto de línea" — identity values use the full row; the email stays on one line.
- S8: "En qué url quedaría la búsqueda de los lotes que es una de las herramientas más importantes del sistema que debe
  ser mobile porque la usarían cuando estén en el campo?" Per L2: `/lotes` opens a mobile-first "Buscar lote" screen
  (pinned in the menu) searching all plots by code, plot, field or client, showing per plot: client, field, area,
  crops per campaign, soil analyses and recent work orders, with a link to the plot in Clientes. `/` redirects to
  `/backoffice` (login) wherever the demo is disabled.

## Tasks
- T1 (S1-S7) worker: UI changes and help. | done
- T2 (S8) worker: lot search screen, `/lotes` route, root redirect. | done
- T3: local browser verification (1440x900, 2560x1440, 390 px), push, staging check. | done

## Log
- L1 (owner, 2026-12-16, verbatim): "1. En los campos de contrasenia debemos permitir el ojo de visualizar u ocultar el
  input. 2. El administrador incoders tools podemos eliminarlos. Me basta con admin incoders. ya ingrese. 3. En OT
  intentemos que el buscador reducir a simplemente nombre o principio... y demas placeholders asi el usuario los ve
  completos. Aprovechemos toda la pantalla conforme el monitor que use el usuario logueado. Los ingenieros acceden a
  veces con un tv para poder ver mucha info. Que se adapte a sus dispositivos. [captura] 4. En la ayuda de login no se
  si ofreceria tanta informacion inclusive como se corre el producto en local, usuarios y demas. Esa debe ser una
  ayuda basica para que el usuario sepa como acceder y nada mas, recordarle que si no recuerda puede recuperar la
  contrasenia etc etc. 5. Al agregar mas de 1 insumo se superponen los selectores del campo [captura]. 6. De que manera
  podemos mejorar la propuesta de los ABMS, de manera tal que no necesiten scroll al menos para alta y edicion. Me gusta
  que aparezca en la misma pantalla que el listado porque eso da agilidad al proceso de CRUD pero aprovechemos mas la
  pantalla para que no deba usarse el scrolling tantas veces por pantalla. De lo contrario quedan 3 scrolls [captura]
  me gusta tambien que aparezca directamente el form de alta sin estar oculto o detras de la apertura de algun boton.
  7. Seccion mi cuenta corta el email intentemos aprovechar toda la celda de esa fila para que entre en la misma fila
  sin hacer salto de linea, es un nombre corto ademas. [captura] 8. En que url quedaria la busqueda de los lotes que es
  una de las herramientas mas importantes del sistema que debe ser mobile porque la usarian cuando esten en el campo?
  Porque al acceder a: https://web-staging-a9e2ac9f.up.railway.app/ [captura 404]"
- L2 (decision): the lot search did not exist as its own screen (plots live under Clientes > campo); `/` was the local
  demo notebook, 404 in staging. Item 2 done on staging by deleting the unused administrator after confirming
  admin@incoders.com.ar is active with its password changed.
- L3 (T3 evidence, local browser on real data, nothing saved): password toggle switches type and aria-pressed; login
  lands on OT; OT sheet at 1440x900 with 4 input lines: every placeholder fits, 0 overlaps, choosing an input focuses
  its dose; Clientes, Insumos and Contratistas create (and Insumos edit) with 0 px page scroll and 0 px form scroll; Mi
  cuenta email on one line; /lotes at 390 px lands on Buscar lote, "bloque" gives 18 cards of 66 px, the plot sheet shows
  data, crops, soil and orders sections, browser back returns to the results, "Ver en Clientes" opens client > field >
  plot; a plot with an OT lists "BLANCO Nº 1511 · Emitida · Imprimir / PDF"; 2560 px zoom 1.25 and 3840 px zoom 1.75
  without horizontal overflow; no page errors.

