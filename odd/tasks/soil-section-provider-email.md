# Soil analysis section, plain business document, provider form layout and email validation

Owner round of 2026-12-16.

## Specs
- S1: "Veo que tenemos análisis de semilla, pero no veo la parte de análisis de suelo que define el documento." Per L2:
  a menu section "Análisis de suelo" next to "Análisis de semillas": list of every soil analysis (newest first) with
  client, field, plot, campaign, sampling date, laboratory, method and number of results; filters by client, field,
  plot (comboboxes) and campaign; search; create and edit with the existing soil form, choosing the plot with a
  combobox (code · plot, field · client); the plot-level panel in Clientes and the notebook history keep working.
- S2: "En el documento de operación no hagamos referencia a 'agrupadas como en la referencia de los ingenieros'
  tomemos el texto como verdad de lo que tenemos hasta el momento y a futuro se modificará." The business document
  reads as the company's own reference: no mentions of being an edited copy, of the engineers' reference, of group
  titles added by us, or of unverified wording; its facts and lists stay the same. docs/business/README.md keeps the
  maintenance notes for maintainers only.
- S3: "Proveedores el tipo queda texto fuera de lectura, habría que reordenar el formulario para no perder eso." Selects
  whose options are long (provider kind, labor category, input category, staff role, contact role, tenure) get a width
  where every option label reads whole; the provider form order is Nombre, Tipo, CUIT, Teléfono, Email, Sitio web,
  Notas without holes.
- S4: "Email que tenga regex para validar formato (esto debe suceder en todos los forms que contemos con ese campo)."
  One email rule shared by the API (clients, contractors, providers, provider contacts, staff, accounts) and every web
  form: local part, "@", a domain with at least one dot and a top-level part of two or more letters, no spaces (e.g.
  "admin@empresa.com.ar" valid; "a@b", "a@b.", "a b@c.com", "a@@b.com" invalid). The field shows "Escribe un email
  válido, por ejemplo nombre@empresa.com.ar." and the API answers 400 "Invalid email" (mapped to the same text).
  Stored values are not rewritten; database checks stay as they are.

## Tasks
- T1 (S1-S4) worker. | done
- T2: browser check, push, deploy api and web by commit, staging check. | done

## Log
- L1 (owner, 2026-12-16, verbatim): "1. Veo que tenemos analisis de semilla, pero no veo la parte de analisis de suelo
  que define el documento. 2. En el documento de operacion no hagamos referencia a "agrupadas como en la referencia de
  los ingenieros" tomemos el texto como verdad de lo que tenemos hasta el momento y a futuro se modificara. 3.
  Proveedores el tipo queda texto fuera de lectura, habria que reordenar el formulario para no perder eso. Email que
  tenga regex para validar formato (esto debe suceder en todos los forms que contemos con ese campo). [captura] 4"
- L2 (evidence): soil analyses exist only as a panel inside a plot (Clientes > campo > lote) and in the notebook history;
  there was no menu entry, unlike seed analyses. Email rules today: API CatalogText "single @ with text on both sides",
  web validation `^[^@\s]+@[^@\s]+$` (accepts "a@b").
- L3 (T2 evidence, local browser, nothing saved): Análisis de suelo section with 4 filters and the plot picker, no page
  scroll; the browser check found the result line overlapping (labels touching, depth over "Quitar") and a clipped plot
  placeholder: fixed with fluid columns, hidden "(opcional)" inside result lines and the placeholder "Buscar lote" (0
  overlaps). Provider kind select shows its longest option whole; provider form order name, kind, taxId, phone, email,
  website, notes; "a@b" shows "Escribe un email válido, por ejemplo nombre@empresa.com.ar." and is not saved; the
  business document has no references to the engineers' reference and no "Fuente:" line.

