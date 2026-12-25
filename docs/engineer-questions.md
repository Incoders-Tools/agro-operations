# Questions for the agronomy engineers

Open questions to resolve with the engineers before or during the next meetings. Each one names the evidence that
raised it and the current behaviour, so the answer can be applied directly. Mark an item `[x]` and add the answer
underneath when it is resolved. Answers already given by the engineers' domain reference document are marked with it. Public repository: no client, contractor or person names here.

Questions with an on-screen key (Q23-Q26) also show as a yellow note, "Pregunta para los ingenieros", on the screen they
concern. Engineers can answer on screen: each answer is stored in the app (append-only, with its author and date; table
`engineer_note_answer`, read with `GET /engineer-notes?question=<key>`). Copy the answers here when an item is resolved.

## Work orders (OT)

- [x] Q1. Can a client issue OTs under more than one commercial firm? Evidence: 29 of 31 firms in the workbook carry
  the client's own name; 2 do not match any client. Current behaviour: each client gets a firm with its name, and
  more firms can be added.
  Answer (domain reference, point 1): yes, a client may be made up of several commercial firms. Still open: the 2
  workbook firms that match no client — which client do they belong to?
- [ ] Q2. In about 3% of historical OTs the products or doses differ between plots of the same OT. Is that one OT,
  or should it be split into one OT per product mix? Current behaviour: inputs and doses apply to every plot of the OT.
- [ ] Q3. 32 historical OTs show two labors, 116 two dates and 19 two crop stages. Data-entry mistakes, or a real
  case to support? Current behaviour: one labor, one date and one stage per OT.
- [ ] Q4. Can an OT ever need more than one contractor? Evidence: every historical OT has exactly one.
- [ ] Q5. 212 historical spraying OTs have no products. Valid (e.g. the products are on the observation), or
  incomplete? Current behaviour: inputs are optional for every labor.
- [ ] Q6. Confirm that numbering is per commercial firm and that it should continue from the workbook's last number.
- [ ] Q7. The issued OT PDF shows the signature of the responsible engineer. Which engineers sign, and may we store
  each one's scanned signature to print it?
- [ ] Q8. Some OTs include a map image with the area to treat marked in red. Where does it come from (Google Earth,
  a GIS, a screenshot), and should each OT allow attaching an image?
- [ ] Q9. The footer lists contact phones for questions. Fixed for the company, or the engineers on each OT?
- [ ] Q10. The OT shows a warning derived from the crop's genetic event (e.g. tolerant to a herbicide). Should we keep
  a genetic event table and warn automatically when an input conflicts with it?
- [ ] Q11. How does an OT relate to a digital agronomic prescription (receta agronómica digital)? Does every OT need
  one, and who issues it?

## Clients, fields and plots

- [ ] Q12. The plot master stores one area, and the OT stores the plot area and the worked area. When they differ,
  which area is authoritative, and does it change per campaign?
  Partly answered (domain reference, point 2): a plot's area can change between campaigns. Still open: which area an
  OT should propose when the campaign area and the master area differ.
  Owner decision 2026-12-25 (odd/tasks/ot-lot-first.md, S4): the OT proposes the plot's area for the chosen lot's
  latest campaign when one is recorded, else the master area; the user can change it. Pending the engineers' confirmation.
- [x] Q13. Season columns hold crop sequences such as "TRIGO/SOJA". Confirm it means first and second crop of the
  same campaign, and how pastures lasting several campaigns should be recorded.
  Answer (domain reference, point 3): one or two crops per campaign, each for income (renta) or service (servicio);
  pastures can last more than one campaign and are recorded in each campaign they occupy.
- [ ] Q14. Client notes list product stock held by each client. Should the system track client stock and discount it
  when an OT is issued?
- [ ] Q15. Field tenure (own, fixed rent, percentage rent): who owns this data and does it affect any document?
  Partly answered (domain reference, point 2): the three tenure types are confirmed. Still open: does tenure affect
  any document or report?
- [ ] Q25. Are a client's producers occasional, or should they be registered in the system with their own catalog
  (create, edit, link to clients)? Evidence: the client form stores producers as free names. Current behaviour: the
  Productores field is a list of names (chips), stored one per line in the client's `producers` text; no producer
  catalog exists. On-screen key: `client-producers` (client form, under Productores).

## Brand

- [ ] Q16. Does the engineering company have a brand manual, logo files and a colour palette? They will style the
  site and every document it produces (OT PDF first).

## Analyses and providers

- [ ] Q17. Which soil parameters, units and sampling depths do you use (e.g. pH, organic matter %, P ppm, N-NO3 ppm,
  S-SO4 ppm, Zn, CEC; 0-20 / 20-40 / 40-60 cm)? Current behaviour: free parameter name with a suggested list, value,
  unit, optional depth and station.
- [ ] Q18. Seeding rate: confirm the formula seeds/ha = target plants/ha / (germination % x expected field emergence
  %), kg/ha = seeds/ha x thousand-seed weight (g) / 1,000,000, which germination value to use (with or without seed
  treatment) and the usual emergence efficiency per crop. Current behaviour: the calculator uses germination with
  treatment when present, otherwise without, and asks for the efficiency (default 90%).
- [ ] Q19. Supplier quotes: are prices compared with or without VAT, and in ARS or USD? Do you need the exchange
  rate of the day to compare mixed currencies? Current behaviour: each quote has one currency; totals are compared
  only within the same currency.
- [ ] Q20. "Precios de referencia de productos que tenemos": are these your own reference prices per input, each
  supplier's list prices, or both? Current behaviour: each input keeps its reference cost and each supplier can
  have dated prices per input.

## Historical orders

- [ ] Q21. 899 historical orders (about 1,600 rows) name a field or plot that is not in the plot sheet of the workbook
  (BASEDATOS) for that client: older plots, renamed ones or plots of other producers. Should the system create those
  fields and plots (marked unverified) so their orders appear in the history, or are they no longer relevant?
- [ ] Q22. 59 historical orders use different doses of the same product on different plots. The import keeps the first
  dose. Confirm that is acceptable for historical records (see Q2).

## Contractors and recipes

- [ ] Q23. Does a contractor offer one labor or several? It sets the relation between contractors and labors (one or
  many). Evidence: the contractor catalog has no labor; each OT names one contractor and one labor. Current behaviour:
  any contractor can be chosen for any labor. On-screen key: `contractor-labors` (Contratistas form).
- [ ] Q24. Is a recipe fixed, or does it change over time? Do the engineers need the recipe tool at all, or can it be
  dropped? Evidence: the team does not remember whether a recipe (plot, campaign, labor, stage, products and
  doses) is fixed, and no OT uses a recipe yet. Current behaviour: recipes and their lines are edited in place, with
  no history. On-screen key: `recipes-fixed` (Recetas and Líneas de receta share the note and its answers).

## Field notebook

- [ ] Q26. Does the field notebook need a filter by date and by campaign? Is it right that the history is sorted by date,
  newest first? Evidence: the owner asked whether the notebook report needs those filters and whether its order is the
  right one. Current behaviour: the history (and its Lista view) lists every entry of the plot newest first, filtered
  only by type (Todo, Órdenes, Cultivos, Análisis, Rotaciones importadas); crops and imported rotations sort at the end
  of their campaign. On-screen key: `notebook-filters` (Cuaderno de campo, "Pregunta para los ingenieros" at the top of
  the plot sheet).
