# OT form starts from the lot

Owner round of 2026-12-25. The OT (work order) sheet stops cascading client → firm → fields → plots. The user picks a
lot first, and the sheet loads the data that hangs from it. Web only; the API and the payload don't change.

## Specs
- S1: "a partir de que un usuario selecciona un lote, la pantalla carga todos los datos asociados a ese lote." The
  first control of a new OT is one searchable "Lote" ComboField over every active plot. It searches by plot code, plot
  name, field name and client name. Choosing a lot fills in:
  - the client and its firm (when the client has a single firm);
  - the lot's field, shown as the group heading of the chosen lots;
  - the lot's latest campaign with its crop and variety (S4);
  - the ha a trabajar.
- S2: "El usuario si desea modifica manualmente los que tenga posibilidad de modificar." After the autofill, every field
  that the sheet already let the user edit stays editable: firm (when the client has several), date, labor, stage,
  contractor, campaign, crop, variety, engineer, ha a trabajar per lot, inputs and notes.
- S3 (L2 decision "El primer lote fija el cliente"): "Se busca entre todos los lotes. El primero define cliente, firma y
  campo; los siguientes se buscan solo entre los lotes de ese cliente. Si se quitan todos, la búsqueda vuelve a ser
  libre." In edit mode, the client stays fixed by the firm, as today. The search offers only that client's lots, even
  when every lot has been removed.
- S4 (L2 decision "Última campaña del lote"): "Se precarga la campaña más reciente que tenga cultivo registrado para el
  lote, junto con su cultivo, su variedad y su superficie de esa campaña. Todo queda editable."
  - "Most recent" means the highest season year in the campaign name ("2025-26" comes before "2024-25"). Names
    without a season year (for example a test campaign) come last (L3).
  - The crop is the lowest position of that campaign.
  - The ha a trabajar are the plot's area for that campaign (Superficie por campaña) when one is recorded; otherwise
    they are the plot's area.
  - Without a crop record, campaign, crop and variety keep their current values.
  - Changing the campaign by hand with a single lot still fills in its crop, as today.
- S5 (L2 decision "Solo lectura"): "Se muestran como datos del lote, sin poder editarlos, porque cambiarlos contradiría
  el lote elegido. La firma solo se elige si el cliente tiene más de una." The client is a read-only readout. The firm
  combobox is disabled until a lot is chosen.

## Tasks
- T1 [S1, S3, S4] Pure helpers in `web/app/backoffice/work-orders.mjs` (lot options, latest campaign crop, campaign area,
  add/remove lot), with tests in `web/tests/work-orders.test.mjs`. Route: inline. Commits: 3e506cf, fixes in the next commit (L4).
- T2 [S1-S5] `OrderForm` in `web/app/backoffice/orders.jsx`: the Lote combobox first, the chosen lots grouped by field
  with ha and Quitar, the client readout and the prefill. Update the static source tests. Route: inline. Commits: 3e506cf + L4 fixes.
- T3 [S1-S5] Help `docs/help/ordenes-de-trabajo.md`. Route: inline.
- T4 [S1-S5] Browser check on the local stack at 1440x900 and 390 px. Route: inline.
- T5 [S1, S4, S5] (L5) Close the round:
  - add the verifier's regression tests;
  - a crop or variety typed before the lot's crops arrive is kept;
  - a lot row without an area reads "Sin superficie";
  - a kept lot of an inactive field or client is marked "(de baja)";
  - move the prefill guard to a tested pure helper;
  - deliver and check staging with a lot that has crops.
  Route: inline.

## Log
- L1 (owner, 2026-12-25): "En la herramienta OT actualmente el lote se carga con dependencia de sus relaciones. Debemos
  invertir esa dependencia, es decir, a partir de que un usuario selecciona un lote, la pantalla carga todos los datos
  asociados a ese lote. El usuario si desea modifica manualmente los que tenga posibilidad de modificar."
- L2 (owner answers, 2026-12-25):
  - Varios lotes: "El primer lote fija el cliente".
  - Campaña: "Última campaña del lote".
  - Cliente: "Solo lectura".
- L3 (browser check, 2026-12-25): the local data has the campaign "Testing Campaña 23/11". Sorting by name alone ranked
  it above "2026-27", so S4 now ranks by the season year in the name. The local DB has no plot crops (0 rows), so the
  browser check served invented `plot-crops` and `plot-campaign-areas` responses over real ids and wrote no data.
- L4 (independent verify of 3e506cf, 2026-12-25):
  - B1: lots of inactive clients or fields were offered; now hidden unless the edited order already has them
    (round-polish S8).
  - B2: the cursor opened on Fecha because Lote was disabled while lots loaded; Lote now stays enabled.
  - A1: a campaign changed before the crop response arrives is no longer overwritten.
  - A2: the S4 prefill applies only to new orders, so an edited order keeps its stored campaign and crop.
  - A3: a lot without an area shows no "ha" in its option.
- L5 (owner, 2026-12-25): "Hace todo lo que debas y avanza para cerrar la ronda". The second verify of 5c9626b found no
  blockers and left advisories Ad1-Ad3, which T5 covers.
- L6 (staging data, read-only, 2026-12-25):
  - Staging has 0 `plot_crops` rows, 1 `plot_campaign_areas` row and a campaign "Testing Campaña 2026/2027".
  - Until plot crops are loaded, choosing a lot fills the client, firm, field and ha, but campaign, crop and variety
    stay empty (S4 has nothing to read).
  - The workbook importer does not import plot crops. Importing them from the season columns (Q13) is a separate
    owner decision.
  - Staging UI login needs the owner's credentials, which the agent does not have. S4 was checked with unit tests and
    in the local browser with invented crop responses.
