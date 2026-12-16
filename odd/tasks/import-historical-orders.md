# Import the historical work orders of the workbook (Registros)

Owner decision of 2026-12-16 so the field notebook shows each plot's real history. Public repository: no client
values here; the workbook is read at run time and the data goes only to the private local database and staging.

## Specs
- S1: Import the workbook's `Registros` sheet (11,206 rows, ~6,381 orders) as historical work orders: one order per
  (commercial firm, order number); one plot per row (field + plot of the firm's client) with its area ("HAS") and worked
  area ("HAS TAREA"); input lines from the six PRODUCTO/DOSIS/UNIDAD slots; date, labor, stage, contractor, crop and
  variety, campaign. Each imported order keeps its original number, gets the new status `importada` (not editable, not
  cancelable, not counted as pending) and an unverified provenance record (`import_records` entity type `work_order`,
  source "Registros!<first row>-<last row>", raw cells). Re-running imports nothing twice.
- S2: Matching (normalised: trim, upper, accents removed, "_" as space, collapsed spaces):
  firm -> `commercial_firms` name (unmatched firm: skip its orders, count);
  plot -> field by `CAMPO` within the firm's client and plot by `LOTE` within that field (unmatched rows count; an order
  with no matched plot is skipped and counted);
  labor/stage from `TAREA` + `MOMENTO`: "PULV TERRESTRE BARBECHO|POSTEMERGENCIA|PRE-EMERGENCIA" -> labor "Pulverización
  terrestre" + stage Barbecho|Postemergencia|Preemergencia; other TAREA values map to the seeded labor of the same
  normalised name (Fertilización al voleo, Fertilización incorporada, Fertilización líquida, Pulverización aérea,
  Siembra fina, Siembra gruesa, Disco, Rolo, Rastra y rolo, Resiembra); stage from MOMENTO when it is a stage
  (Presiembra, Preemergencia, Postemergencia, Postsiembra, Prefloración, Postfloración; "PRE-EMERGENCIA" ->
  Preemergencia), else from the TAREA suffix, else none; empty TAREA skips the order (count);
  contractor by normalised name ("PROPIO" -> Propio);
  crop: the catalog crop whose normalised name starts the CULTIVO text (longest match, e.g. "MAIZ NK 855 VIP3" -> Maíz +
  variety "NK 855 VIP3"); no match -> no crop and the whole text as variety;
  campaign from the date (May 1 boundary: 2026-11-10 -> "2026-27"), created when missing (name "YYYY-YY");
  inputs by normalised commercial name; a product not in the catalog is created (commercial name, unit) with unverified
  provenance; dose must be > 0 and numeric (Excel errors such as "#VALUE!" and zero slots are skipped); unit snapshot
  normalised like the catalog import (Lt/Lrt/Lt/ha -> l, Kg/KG -> kg, Cm3/cc/Cc -> cm3, Gr/gr -> g, Pack -> pack, ...);
  dates: datetime cells or Excel serial numbers.
  Lines of an order are the distinct products of its rows; when the same product has different doses on different
  plots the first dose is used and the order is counted as "doses differ" (engineer question Q2).
- S3: The OT list pages (default 100 per page, "Cargar más") and filters by status including `importada`; the notebook
  finds a plot's orders by plot id (`GET /work-orders?plotId=`), shows imported orders with an "Importada, sin
  verificar" badge and uses the latest completed or imported order for "Última orden"; pending counts ignore imported.
- S4: The numbering of new orders is unchanged: imported numbers are below each firm's next number (checked; an import
  that would collide is skipped and counted).

## Exchange format (tool -> API importer), JSON lines on stdin, one object per order
{"firm":"<text>","number":1709,"date":"2026-11-10","task":"<TAREA>","moment":"<MOMENTO or null>","contractor":"<text>",
 "crop":"<CULTIVO or null>","rows":[{"row":12,"field":"<CAMPO>","plot":"<LOTE>","area":25.0,"worked":14.0,
 "products":[{"name":"<PRODUCTO>","dose":1.0,"unit":"<UNIDAD>"}]}],"raw":{...cells...}}

## Tasks
- T1 worker (API) | done: migration 016 (status importada, import types work_order), list paging + plotId filter, `dotnet
  AgroOperations.Api.dll import-orders [--dry-run]` reading the JSON lines from stdin, tests.
- T2 worker (tool) | done: `--export-orders <file>` in the WorkbookImport tool producing the JSON lines from
  Registros (no database needed), tests with a synthetic workbook.
- T3 worker (web): status importada, paging, notebook by plotId, badges, tests. | done
- T4 | done: independent verification; local backup + dry run + import + checks; staging deploy (api, web) by commit;
  staging volume backup + dry run + import through `railway ssh` + checks; browser check.

## Log
- L1 (owner choice, 2026-12-16): "Importar las OT reales del Excel (Recomendado)" — answer to "¿Con qué datos llenamos
  el historial del cuaderno?" after "el sistema queda indefinidamente cargando ordenes de trabajo que no encuentra.
  Podemos simular datos para algun lote? Para que cargue info real?"
- L2 (evidence): Registros has 11,206 rows; TAREA values DISCO, FERTILIZACION AL VOLEO|INCORPORADA|LIQUIDA, PULV
  TERRESTRE BARBECHO|POSTEMERGENCIA|PRE-EMERGENCIA, PULVERIZACION AEREA, RASTRA Y ROLO, RESIEMBRA, ROLO, SIEMBRA
  FINA|GRUESA and 6 empty; MOMENTO mixes stages, labor names, "#REF!" and empty; dates are datetimes (9,076) or Excel
  serials (2,129), range 2020-05-06..2026-11-10; units include Lt, cm3, kg, gr, Cm3, Kg, Gr, Pack, cc, gr/ha, BOLSAS,
  Cajas, Lrt, KG, kg/ha, Unidad, Lt/ha, Veg, semilla/metro; 48 "#VALUE!" and 1 "#REF!" cells.
- L3 (verify): independent verification found no blockers (transaction per order, idempotent, dry run writes nothing,
  numbering untouched, 016 keeps earlier values); advisory findings recorded (a line whose total rounds to zero skips
  the order; a non-23xxx database error stops the run at the same order; gr/ha maps to g).
- L4 (local evidence, backup .local/backups/before-016-orders.dump): dry run and real run identical — 6,380 orders read,
  5,367 imported, skipped: 9 firm not found, 999 no plot matched, 2 labor unknown, 2 contractor unknown, 1 invalid;
  1,867 rows with an unmatched plot (770 field not in BASEDATOS for that client, 812 plot not in its field, loose
  spelling matching would recover only 43); 58 orders with differing doses; 7 campaigns and 150 inputs created;
  18,060 lines; 423 of 468 plots with orders; rerun imports 0; no firm's next number at or below an existing order.
  Browser: OT list "Mostrando 100 de 5369" with Cargar más; notebook on a phone shows imported history with products.
- L5 (staging evidence): api and web deployed by explicit commit f490eca (016 applied by pre-deploy migrate); volume
  backup "before-historical-orders"; dry run then real run inside the api service through `railway ssh` (data never
  exposed publicly): 6,380 read, 5,467 imported (staging had more matching fields/plots than local), 899 no plot
  matched, 9 firm not found, 2 labor unknown, 2 contractor unknown, 1 invalid; 1,581 rows with unmatched plot; 59
  orders with differing doses; 7 campaigns and 139 inputs created; 18,411 lines; 446 of 468 plots with orders; rerun
  imports 0; no firm's next number at or below an existing order; 5,467 unverified work_order provenance rows. The
  exported JSON lines file was deleted after the run.

