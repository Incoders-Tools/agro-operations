# Expired sessions, instant theme switch and wider text fields

Owner round of 2026-12-16 after using staging from a phone. Web only.

## Specs
- S1: "el sistema queda indefinidamente cargando órdenes de trabajo que no encuentra" / "En la versión mobile visualizo
  varios errores". Per L2 the session had expired (every call 401). Any 401 on a protected call while signed in ends the
  session in the UI: it returns to the login with "Tu sesión venció. Ingresa de nuevo." and, after signing in again,
  reopens the same address (e.g. /cuaderno?lote=<id>). No section keeps a spinner after an error: every loader ends in
  data, an empty state or an error message.
- S2: "Luego de cambiar el theme la última vez tardó un montón en cambiarlo y quedó la pantalla colgada ... Ese cambio
  debería ser muy rápido." Switching the theme applies on the next frame without reloading data or remounting
  sections; saving the preference happens in the background and never blocks or reverts the screen (a failed save only
  shows a quiet notice in Mi cuenta).
- S3: "Campos email y sitio web los veo demasiado pequeños ningún sitio ni email entrarían allí." / "Nombre también
  fíjate que este caso no entra". In every form, long text fields (names, commercial names, email, website, address,
  producers, active ingredient, notes) get wide cells (at least two columns, or the full row), short fields (CUIT,
  phone, numbers, units, dates) keep narrow cells; a typical value (e.g. "GABARRELLA Y ASOCIADOS",
  "administracion@empresa.com.ar", "www.ejemplo.com.ar") is fully visible at 1440 px.

## Tasks
- T1 (S1-S3) worker. | done
- T2: browser check (1440 and 390), push, manual Railway deploy and commit check. | done

## Log
- L1 (owner, 2026-12-16, verbatim): "[captura] el sistema queda indefinidamente cargando ordenes de trabajo que no
  encuentra. Podemos simular datos para algun lote? Para que cargue info real? 2. En la version mobile visualizo varios
  errores [captura] 3. Luego de cambiar el theme la ultima vez tardo un monton en cambiarlo y quedo la pantalla colgada.
  Quiza sea porque recien acabamos de implementar todo? Ese cambio deberia ser muy rapido. 4. Respecto a tu pregunta no
  hay branches conectados aun [capturas] 5. Campos email y sitio web los veo demasiado pequenios ningun sitio ni email
  entrarian alli. [captura] 6." / "Nombre tambien fijate que este caso no entra [captura]"
- L2 (evidence): the browser console shows 401 on every /api/v1 call (commercial-firms, inputs, contractors, labor-types,
  campaigns, import-records, plot-crops, soil-analyses, ...); the session ticket lasts 8 h without sliding renewal; the
  notebook's order loader has no end state when its batch fails. Railway shows "Could not load branches" for both
  services: the Railway GitHub app cannot read the repository (owner-side GitHub setting). Item 1's request for
  simulated data is a separate decision for the owner.
- L3 (T2 evidence): worker browser runs with mocked API (expired session returns to login once and reopens
  /cuaderno?lote=; order loader settles on 500; 46 form checks without clipping or scroll; 390 px without overflow).
  Local real data: editing "GABARRELLA Y ASOCIADOS" shows the full name, a long email and a website fit, no page
  scroll; one theme toggle paints in 48 ms including two frames, 2 toggles = 2 PUT requests, no page errors.

