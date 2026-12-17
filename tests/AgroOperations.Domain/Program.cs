using System.Diagnostics;
using System.Text.Json;
using AgroOperations.Api.Domain;
using AgroOperations.Api.Identity;
using AgroOperations.Api.Persistence;
using Npgsql;

var baseConnection = Environment.GetEnvironmentVariable("AGRO_TEST_DATABASE");
if (string.IsNullOrWhiteSpace(baseConnection))
{
    Console.Error.WriteLine("AGRO_TEST_DATABASE is required for isolated PostgreSQL integration tests");
    return 2;
}

var schema = "test_" + Guid.NewGuid().ToString("N");
var seedSchema = "test_" + Guid.NewGuid().ToString("N");
var builder = new NpgsqlConnectionStringBuilder(baseConnection) { SearchPath = schema };
var seedBuilder = new NpgsqlConnectionStringBuilder(baseConnection) { SearchPath = seedSchema };
var runSchema = "test_" + Guid.NewGuid().ToString("N");
var baselineSchema = "test_" + Guid.NewGuid().ToString("N");
var importSchema = "test_" + Guid.NewGuid().ToString("N");
var emailSchema = "test_" + Guid.NewGuid().ToString("N");
var roundSchema = "test_" + Guid.NewGuid().ToString("N");
var lifeSchema = "test_" + Guid.NewGuid().ToString("N");
var lifeSeedSchema = "test_" + Guid.NewGuid().ToString("N");
var migrations = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "../../../../../src/AgroOperations.Api/Persistence/Migrations"));
using var admin = new NpgsqlConnection(baseConnection);
admin.Open();
using (var create = new NpgsqlCommand(
    $"CREATE SCHEMA \"{schema}\"; CREATE SCHEMA \"{seedSchema}\"; CREATE SCHEMA \"{runSchema}\"; CREATE SCHEMA \"{baselineSchema}\"; CREATE SCHEMA \"{importSchema}\"; " +
    $"CREATE SCHEMA \"{emailSchema}\"; CREATE SCHEMA \"{roundSchema}\"; CREATE SCHEMA \"{lifeSchema}\"; CREATE SCHEMA \"{lifeSeedSchema}\"", admin))
    create.ExecuteNonQuery();
try
{
    void Migrate(string connectionString, params string[] files)
    {
        using var connection = new NpgsqlConnection(connectionString);
        connection.Open();
        foreach (var file in files)
        {
            using var command = new NpgsqlCommand(File.ReadAllText(Path.Combine(migrations, file)), connection);
            command.ExecuteNonQuery();
        }
    }
    string[] previousMigrations = ["001_operations.sql", "003_crops.sql", "004_agronomy.sql", "005_import_records.sql"];
    string[] currentMigrations = [.. previousMigrations, "006_catalogs.sql", "007_attributes.sql", "008_work_orders.sql", "009_ot_across_fields.sql",
        "010_reference_alignment.sql", "011_providers_and_quotes.sql", "012_analyses.sql", "013_staff.sql", "014_user_preferences.sql", "015_accounts.sql",
        "016_imported_orders.sql", "017_layout_and_notes.sql", "018_deactivate.sql"];
    Migrate(builder.ConnectionString, currentMigrations);
    var service = new OperationsService(new PostgresOperationsRepository(builder.ConnectionString));
    static void Check(bool condition, string label)
    {
        if (!condition) throw new Exception(label);
    }
    static T Rejected<T>(Action action, string label) where T : Exception
    {
        try { action(); } catch (T error) { return error; }
        throw new Exception($"Expected {typeof(T).Name}: {label}");
    }
    static void Reject<T>(Action action, string label) where T : Exception => Rejected<T>(action, label);
    Reject<DomainValidationException>(() => service.CreateClient(new ClientDraft(" \t")), "blank client");
    Check(service.GetClient(Guid.NewGuid()) is null, "unknown client");
    var client = service.CreateClient(new ClientDraft("Client"));
    Reject<DomainValidationException>(() => service.CreateField(client.Id, new FieldDraft(" ")), "blank field");
    Reject<DomainNotFoundException>(() => service.CreateField(Guid.NewGuid(), new FieldDraft("Field")), "missing client");
    var field = service.CreateField(client.Id, new FieldDraft("Field"));
    Reject<DomainValidationException>(() => service.CreatePlot(field.Id, new PlotDraft(" ", 1)), "blank plot");
    Reject<DomainNotFoundException>(() => service.CreatePlot(Guid.NewGuid(), new PlotDraft("Plot", 1)), "missing field");
    foreach (var area in new[] { 0m, -1m, 0.00001m, 100000000m })
        Reject<DomainValidationException>(() => service.CreatePlot(field.Id, new PlotDraft("Plot", area)), "invalid area");
    var plot = service.CreatePlot(field.Id, new PlotDraft("Plot", 1.2500m));
    Check(client is { TaxId: null, Producers: null, Email: null, Phone: null, Address: null } &&
          field is { Tenure: null, Locality: null } && plot.Code is null, "records without attributes keep them absent");
    Check(service.ListClients().Any(item => item == client) &&
          service.ListFields().Any(item => item == field) &&
          service.ListPlots().Any(item => item == plot), "master record listings");
    Check(client.Id != Guid.Empty && field.Id != Guid.Empty && plot.Id != Guid.Empty &&
          field.ClientId == client.Id && plot.FieldId == field.Id && plot.AreaHectares == 1.2500m &&
          client.Revision == 1 && field.Revision == 1 && plot.Revision == 1, "initial hierarchy");
    Reject<DomainValidationException>(() => service.UpdateClient(client.Id, client.Revision, new ClientDraft(" ")), "blank client update");
    Reject<DomainValidationException>(() => service.UpdateField(field.Id, field.Revision, new FieldDraft(" ")), "blank field update");
    Reject<DomainValidationException>(() => service.UpdatePlot(plot.Id, plot.Revision, new PlotDraft(" ", 2)), "blank plot update");
    foreach (var area in new[] { 0m, -1m, 0.00001m, 100000000m })
        Reject<DomainValidationException>(() => service.UpdatePlot(plot.Id, plot.Revision, new PlotDraft("Changed", area)), "invalid plot update");
    Check(service.GetClient(client.Id) == client && service.GetField(field.Id) == field && service.GetPlot(plot.Id) == plot, "rejected values unchanged");
    var updatedClient = service.UpdateClient(client.Id, client.Revision, new ClientDraft("New client"));
    var updatedField = service.UpdateField(field.Id, field.Revision, new FieldDraft("New field"));
    var updatedPlot = service.UpdatePlot(plot.Id, plot.Revision, new PlotDraft("New plot", 2m));
    Reject<DomainConflictException>(() => service.UpdateClient(client.Id, client.Revision, new ClientDraft("Stale")), "client conflict");
    Reject<DomainConflictException>(() => service.UpdateField(field.Id, field.Revision, new FieldDraft("Stale")), "field conflict");
    Reject<DomainConflictException>(() => service.UpdatePlot(plot.Id, plot.Revision, new PlotDraft("Stale", 3m)), "plot conflict");
    Check(service.GetClient(client.Id) == updatedClient && service.GetField(field.Id) == updatedField &&
          service.GetPlot(plot.Id) == updatedPlot && updatedClient.Revision == 2 &&
          updatedField.Revision == 2 && updatedPlot.Revision == 2, "stale writes unchanged");
    Reject<DomainNotFoundException>(() => service.UpdatePlot(Guid.NewGuid(), 1, new PlotDraft("Missing", 1m)), "missing update");

    var keptCropId = Guid.NewGuid();
    string Snapshot() => SnapshotOf(builder.ConnectionString) + "|" + AttributeTablesOf(builder.ConnectionString);
    // Without attributes, the snapshot ignores the 007 columns and the 007 crop seed, so it compares
    // a schema before and after 007 by what earlier migrations stored.
    string SnapshotOf(string connectionString, bool withAttributes = true)
    {
        var strip = withAttributes ? "" : " - '{tax_id,producers,email,phone,address,tenure,locality,code}'::text[]";
        var cropFilter = withAttributes ? "" : $" WHERE c.id = '{keptCropId}'";
        using var connection = new NpgsqlConnection(connectionString);
        connection.Open();
        using var command = new NpgsqlCommand($$"""
            SELECT concat_ws('|',
              (SELECT coalesce(string_agg((to_jsonb(c){{strip}})::text, ',' ORDER BY c.id), '') FROM clients c),
              (SELECT coalesce(string_agg((to_jsonb(f){{strip}})::text, ',' ORDER BY f.id), '') FROM fields f),
              (SELECT coalesce(string_agg((to_jsonb(p){{strip}})::text, ',' ORDER BY p.id), '') FROM plots p),
              (SELECT coalesce(string_agg(to_jsonb(c)::text, ',' ORDER BY c.id), '') FROM crops c{{cropFilter}}),
              (SELECT coalesce(string_agg(to_jsonb(c)::text, ',' ORDER BY c.id), '') FROM campaigns c),
              (SELECT coalesce(string_agg(to_jsonb(a)::text, ',' ORDER BY a.id), '') FROM plot_campaign_areas a),
              (SELECT coalesce(string_agg(to_jsonb(l)::text, ',' ORDER BY l.id), '') FROM labor_types l),
              (SELECT coalesce(string_agg(to_jsonb(r)::text, ',' ORDER BY r.id), '') FROM recipes r),
              (SELECT coalesce(string_agg(to_jsonb(rl)::text, ',' ORDER BY rl.id), '') FROM recipe_lines rl),
              (SELECT coalesce(string_agg(to_jsonb(s)::text, ',' ORDER BY s.id), '') FROM stages s),
              (SELECT coalesce(string_agg(to_jsonb(c)::text, ',' ORDER BY c.id), '') FROM contractors c),
              (SELECT coalesce(string_agg(to_jsonb(i)::text, ',' ORDER BY i.id), '') FROM inputs i),
              (SELECT coalesce(string_agg(to_jsonb(ir)::text, ',' ORDER BY ir.id), '') FROM import_records ir))
            """, connection);
        return (string)command.ExecuteScalar()!;
    }
    // Without the next number, the snapshot compares commercial firms before and after 008 by what 007 stored.
    string AttributeTablesOf(string connectionString, bool withNextNumber = true)
    {
        var strip = withNextNumber ? "" : " - 'next_work_order_number'";
        using var connection = new NpgsqlConnection(connectionString);
        connection.Open();
        using var command = new NpgsqlCommand($"""
            SELECT concat_ws('|',
              (SELECT coalesce(string_agg((to_jsonb(f){strip})::text, ',' ORDER BY f.id), '') FROM commercial_firms f),
              (SELECT coalesce(string_agg(to_jsonb(pc)::text, ',' ORDER BY pc.id), '') FROM plot_crops pc))
            """, connection);
        return (string)command.ExecuteScalar()!;
    }
    var before = Snapshot();
    Reject<DomainNotFoundException>(() => service.CreatePlot(Guid.NewGuid(), new PlotDraft("Orphan", 1m)), "orphan plot");
    Check(Snapshot() == before, "orphan creation changed stored rows");
    Reject<DomainValidationException>(() => service.UpdatePlot(plot.Id, updatedPlot.Revision, new PlotDraft("Plot", 0.00001m)), "invalid precision");
    Check(Snapshot() == before, "invalid precision changed stored rows");

    using var gate = new Barrier(3);
    Task<Plot?> Compete(string name) => Task.Run(() =>
    {
        gate.SignalAndWait();
        try { return service.UpdatePlot(plot.Id, updatedPlot.Revision, new PlotDraft(name, 3m)); }
        catch (DomainConflictException error)
        {
            Check(error.Message == "Stale revision", "wrong conflict message");
            return null;
        }
    });
    var first = Compete("First");
    var second = Compete("Second");
    gate.SignalAndWait();
    await Task.WhenAll(first, second);
    Check((first.Result is null) != (second.Result is null), "expected exactly one winner");
    var winner = first.Result ?? second.Result!;
    Check(winner.Revision == updatedPlot.Revision + 1 && service.GetPlot(plot.Id) == winner,
          "stale contender overwrote winner");
    var crops = new CropCatalog(new PostgresCropRepository(builder.ConnectionString));
    string[] referenceCrops = ["Trigo", "Cebada", "Avena", "Garbanzo", "Lenteja", "Colza", "Camelina", "Carinata", "Arveja verde",
        "Arveja amarilla", "Centeno", "Triticale", "Vicia", "Nabo", "Pastura de gramíneas", "Pastura de leguminosas", "Pastura consociada",
        "Raigrás", "Soja", "Maíz", "Maíz pisingallo", "Sorgo granífero", "Sorgo forrajero", "Sorgo silero", "Maíz silo", "Girasol",
        "Poroto mung", "Moha"];
    // 010 renames four seeded crops to the reference spelling; a rename is a revision.
    var renamedCrops = new Dictionary<string, string> { ["Pastura de gramíneas"] = "Pasturas puras de gramíneas",
        ["Pastura de leguminosas"] = "Pasturas puras de leguminosas", ["Raigrás"] = "Raygrass", ["Poroto mung"] = "Poroto mungo" };
    var seededCrops = crops.List();
    Check(seededCrops.Count == referenceCrops.Length && referenceCrops.All(name => seededCrops.Any(item => renamedCrops.TryGetValue(name, out var renamed)
          ? item.Name == renamed && item.Revision == 2 : item.Name == name && item.Revision == 1)), "seeded reference crops with the 010 renames");
    Reject<DomainValidationException>(() => crops.Create(" "), "blank crop");
    var crop = crops.Create("Cultivo de prueba");
    Check(crop.Revision == 1 && crops.List().Any(item => item == crop), "crop creation/listing");
    var cropBefore = Snapshot();
    Reject<DomainDuplicateException>(() => crops.Create("  TRIGO  "), "duplicate seeded crop");
    Reject<DomainDuplicateException>(() => crops.Create("  CULTIVO DE PRUEBA  "), "duplicate crop");
    Reject<DomainValidationException>(() => crops.Create(" "), "blank crop");
    Check(Snapshot() == cropBefore, "rejected crop creates changed stored rows");
    var changedCrop = crops.Update(crop.Id, crop.Revision, "Cultivo de prueba candeal");
    cropBefore = Snapshot();
    Reject<DomainConflictException>(() => crops.Update(crop.Id, crop.Revision, "Stale crop"), "crop conflict");
    Reject<DomainNotFoundException>(() => crops.Update(Guid.NewGuid(), 1, "Wheat"), "missing crop");
    Check(Snapshot() == cropBefore && crops.List().Single(item => item.Id == crop.Id) == changedCrop,
          "crop rejected writes changed stored rows");

    var campaigns = new CampaignCatalog(new PostgresCampaignRepository(builder.ConnectionString));
    Reject<DomainValidationException>(() => campaigns.Create(" "), "blank campaign");
    var campaign = campaigns.Create("2026-27");
    Check(campaign.Revision == 1 && campaigns.List().Any(item => item == campaign), "campaign creation/listing");
    var campaignBefore = Snapshot();
    Reject<DomainDuplicateException>(() => campaigns.Create("  2026-27  "), "duplicate campaign");
    Check(Snapshot() == campaignBefore, "rejected campaign create changed stored rows");

    var laborTypes = new LaborTypeCatalog(new PostgresLaborTypeRepository(builder.ConnectionString));
    // The 006 labors; 010 fills their category (and two descriptions), one revision each.
    (string Name, string Abbreviation, string Category, string? Description)[] expectedLabors = [
        ("Cosecha fina", "COS-FIN", "cosecha", "trigo, cebada, colza, etc."), ("Cosecha gruesa", "COS-GRU", "cosecha", "soja, maíz, girasol, sorgo"),
        ("Disco", "DISCO", "labranza", null), ("Fertilización al voleo", "FERT-V", "aplicacion", null),
        ("Fertilización incorporada", "FERT-INC", "aplicacion", null), ("Fertilización líquida", "FERT-LIQ", "aplicacion", null),
        ("Pulverización aérea", "PULV-AE", "aplicacion", null), ("Pulverización terrestre", "PULV-TE", "aplicacion", null),
        ("Rolo", "ROL", "labranza", null), ("Rastra y rolo", "RAS-ROL", "labranza", null), ("Siembra fina", "SIEM-FIN", "siembra", null),
        ("Siembra gruesa", "SIEM-GRU", "siembra", null), ("Resiembra", "RE-SIEM", "siembra", null), ("Subsolador", "SUBSO", "labranza", null)];
    // The labors 010 adds from the domain reference, without abbreviation.
    (string Name, string Category, string? Description)[] referenceLabors = [
        ("Pulverización aérea con avión", "aplicacion", null), ("Pulverización aérea con dron", "aplicacion", null),
        ("Fertilización al voleo proyectada", "aplicacion", null), ("Fertilización al voleo neumática", "aplicacion", null),
        ("Disco doble acción", "labranza", null), ("Acondicionador de suelos", "labranza", null), ("Cincel con rastra, peine o rolo", "labranza", null),
        ("Rastra de dientes", "labranza", null), ("Rastra de dientes con rolo", "labranza", null), ("Disco + rastra de dientes + rolo", "labranza", null),
        ("Siembra fina con fertilización", "siembra", null), ("Siembra de gruesa a placa con fertilización simple", "siembra", null),
        ("Siembra de gruesa neumática con fertilización simple", "siembra", null), ("Siembra de gruesa a placa con fertilización doble", "siembra", null),
        ("Siembra de gruesa neumática con fertilización doble", "siembra", null), ("Siembra de gruesa a chorrillo sin fertilización", "siembra", null),
        ("Siembra de gruesa a chorrillo con fertilización", "siembra", null), ("Cosecha", "cosecha", null),
        ("Subsolado / Descompactado profundo", "labranza", "paratill o subsolador de púas"),
        ("Rastra de disco pesada", "labranza", "excéntrica o \"rastra tiro excéntrico\""),
        ("Cultivador de campo", "labranza", "con rolo o rastra de dientes"), ("Vibrocultivador", "labranza", "con peine o rolo desterronador"),
        ("Rastra rotativa", "labranza", "de eje vertical u horizontal / rotovator"), ("Nivelación / Emparejamiento con rabasto", "labranza", null),
        ("Nivelación láser / Nivelación con pala de arrastre", "labranza", "sistematización y drenaje"),
        ("Sistematización de curvas de nivel / Armado de terrazas", "labranza", null),
        ("Borrado de huellas", "labranza", "de cosechadora o pulverizadora"),
        ("Picado / Triturado de rastrojo", "labranza", "desmalezadora de hélice o trituradora de martillos"),
        ("Rolado de cultivos de cobertura / Rolado de rastrojos", "labranza", "rolo faca / rolo picador"),
        ("Siembra directa fina sin fertilización", "siembra", null), ("Siembra directa de gruesa a placa sin fertilización", "siembra", null),
        ("Siembra directa de gruesa neumática sin fertilización", "siembra", null),
        ("Siembra con dosificación variable", "siembra", "semilla y/o fertilizante"), ("Siembra al voleo", "siembra", "pasturas o cultivos de cobertura"),
        ("Interseeding / Siembra aérea de cultivos de servicio", "siembra", "con avión o dron sobre cultivo en pie"), ("Siembra variable", "siembra", null),
        ("Inoculación y curado de semillas a campo", "siembra", "si se factura como labor aparte"),
        ("Pulverización terrestre selectiva", "aplicacion", "sensores ópticos tipo WeedSeeker / Weed-It"),
        ("Escardillado / Carpida mecánica", "labranza", "cultivador entre surcos"),
        ("Control de plagas con cebos tóxicos", "aplicacion", "aplicación al voleo para hormigas, babosas o tucuras"),
        ("Fertilización al voleo con dosis variable", "aplicacion", "ambientación"), ("Fertilización líquida chorreada", "aplicacion", "en superficie"),
        ("Fertilización variable", "aplicacion", null), ("Fertilización líquida inyectada / incorporada", "aplicacion", "ej. UAN o amoníaco anhidro"),
        ("Aplicación de enmiendas calcáreas / Yeso agrícola", "aplicacion", "encalado"),
        ("Aplicación de enmiendas orgánicas", "aplicacion", "estiércol sólido, cama de pollo o compost con estercolera"),
        ("Aplicación de efluentes líquidos / Purines", "aplicacion", "con tanque estercolero e inyector"),
        ("Fertilización foliar", "aplicacion", "cuando se realiza como pasada específica sin fitosanitarios"),
        ("Cosecha con plataforma draper / cabezal maicero / cabezal girasolero", "cosecha", "si se diferencia tarifa por cabezal"),
        ("Hilerado / Corte e hilerado", "cosecha", "cosecha en dos tiempos, ej. colza, pasturas o poroto"),
        ("Recolección / Trilla de cordón", "cosecha", "con cabezal recolector"),
        ("Acarreo en lote / Movimiento de tolva autodescargable", "cosecha", "logística interna hasta camión o silo"),
        ("Embolsado de grano seco / húmedo", "cosecha", "con embolsadora"), ("Extracción de grano de silobolsa", "cosecha", "con extractora"),
        ("Cosecha de grano húmedo", "cosecha", "para quebrado y embolsado"), ("Corte de pasturas", "forrajes", "segadora de discos o hélice"),
        ("Corte con acondicionador", "forrajes", "segadora acondicionadora de rodillos o dedos"),
        ("Rastrillado / Hilerado de forraje", "forrajes", "rastrillo estelar o de entrega lateral"), ("Confección de rollos", "forrajes", "rotoenfardadora"),
        ("Confección de megafardos / fardos prismáticos", "forrajes", null), ("Encintado / Plastificado de rollos", "forrajes", "henolaje"),
        ("Picado fino de forraje", "forrajes", "silaje de maíz, sorgo o pasturas"), ("Compactación y tapado de silo", "forrajes", "silo puente o torta"),
        ("Desmalezado / Limpieza de potreros", "forrajes", null),
        ("Mantenimiento de caminos internos / Cuneteo", "infraestructura", "motoniveladora o disco"),
        ("Limpieza de canales y desagües", "infraestructura", "retroexcavadora"), ("Desmonte selectivo / Rolado de renovales", "infraestructura", null),
        ("Mantenimiento de alambrados y cortafuegos", "infraestructura", null)];
    var seededLabors = laborTypes.List();
    Check(referenceLabors.Length == 68 && seededLabors.Count == expectedLabors.Length + referenceLabors.Length &&
        expectedLabors.All(expected => seededLabors.Any(item => item is { Revision: 2 } && item.Name == expected.Name && item.Abbreviation == expected.Abbreviation &&
            item.Category == expected.Category && item.Description == expected.Description)) &&
        referenceLabors.All(expected => seededLabors.Any(item => item is { Abbreviation: null, Revision: 1 } && item.Name == expected.Name &&
            item.Category == expected.Category && item.Description == expected.Description)), "seeded labors with categories and descriptions");
    var laborBefore = Snapshot();
    Reject<DomainValidationException>(() => laborTypes.Create(" ", null), "blank labor type");
    Reject<DomainValidationException>(() => laborTypes.Create("Labor larga", "ABCDEFGHIJKLM"), "abbreviation over 12 characters");
    Reject<DomainDuplicateException>(() => laborTypes.Create(" disco ", "D"), "duplicate labor");
    Check(Snapshot() == laborBefore, "rejected labor creates changed stored rows");
    var laborType = laborTypes.Create("Labor de prueba", "  LAB-PRU ");
    Check(laborType.Revision == 1 && laborType.Abbreviation == "LAB-PRU" && laborTypes.List().Any(item => item == laborType), "labor type creation/listing");
    Check(laborTypes.Create("Labor sin abreviatura", "   ").Abbreviation is null, "blank abbreviation stored as absent");
    laborBefore = Snapshot();
    Reject<DomainDuplicateException>(() => laborTypes.Update(laborType.Id, laborType.Revision, "DISCO", null), "rename to duplicate labor");
    Reject<DomainValidationException>(() => laborTypes.Update(laborType.Id, laborType.Revision, "Labor de prueba", "ABCDEFGHIJKLM"), "abbreviation update over 12 characters");
    Check(Snapshot() == laborBefore, "rejected labor updates changed stored rows");
    var changedLabor = laborTypes.Update(laborType.Id, laborType.Revision, "Labor de prueba", "ABCDEFGHIJKL");
    laborBefore = Snapshot();
    Reject<DomainConflictException>(() => laborTypes.Update(laborType.Id, laborType.Revision, "Stale", null), "stale labor");
    Reject<DomainNotFoundException>(() => laborTypes.Update(Guid.NewGuid(), 1, "Missing", null), "missing labor");
    Check(Snapshot() == laborBefore && changedLabor.Abbreviation == "ABCDEFGHIJKL" && changedLabor.Revision == 2, "labor update");
    Check(laborType is { Category: null, Description: null } && changedLabor is { Category: null, Description: null }, "labors without category or description");

    // 010: optional category from the reference grouping and optional description; an update replaces both.
    const string categoryError = "Category must be one of: aplicacion, labranza, siembra, cosecha, forrajes, infraestructura";
    laborBefore = Snapshot();
    foreach (var category in new[] { "otra", "aplicación", "siembras" })
        Check(Rejected<DomainValidationException>(() => laborTypes.Create("Labor con categoría", null, category, null), $"invalid labor category {category}").Message ==
              categoryError, "invalid labor category message");
    Check(Rejected<DomainValidationException>(() => laborTypes.Create("Labor con categoría", null, "siembra", new string('x', 301)), "description over 300")
          .Message == "Description must be at most 300 characters", "description length message");
    Check(Rejected<DomainValidationException>(() => laborTypes.Update(changedLabor.Id, changedLabor.Revision, "Labor de prueba", "ABCDEFGHIJKL", "otra", null),
          "invalid labor category update").Message == categoryError, "invalid labor category update message");
    Reject<DomainValidationException>(() => laborTypes.Update(changedLabor.Id, changedLabor.Revision, "Labor de prueba", "ABCDEFGHIJKL", null, new string('x', 301)),
        "description update over 300");
    Check(Snapshot() == laborBefore, "rejected labor categories and descriptions changed stored rows");
    var categorized = laborTypes.Create(" Labor con categoría ", null, " Siembra ", "  Descripción ficticia  ");
    Check(categorized is { Name: "Labor con categoría", Abbreviation: null, Category: "siembra", Description: "Descripción ficticia", Revision: 1 } &&
          laborTypes.List().Contains(categorized), "labor category and description stored");
    Check(laborTypes.Create("Labor con descripción en blanco", null, "  ", "   ") is { Category: null, Description: null }, "blank category and description stored as absent");
    var longDescription = laborTypes.Update(categorized.Id, categorized.Revision, "Labor con categoría", "LCC", "INFRAESTRUCTURA", new string('x', 300));
    Check(longDescription is { Abbreviation: "LCC", Category: "infraestructura", Revision: 2 } && longDescription.Description == new string('x', 300),
          "labor category and 300-character description updated");
    var replacedLabor = laborTypes.Update(categorized.Id, longDescription.Revision, "Labor con categoría", null, null, null);
    Check(replacedLabor is { Abbreviation: null, Category: null, Description: null, Revision: 3 }, "labor update replaces category and description");
    laborBefore = Snapshot();
    Reject<DomainConflictException>(() => laborTypes.Update(categorized.Id, longDescription.Revision, "Stale", null, "siembra", null), "stale labor with category");
    Check(Snapshot() == laborBefore, "stale labor with category changed stored rows");

    var plotAreas = new PlotCampaignAreaService(new PostgresPlotCampaignAreaRepository(builder.ConnectionString));
    Reject<DomainNotFoundException>(() => plotAreas.Create(Guid.NewGuid(), campaign.Id, 1m), "area with missing plot");
    Reject<DomainNotFoundException>(() => plotAreas.Create(plot.Id, Guid.NewGuid(), 1m), "area with missing campaign");
    foreach (var invalidArea in new[] { 0m, -1m, 0.00001m, 100000000m })
        Reject<DomainValidationException>(() => plotAreas.Create(plot.Id, campaign.Id, invalidArea), "invalid campaign area");
    var plotArea = plotAreas.Create(plot.Id, campaign.Id, 2.75m);
    Check(plotArea.AreaHectares == 2.75m && plotAreas.List().Any(item => item == plotArea), "plot campaign area creation/listing");
    var plotAreaBefore = Snapshot();
    Reject<DomainValidationException>(() => plotAreas.Create(plot.Id, campaign.Id, 3m), "duplicate plot campaign area");
    Check(Snapshot() == plotAreaBefore, "rejected duplicate area changed stored rows");
    var updatedPlotArea = plotAreas.Update(plotArea.Id, plotArea.Revision, 3.1m);
    Reject<DomainConflictException>(() => plotAreas.Update(plotArea.Id, plotArea.Revision, 4m), "stale plot campaign area");
    Reject<DomainNotFoundException>(() => plotAreas.Update(Guid.NewGuid(), 1, 1m), "missing plot campaign area");
    Check(updatedPlotArea.AreaHectares == 3.1m && updatedPlotArea.Revision == 2, "plot campaign area update");

    var recipes = new RecipeService(new PostgresRecipeRepository(builder.ConnectionString));
    Reject<DomainNotFoundException>(() => recipes.Create(Guid.NewGuid(), campaign.Id, laborType.Id, "presiembra", "Barbecho", "Ingeniero ficticio"), "recipe with missing plot");
    Reject<DomainValidationException>(() => recipes.Create(plot.Id, campaign.Id, laborType.Id, "invalida", "Barbecho", "Ingeniero ficticio"), "recipe with invalid stage");
    Reject<DomainValidationException>(() => recipes.Create(plot.Id, campaign.Id, laborType.Id, "presiembra", " ", "Ingeniero ficticio"), "recipe with blank target use");
    var recipe = recipes.Create(plot.Id, campaign.Id, laborType.Id, "presiembra", "Barbecho", "Ingeniero ficticio");
    Check(recipe.Stage == "presiembra" && recipe.Revision == 1 && recipes.List().Any(item => item == recipe), "recipe creation/listing");
    var recipeBefore = Snapshot();
    Reject<DomainValidationException>(() => recipes.CreateLine(recipe.Id, " ", 2m, "l/ha"), "recipe line with blank product");
    foreach (var invalidDose in new[] { 0m, -1m, 0.00001m, 100000000m })
        Reject<DomainValidationException>(() => recipes.CreateLine(recipe.Id, "Glifosato equivalente ácido", invalidDose, "l/ha"), "invalid recipe line dose");
    Check(Snapshot() == recipeBefore, "rejected recipe line creates changed stored rows");
    var recipeLine = recipes.CreateLine(recipe.Id, "Glifosato equivalente ácido", 2m, "l/ha");
    Check(recipeLine.Revision == 1 && recipes.ListLines().Any(item => item == recipeLine), "recipe line creation/listing");
    var updatedRecipe = recipes.Update(recipe.Id, recipe.Revision, "postemergencia", "Control de malezas", "Ingeniero ficticio");
    Reject<DomainConflictException>(() => recipes.Update(recipe.Id, recipe.Revision, "presiembra", "Stale", "Ingeniero ficticio"), "stale recipe");
    Reject<DomainNotFoundException>(() => recipes.Update(Guid.NewGuid(), 1, "presiembra", "Missing", "Ingeniero ficticio"), "missing recipe");
    Check(updatedRecipe.Stage == "postemergencia" && updatedRecipe.Revision == 2, "recipe update");
    var updatedLine = recipes.UpdateLine(recipeLine.Id, recipeLine.Revision, "Glifosato equivalente ácido", 2.5m, "l/ha");
    Reject<DomainConflictException>(() => recipes.UpdateLine(recipeLine.Id, recipeLine.Revision, "Stale", 1m, "l/ha"), "stale recipe line");
    Reject<DomainNotFoundException>(() => recipes.UpdateLine(Guid.NewGuid(), 1, "Missing", 1m, "l/ha"), "missing recipe line");
    Check(updatedLine.DoseValue == 2.5m && updatedLine.Revision == 2, "recipe line update");

    void RejectSql(string sql, string label)
    {
        using var connection = new NpgsqlConnection(builder.ConnectionString);
        connection.Open();
        using var command = new NpgsqlCommand(sql, connection);
        try { command.ExecuteNonQuery(); }
        catch (PostgresException error) when (error.SqlState == PostgresErrorCodes.CheckViolation) { return; }
        throw new Exception($"Expected check violation: {label}");
    }

    var stages = new StageCatalog(new PostgresStageRepository(builder.ConnectionString));
    var seededStages = stages.List();
    Check(seededStages.Select(item => (item.Name, item.SortOrder)).SequenceEqual([("Barbecho", 10), ("Presiembra", 20), ("Preemergencia", 30),
        ("Postsiembra", 40), ("Postemergencia", 50), ("Prefloración", 60), ("Postfloración", 70)]), "seeded stages in order");
    var stagesBefore = Snapshot();
    Reject<DomainValidationException>(() => stages.Create(" ", 80), "blank stage");
    Reject<DomainDuplicateException>(() => stages.Create(" BARBECHO ", 80), "duplicate stage");
    Reject<DomainDuplicateException>(() => stages.Update(seededStages[1].Id, seededStages[1].Revision, "barbecho", 20), "rename to duplicate stage");
    Check(Snapshot() == stagesBefore, "rejected stage writes changed stored rows");
    var stage = stages.Create(" Cosecha ", 5);
    Check(stage.Name == "Cosecha" && stage.Revision == 1 && stages.List()[0] == stage, "stage creation ordered by sort order");
    var movedStage = stages.Update(stage.Id, stage.Revision, "Cosecha", 80);
    stagesBefore = Snapshot();
    Reject<DomainConflictException>(() => stages.Update(stage.Id, stage.Revision, "Stale", 1), "stale stage");
    Reject<DomainNotFoundException>(() => stages.Update(Guid.NewGuid(), 1, "Missing", 1), "missing stage");
    Check(Snapshot() == stagesBefore && movedStage.Revision == 2 && stages.List()[^1] == movedStage, "stage update");

    var contractors = new ContractorCatalog(new PostgresContractorRepository(builder.ConnectionString));
    var ownContractor = contractors.List().Single();
    Check(ownContractor.Name == "Propio" && ownContractor.OwnEquipment && ownContractor.TaxId is null && ownContractor.Revision == 1, "seeded own contractor");
    var contractorDraft = new ContractorDraft(" Contratista de prueba ", " 20-12345678-9 ", " 0000 000000 ", " contacto@example.test ", "  ", false);
    var contractorsBefore = Snapshot();
    foreach (var taxId in new[] { "2012345678", "201234567890", "20-1234567-8x", "20.12345678.9", "--" })
        Reject<DomainValidationException>(() => contractors.Create(contractorDraft with { TaxId = taxId }), $"invalid CUIT {taxId}");
    foreach (var email in new[] { "sin-arroba", "a@b@c", "@example.test", "contacto@" })
        Reject<DomainValidationException>(() => contractors.Create(contractorDraft with { Email = email }), $"invalid email {email}");
    Reject<DomainValidationException>(() => contractors.Create(contractorDraft with { Name = " " }), "blank contractor");
    Reject<DomainDuplicateException>(() => contractors.Create(contractorDraft with { Name = "  PROPIO " }), "duplicate contractor");
    Check(Snapshot() == contractorsBefore, "rejected contractor creates changed stored rows");
    var contractor = contractors.Create(contractorDraft);
    Check(contractor.Name == "Contratista de prueba" && contractor.TaxId == "20123456789" && contractor.Phone == "0000 000000" &&
          contractor.Email == "contacto@example.test" && contractor.Notes is null && !contractor.OwnEquipment && contractor.Revision == 1 &&
          contractors.List().Contains(contractor), "contractor creation/listing");
    contractorsBefore = Snapshot();
    Reject<DomainDuplicateException>(() => contractors.Update(contractor.Id, contractor.Revision, contractorDraft with { Name = "propio" }), "rename to duplicate contractor");
    Reject<DomainValidationException>(() => contractors.Update(contractor.Id, contractor.Revision, contractorDraft with { TaxId = "123" }), "invalid CUIT update");
    Reject<DomainValidationException>(() => contractors.Update(contractor.Id, contractor.Revision, contractorDraft with { Email = "a@b@c" }), "invalid email update");
    Check(Snapshot() == contractorsBefore, "rejected contractor updates changed stored rows");
    var changedContractor = contractors.Update(contractor.Id, contractor.Revision,
        new ContractorDraft("Contratista de prueba", "20 12345678 9", null, null, "Notas", true));
    Check(changedContractor.TaxId == "20123456789" && changedContractor.Phone is null && changedContractor.Email is null &&
          changedContractor.Notes == "Notas" && changedContractor.OwnEquipment && changedContractor.Revision == 2, "contractor update");
    contractorsBefore = Snapshot();
    Reject<DomainConflictException>(() => contractors.Update(contractor.Id, contractor.Revision, contractorDraft), "stale contractor");
    Reject<DomainNotFoundException>(() => contractors.Update(Guid.NewGuid(), 1, contractorDraft), "missing contractor");
    Check(Snapshot() == contractorsBefore, "stale contractor write changed stored rows");

    // 010: optional website, trimmed, one address without spaces, at most 200 characters; an update replaces it.
    Check(contractor.Website is null && changedContractor.Website is null && ownContractor.Website is null, "contractors without website");
    contractorsBefore = Snapshot();
    foreach (var website in new[] { "www.example .test", "https://example.test/a b", "a\tb", new string('w', 201) })
        Check(Rejected<DomainValidationException>(() => contractors.Create(contractorDraft with { Name = "Contratista web", Website = website }), $"invalid website {website}")
              .Message == "Website must be a single address without spaces", "website message");
    Reject<DomainValidationException>(() => contractors.Update(contractor.Id, changedContractor.Revision, contractorDraft with { Website = "a b" }), "invalid website update");
    Check(Snapshot() == contractorsBefore, "rejected websites changed stored rows");
    var webContractor = contractors.Create(contractorDraft with { Name = "Contratista web", Website = "  https://www.example.test/contratista  " });
    Check(webContractor is { Website: "https://www.example.test/contratista", Revision: 1 } && contractors.List().Contains(webContractor), "contractor website stored");
    Check(contractors.Create(contractorDraft with { Name = "Contratista sin web", Website = "   " }).Website is null, "blank website stored as absent");
    var longWebsite = contractors.Update(webContractor.Id, webContractor.Revision, contractorDraft with { Name = "Contratista web", Website = new string('w', 200) });
    Check(longWebsite is { Revision: 2 } && longWebsite.Website == new string('w', 200), "200-character website");
    Check(contractors.Update(webContractor.Id, longWebsite.Revision, contractorDraft with { Name = "Contratista web" }) is { Website: null, Revision: 3 },
          "contractor update replaces the website");

    var inputs = new InputCatalog(new PostgresInputRepository(builder.ConnectionString));
    Check(inputs.List().Count == 0, "inputs are not seeded");
    var inputDraft = new InputDraft(" Producto de prueba ", " Principio activo ficticio ", " 48% ", " SC ", 3, " Herbicida ", " l ", 1.5m, 3m, 10.25m, true);
    var inputsBefore = Snapshot();
    foreach (var invalid in new[] {
        inputDraft with { CommercialName = " " }, inputDraft with { Unit = " " }, inputDraft with { Category = "semilla" },
        inputDraft with { MixOrder = 0 }, inputDraft with { MixOrder = 21 }, inputDraft with { DoseMin = 0m }, inputDraft with { DoseMin = -1m },
        inputDraft with { DoseMax = 0m }, inputDraft with { DoseMin = 4m }, inputDraft with { DoseMin = 0.00001m },
        inputDraft with { ReferenceCost = -1m }, inputDraft with { ReferenceCost = 0.00001m } })
        Reject<DomainValidationException>(() => inputs.Create(invalid), $"invalid input {invalid}");
    Check(Snapshot() == inputsBefore, "rejected input creates changed stored rows");
    var input = inputs.Create(inputDraft);
    Check(input.CommercialName == "Producto de prueba" && input.ActiveIngredient == "Principio activo ficticio" && input.Concentration == "48%" &&
          input.Formulation == "SC" && input.MixOrder == 3 && input.Category == "herbicida" && input.Unit == "l" && input.DoseMin == 1.5m &&
          input.DoseMax == 3m && input.ReferenceCost == 10.25m && input.HollowCone && input.Revision == 1 && inputs.List().Contains(input), "input creation/listing");
    var minimalInput = inputs.Create(new InputDraft("Producto mínimo", null, " ", null, null, null, "kg", 2m, 2m, null, false));
    Check(minimalInput.ActiveIngredient is null && minimalInput.Concentration is null && minimalInput.Category is null && minimalInput.MixOrder is null &&
          minimalInput.DoseMin == 2m && minimalInput.DoseMax == 2m && minimalInput.ReferenceCost is null && !minimalInput.HollowCone, "minimal input");
    inputsBefore = Snapshot();
    Reject<DomainDuplicateException>(() => inputs.Create(inputDraft with { CommercialName = "  PRODUCTO DE PRUEBA " }), "duplicate input");
    Reject<DomainDuplicateException>(() => inputs.Update(minimalInput.Id, minimalInput.Revision, inputDraft), "rename to duplicate input");
    Reject<DomainValidationException>(() => inputs.Update(input.Id, input.Revision, inputDraft with { DoseMin = 5m }), "invalid input update");
    Check(Snapshot() == inputsBefore, "rejected input writes changed stored rows");
    var changedInput = inputs.Update(input.Id, input.Revision, inputDraft with { Category = "fungicida", DoseMax = null });
    Check(changedInput.Category == "fungicida" && changedInput.DoseMax is null && changedInput.Revision == 2, "input update");
    inputsBefore = Snapshot();
    Reject<DomainConflictException>(() => inputs.Update(input.Id, input.Revision, inputDraft), "stale input");
    Reject<DomainNotFoundException>(() => inputs.Update(Guid.NewGuid(), 1, inputDraft), "missing input");
    Check(Snapshot() == inputsBefore, "stale input write changed stored rows");
    // 010: inoculante is an input category of the reference.
    var inoculant = inputs.Create(inputDraft with { CommercialName = "Inoculante de prueba", Category = " Inoculante " });
    Check(inoculant.Category == "inoculante" && inputs.Update(inoculant.Id, inoculant.Revision, inputDraft with { CommercialName = "Inoculante de prueba", Category = "inoculante" })
          is { Category: "inoculante", Revision: 2 }, "inoculante input category");

    // 007: client attributes. CUIT and email follow the contractor rules.
    var clientDraft = new ClientDraft(" Cliente con datos ", " 30-12345678-9 ", " Productor Uno, Productor Dos ", " cliente@example.test ",
        " 0000 000000 ", " Calle ficticia 1 ");
    var attributesBefore = Snapshot();
    foreach (var taxId in new[] { "2012345678", "201234567890", "20-1234567-8x", "20.12345678.9", "--" })
        Reject<DomainValidationException>(() => service.CreateClient(clientDraft with { TaxId = taxId }), $"invalid client CUIT {taxId}");
    foreach (var email in new[] { "sin-arroba", "a@b@c", "@example.test", "cliente@" })
        Reject<DomainValidationException>(() => service.CreateClient(clientDraft with { Email = email }), $"invalid client email {email}");
    Reject<DomainValidationException>(() => service.CreateClient(clientDraft with { Name = " " }), "blank client with attributes");
    Check(Snapshot() == attributesBefore, "rejected client creates changed stored rows");
    var fullClient = service.CreateClient(clientDraft);
    Check(fullClient is { Name: "Cliente con datos", TaxId: "30123456789", Producers: "Productor Uno, Productor Dos", Email: "cliente@example.test",
          Phone: "0000 000000", Address: "Calle ficticia 1", Revision: 1 } && service.GetClient(fullClient.Id) == fullClient &&
          service.ListClients().Contains(fullClient), "client attributes stored");
    attributesBefore = Snapshot();
    Reject<DomainValidationException>(() => service.UpdateClient(fullClient.Id, fullClient.Revision, clientDraft with { TaxId = "123" }), "invalid CUIT client update");
    Reject<DomainValidationException>(() => service.UpdateClient(fullClient.Id, fullClient.Revision, clientDraft with { Email = "a@b@c" }), "invalid email client update");
    Check(Snapshot() == attributesBefore, "rejected client updates changed stored rows");
    var clearedClient = service.UpdateClient(fullClient.Id, fullClient.Revision, new ClientDraft("Cliente con datos", Producers: "  "));
    Check(clearedClient is { TaxId: null, Producers: null, Email: null, Phone: null, Address: null, Revision: 2 }, "client update replaces every attribute");
    attributesBefore = Snapshot();
    Reject<DomainConflictException>(() => service.UpdateClient(fullClient.Id, fullClient.Revision, clientDraft), "stale client with attributes");
    Check(Snapshot() == attributesBefore, "stale client write changed stored rows");
    fullClient = service.UpdateClient(fullClient.Id, clearedClient.Revision, clientDraft);
    Check(fullClient is { TaxId: "30123456789", Revision: 3 }, "client attributes restored");

    // Field tenure and locality; the fields filter returns only one client's fields.
    attributesBefore = Snapshot();
    foreach (var tenure in new[] { "arrendado", "alquiler fijo", "propia" })
        Reject<DomainValidationException>(() => service.CreateField(fullClient.Id, new FieldDraft("Campo", tenure)), $"invalid tenure {tenure}");
    Reject<DomainNotFoundException>(() => service.CreateField(Guid.NewGuid(), new FieldDraft("Campo", "propio")), "field with attributes and missing client");
    Check(Snapshot() == attributesBefore, "rejected field creates changed stored rows");
    var rentedField = service.CreateField(fullClient.Id, new FieldDraft(" Campo alquilado ", " Alquiler_Fijo ", " Localidad ficticia "));
    Check(rentedField is { Name: "Campo alquilado", Tenure: "alquiler_fijo", Locality: "Localidad ficticia", Revision: 1 } &&
          service.GetField(rentedField.Id) == rentedField, "field attributes stored");
    attributesBefore = Snapshot();
    Reject<DomainValidationException>(() => service.UpdateField(rentedField.Id, rentedField.Revision, new FieldDraft("Campo alquilado", "arrendado")), "invalid tenure update");
    Check(Snapshot() == attributesBefore, "rejected field update changed stored rows");
    rentedField = service.UpdateField(rentedField.Id, rentedField.Revision, new FieldDraft("Campo alquilado", "alquiler_porcentaje"));
    Check(rentedField is { Tenure: "alquiler_porcentaje", Locality: null, Revision: 2 }, "field update replaces every attribute");
    attributesBefore = Snapshot();
    Reject<DomainConflictException>(() => service.UpdateField(rentedField.Id, 1, new FieldDraft("Stale", "propio")), "stale field with attributes");
    Check(Snapshot() == attributesBefore, "stale field write changed stored rows");
    var ownField = service.CreateField(fullClient.Id, new FieldDraft("Campo propio", "propio"));
    Check(service.ListFields(fullClient.Id).Select(item => item.Id).Order().SequenceEqual(new[] { rentedField.Id, ownField.Id }.Order()) &&
          service.ListFields(client.Id).Select(item => item.Id).SequenceEqual([field.Id]) && service.ListFields(Guid.NewGuid()).Count == 0 &&
          service.ListFields().Count == 3, "fields filtered by client");

    // Plot code: optional, trimmed and unique without regard to case; many plots may have none.
    var codedPlot = service.CreatePlot(ownField.Id, new PlotDraft(" Lote 1 ", 10m, " CLI - CAMPO - LOTE 1 "));
    Check(codedPlot is { Name: "Lote 1", Code: "CLI - CAMPO - LOTE 1", Revision: 1 } && service.GetPlot(codedPlot.Id) == codedPlot, "plot code stored");
    attributesBefore = Snapshot();
    Check(Rejected<DomainDuplicateException>(() => service.CreatePlot(ownField.Id, new PlotDraft("Lote 2", 5m, " cli - campo - lote 1 ")), "duplicate plot code")
          .Message == "Duplicate code", "duplicate plot code message");
    Reject<DomainValidationException>(() => service.CreatePlot(ownField.Id, new PlotDraft("Lote 2", 5m, new string('X', 41))), "plot code over 40 characters");
    Check(Snapshot() == attributesBefore, "rejected plot creates changed stored rows");
    var blankCodePlot = service.CreatePlot(ownField.Id, new PlotDraft("Lote 2", 5m, "  "));
    var noCodePlot = service.CreatePlot(ownField.Id, new PlotDraft("Lote 3", 5m));
    Check(blankCodePlot.Code is null && noCodePlot.Code is null, "plots without code");
    attributesBefore = Snapshot();
    Reject<DomainDuplicateException>(() => service.UpdatePlot(blankCodePlot.Id, blankCodePlot.Revision, new PlotDraft("Lote 2", 5m, "Cli - Campo - Lote 1")), "update to duplicate plot code");
    Check(Snapshot() == attributesBefore, "rejected plot code update changed stored rows");
    var uncodedPlot = service.UpdatePlot(codedPlot.Id, codedPlot.Revision, new PlotDraft("Lote 1", 10m));
    var recodedPlot = service.UpdatePlot(blankCodePlot.Id, blankCodePlot.Revision, new PlotDraft("Lote 2", 5m, "cli - campo - lote 1"));
    Check(uncodedPlot is { Code: null, Revision: 2 } && recodedPlot is { Code: "cli - campo - lote 1", Revision: 2 }, "plot code replaced and reused");
    Check(service.ListPlots(ownField.Id).Select(item => item.Id).Order().SequenceEqual(new[] { codedPlot.Id, blankCodePlot.Id, noCodePlot.Id }.Order()) &&
          service.ListPlots(field.Id).Select(item => item.Id).SequenceEqual([plot.Id]) && service.ListPlots(Guid.NewGuid()).Count == 0 &&
          service.ListPlots().Count == 4, "plots filtered by field");

    // Commercial firms belong to one client; names are unique across every client.
    var firms = new CommercialFirmCatalog(new PostgresCommercialFirmRepository(builder.ConnectionString));
    attributesBefore = Snapshot();
    Reject<DomainValidationException>(() => firms.Create(fullClient.Id, " ", null), "blank firm");
    Reject<DomainValidationException>(() => firms.Create(fullClient.Id, "Firma", "123"), "invalid firm CUIT");
    Reject<DomainNotFoundException>(() => firms.Create(Guid.NewGuid(), "Firma", null), "firm with missing client");
    Check(Snapshot() == attributesBefore, "rejected firm creates changed stored rows");
    var firm = firms.Create(fullClient.Id, " Firma comercial ", " 30-11111111-1 ");
    Check(firm is { Name: "Firma comercial", TaxId: "30111111111", Revision: 1 } && firm.ClientId == fullClient.Id && firms.List().Contains(firm), "firm creation/listing");
    var secondFirm = firms.Create(fullClient.Id, "Otra firma", null);
    var otherClientFirm = firms.Create(client.Id, "Firma de otro cliente", null);
    attributesBefore = Snapshot();
    Reject<DomainDuplicateException>(() => firms.Create(client.Id, " FIRMA COMERCIAL ", null), "duplicate firm across clients");
    Reject<DomainDuplicateException>(() => firms.Update(secondFirm.Id, secondFirm.Revision, "firma comercial", null), "rename to duplicate firm");
    Reject<DomainValidationException>(() => firms.Update(firm.Id, firm.Revision, "Firma comercial", "1"), "invalid firm CUIT update");
    Check(Snapshot() == attributesBefore, "rejected firm writes changed stored rows");
    var changedFirm = firms.Update(firm.Id, firm.Revision, "Firma comercial", null);
    Check(changedFirm is { TaxId: null, Revision: 2 } && changedFirm.ClientId == fullClient.Id, "firm update");
    attributesBefore = Snapshot();
    Reject<DomainConflictException>(() => firms.Update(firm.Id, firm.Revision, "Stale", null), "stale firm");
    Reject<DomainNotFoundException>(() => firms.Update(Guid.NewGuid(), 1, "Missing", null), "missing firm");
    Check(Snapshot() == attributesBefore, "stale firm write changed stored rows");
    // 009: creating a client also creates its firm with the client's name; renaming the client keeps the firm's name.
    var clientFirm = firms.List(client.Id).Single(item => item.Id != otherClientFirm.Id);
    var fullClientFirm = firms.List(fullClient.Id).Single(item => item.Id != firm.Id && item.Id != secondFirm.Id);
    Check(clientFirm is { Name: "Client", TaxId: null, NextWorkOrderNumber: 1, Revision: 1 } && clientFirm.ClientId == client.Id &&
          fullClientFirm is { Name: "Cliente con datos", TaxId: null, Revision: 1 } && service.GetClient(client.Id)!.Name == "New client",
          "client create also creates its firm, a client rename keeps it");
    Check(firms.List(fullClient.Id).Select(item => item.Id).Order().SequenceEqual(new[] { firm.Id, secondFirm.Id, fullClientFirm.Id }.Order()) &&
          firms.List(client.Id).Select(item => item.Id).Order().SequenceEqual(new[] { otherClientFirm.Id, clientFirm.Id }.Order()) && firms.List().Count == 5,
          "firms filtered by client");
    attributesBefore = AttributeTablesOf(builder.ConnectionString);
    var takenNameClient = service.CreateClient(new ClientDraft("  FIRMA COMERCIAL "));
    Check(takenNameClient.Name == "FIRMA COMERCIAL" && service.GetClient(takenNameClient.Id) == takenNameClient && firms.List(takenNameClient.Id).Count == 0 &&
          AttributeTablesOf(builder.ConnectionString) == attributesBefore, "a client whose name is a taken firm name is created without a firm");

    // Plot crops: up to two per plot and campaign, each renta or servicio, with an optional hybrid or variety.
    var plotCrops = new PlotCropService(new PostgresPlotCropRepository(builder.ConnectionString));
    var wheat = crops.List().Single(item => item.Name == "Trigo");
    var soy = crops.List().Single(item => item.Name == "Soja");
    attributesBefore = Snapshot();
    foreach (short position in new short[] { 0, 3, -1 })
        Reject<DomainValidationException>(() => plotCrops.Create(plot.Id, campaign.Id, soy.Id, position, "renta", null), $"invalid position {position}");
    foreach (var role in new[] { "cobertura", " ", "rentas" })
        Reject<DomainValidationException>(() => plotCrops.Create(plot.Id, campaign.Id, soy.Id, 1, role, null), $"invalid role {role}");
    Reject<DomainNotFoundException>(() => plotCrops.Create(Guid.NewGuid(), campaign.Id, soy.Id, 1, "renta", null), "plot crop with missing plot");
    Reject<DomainNotFoundException>(() => plotCrops.Create(plot.Id, Guid.NewGuid(), soy.Id, 1, "renta", null), "plot crop with missing campaign");
    Reject<DomainNotFoundException>(() => plotCrops.Create(plot.Id, campaign.Id, Guid.NewGuid(), 1, "renta", null), "plot crop with missing crop");
    Check(Snapshot() == attributesBefore, "rejected plot crop creates changed stored rows");
    var firstCrop = plotCrops.Create(plot.Id, campaign.Id, wheat.Id, 1, " Servicio ", "  ");
    var secondCrop = plotCrops.Create(plot.Id, campaign.Id, soy.Id, 2, "renta", " Híbrido ficticio 1 ");
    Check(firstCrop is { Position: 1, Role: "servicio", Variety: null, Revision: 1 } && firstCrop.CropId == wheat.Id &&
          secondCrop is { Position: 2, Role: "renta", Variety: "Híbrido ficticio 1" } && plotCrops.List().Contains(secondCrop), "plot crop creation/listing");
    attributesBefore = Snapshot();
    Check(Rejected<DomainDuplicateException>(() => plotCrops.Create(plot.Id, campaign.Id, soy.Id, 1, "renta", null), "duplicate plot crop position")
          .Message == "Duplicate position", "duplicate position message");
    Check(Snapshot() == attributesBefore, "rejected duplicate position changed stored rows");
    var otherPlotCrop = plotCrops.Create(codedPlot.Id, campaign.Id, soy.Id, 1, "renta", null);
    var changedCropRow = plotCrops.Update(firstCrop.Id, firstCrop.Revision, soy.Id, "renta", "Variedad ficticia");
    Check(changedCropRow is { Position: 1, Role: "renta", Variety: "Variedad ficticia", Revision: 2 } && changedCropRow.CropId == soy.Id &&
          changedCropRow.PlotId == plot.Id && changedCropRow.CampaignId == campaign.Id, "plot crop update");
    attributesBefore = Snapshot();
    Reject<DomainNotFoundException>(() => plotCrops.Update(firstCrop.Id, changedCropRow.Revision, Guid.NewGuid(), "renta", null), "plot crop update to missing crop");
    Reject<DomainValidationException>(() => plotCrops.Update(firstCrop.Id, changedCropRow.Revision, soy.Id, "cobertura", null), "plot crop update with invalid role");
    Reject<DomainConflictException>(() => plotCrops.Update(firstCrop.Id, firstCrop.Revision, wheat.Id, "servicio", null), "stale plot crop");
    Reject<DomainNotFoundException>(() => plotCrops.Update(Guid.NewGuid(), 1, wheat.Id, "servicio", null), "missing plot crop");
    Check(Snapshot() == attributesBefore, "rejected plot crop updates changed stored rows");
    Check(plotCrops.List(plot.Id).Select(item => item.Id).SequenceEqual([firstCrop.Id, secondCrop.Id]) &&
          plotCrops.List(codedPlot.Id).Single() == otherPlotCrop && plotCrops.List(Guid.NewGuid()).Count == 0 && plotCrops.List().Count == 3,
          "plot crops filtered by plot");

    // 010: optional grain yield and forage biomass, zero or positive and within numeric(12,2); an update replaces both.
    Check(plotCrops.List().All(item => item is { GrainYieldKgHa: null, ForageBiomassKgHa: null }), "plot crops without yields");
    attributesBefore = Snapshot();
    foreach (var (grain, forage) in new (decimal?, decimal?)[] { (-1m, null), (null, -0.01m), (0.001m, null), (null, 10000000000m), (10000000000m, 1m) })
        Check(Rejected<DomainValidationException>(() => plotCrops.Create(codedPlot.Id, campaign.Id, wheat.Id, 2, "servicio", null, grain, forage), $"invalid yields {grain} {forage}")
              .Message == "Yield must be zero or positive and fit numeric(12,2)", "yield message");
    Reject<DomainValidationException>(() => plotCrops.Update(otherPlotCrop.Id, otherPlotCrop.Revision, soy.Id, "renta", null, -5m, null), "invalid yield update");
    Check(Snapshot() == attributesBefore, "rejected yields changed stored rows");
    var yieldCrop = plotCrops.Create(codedPlot.Id, campaign.Id, wheat.Id, 2, "servicio", null, 3500.5m, 9999999999.99m);
    Check(yieldCrop is { GrainYieldKgHa: 3500.5m, ForageBiomassKgHa: 9999999999.99m, Revision: 1 } && plotCrops.List(codedPlot.Id).Contains(yieldCrop), "plot crop yields stored");
    var forageOnly = plotCrops.Update(yieldCrop.Id, yieldCrop.Revision, wheat.Id, "servicio", null, null, 0m);
    Check(forageOnly is { GrainYieldKgHa: null, ForageBiomassKgHa: 0m, Revision: 2 }, "plot crop update replaces both yields");
    Check(plotCrops.Update(yieldCrop.Id, forageOnly.Revision, wheat.Id, "servicio", null) is { GrainYieldKgHa: null, ForageBiomassKgHa: null, Revision: 3 },
          "plot crop update without yields clears them");

    // Database constraints mirror the domain rules for writers that bypass the services.
    var sqlBefore = Snapshot();
    RejectSql("UPDATE labor_types SET abbreviation = 'ABCDEFGHIJKLM'", "labor abbreviation length");
    RejectSql("UPDATE contractors SET tax_id = '20-12345678-9'", "contractor CUIT digits");
    RejectSql("UPDATE contractors SET email = 'a@b@c'", "contractor email");
    RejectSql("UPDATE inputs SET category = 'semilla'", "input category");
    RejectSql("UPDATE inputs SET mix_order = 21", "input mix order");
    RejectSql("UPDATE inputs SET dose_min = 9, dose_max = 1", "input dose range");
    RejectSql("UPDATE inputs SET dose_min = 0", "input positive dose");
    RejectSql("UPDATE clients SET tax_id = '30-12345678-9'", "client CUIT digits");
    RejectSql("UPDATE clients SET email = 'a@b@c'", "client email");
    RejectSql("UPDATE fields SET tenure = 'arrendado'", "field tenure");
    RejectSql("UPDATE plots SET code = ' padded '", "plot code trimmed");
    RejectSql("UPDATE plot_crops SET position = 3", "plot crop position");
    RejectSql("UPDATE plot_crops SET role = 'cobertura'", "plot crop role");
    RejectSql("UPDATE plot_crops SET grain_yield_kg_ha = -1", "plot crop grain yield");
    RejectSql("UPDATE plot_crops SET forage_biomass_kg_ha = -0.01", "plot crop forage biomass");
    RejectSql("UPDATE labor_types SET category = 'otra'", "labor category");
    RejectSql("UPDATE labor_types SET description = repeat('x', 301)", "labor description length");
    RejectSql("UPDATE labor_types SET description = ' padded '", "labor description trimmed");
    RejectSql("UPDATE contractors SET website = 'a b'", "contractor website");
    Check(Snapshot() == sqlBefore, "rejected SQL writes changed stored rows");

    var provenance = new ImportProvenanceService(new PostgresImportRecordRepository(builder.ConnectionString));
    var contractorRecord = provenance.RecordOnce("contractor", contractor.Id, "fixture:contractors:1", "{}");
    var inputRecord = provenance.RecordOnce("input", input.Id, "fixture:inputs:1", "{}");
    var clientRecord = provenance.RecordOnce("client", client.Id, "fixture:clients:1", "{}");
    Check(!contractorRecord.Verified && inputRecord.EntityType == "input" && clientRecord.EntityType == "client", "contractor and input provenance");
    var provenanceBefore = Snapshot();
    Reject<DomainValidationException>(() => provenance.RecordOnce("stage", stage.Id, "fixture:stages:1", "{}"), "unsupported provenance entity");
    RejectSql($"INSERT INTO import_records(id,entity_type,entity_id,source_reference,raw_payload) VALUES ('{Guid.NewGuid()}','stage','{stage.Id}','fixture','{{}}')", "provenance entity check");
    Check(Snapshot() == provenanceBefore, "rejected provenance changed stored rows");

    // 008: work orders, numbered consecutively per commercial firm inside the creating transaction.
    var workOrders = new WorkOrderService(new PostgresWorkOrderRepository(builder.ConnectionString));
    // Without staff, the snapshot ignores the 013 column, so it compares work orders before and after 013 by what earlier migrations stored.
    string WorkOrderStateOf(string connectionString, bool withStaff = true)
    {
        var strip = withStaff ? "" : " - 'responsible_staff_id'";
        using var connection = new NpgsqlConnection(connectionString);
        connection.Open();
        using var command = new NpgsqlCommand($"""
            SELECT concat_ws('|',
              (SELECT coalesce(string_agg((to_jsonb(w){strip})::text, ',' ORDER BY w.id), '') FROM work_orders w),
              (SELECT coalesce(string_agg(to_jsonb(p)::text, ',' ORDER BY p.work_order_id, p.plot_id), '') FROM work_order_plots p),
              (SELECT coalesce(string_agg(to_jsonb(l)::text, ',' ORDER BY l.id), '') FROM work_order_lines l),
              (SELECT coalesce(string_agg(f.id || ':' || f.next_work_order_number, ',' ORDER BY f.id), '') FROM commercial_firms f))
            """, connection);
        return (string)command.ExecuteScalar()!;
    }
    string WorkOrderState() => WorkOrderStateOf(builder.ConnectionString);
    int NextNumber(Guid firmId) => firms.List().Single(item => item.Id == firmId).NextWorkOrderNumber;
    var issuedOn = new DateOnly(2026, 11, 24);
    // codedPlot has 10 ha and blankCodePlot 5 ha, both in ownField of fullClient; firm and secondFirm belong to fullClient.
    var orderDraft = new WorkOrderDraft(issuedOn, laborType.Id, stage.Id, contractor.Id, campaign.Id, soy.Id,
        " Híbrido ficticio 1 ", " Observación ficticia ", " Ingeniero ficticio ",
        [new WorkOrderPlotDraft(codedPlot.Id, 10m), new WorkOrderPlotDraft(blankCodePlot.Id, 6.5m)],
        [new WorkOrderLineDraft(minimalInput.Id, 2m), new WorkOrderLineDraft(input.Id, 1.3333m)]);
    Check(firms.List().All(item => item.NextWorkOrderNumber == 1), "firms start numbering at 1");

    var orderBefore = WorkOrderState();
    Check(Rejected<DomainValidationException>(() => workOrders.Create(firm.Id, orderDraft with { Plots = [new WorkOrderPlotDraft(plot.Id, 1m)] }), "plot of another client")
          .Message == "Every plot must belong to the firm's client", "plot of another client message");
    Check(Rejected<DomainValidationException>(() => workOrders.Create(otherClientFirm.Id, orderDraft), "firm of another client")
          .Message == "Every plot must belong to the firm's client", "firm of another client message");
    Check(Rejected<DomainValidationException>(() => workOrders.Create(firm.Id, orderDraft with { Plots = [] }), "zero plots")
          .Message == "At least one plot is required", "zero plots message");
    Reject<DomainValidationException>(() => workOrders.Create(firm.Id, orderDraft with { Plots = null }), "absent plots");
    Check(Rejected<DomainValidationException>(() => workOrders.Create(firm.Id, orderDraft with { IssuedOn = null }), "missing date")
          .Message == "Issued on is required", "missing date message");
    Check(Rejected<DomainValidationException>(() => workOrders.Create(firm.Id, orderDraft with
          { Plots = [new WorkOrderPlotDraft(codedPlot.Id, 1m), new WorkOrderPlotDraft(codedPlot.Id, 2m)] }), "duplicate plot")
          .Message == "Each plot can appear only once", "duplicate plot message");
    foreach (var worked in new[] { 0m, -1m, 0.00001m, 100000000m })
        Check(Rejected<DomainValidationException>(() => workOrders.Create(firm.Id, orderDraft with { Plots = [new WorkOrderPlotDraft(codedPlot.Id, worked)] }), $"worked area {worked}")
              .Message == "Worked area must be positive and fit numeric(12,4)", "worked area message");
    foreach (var dose in new[] { 0m, -1m, 0.00001m, 100000000m })
        Check(Rejected<DomainValidationException>(() => workOrders.Create(firm.Id, orderDraft with { Lines = [new WorkOrderLineDraft(input.Id, dose)] }), $"dose {dose}")
              .Message == "Dose must be positive and fit numeric(12,4)", "dose message");
    Check(Rejected<DomainValidationException>(() => workOrders.Create(firm.Id, orderDraft with
          { Plots = [new WorkOrderPlotDraft(codedPlot.Id, 99999999m)], Lines = [new WorkOrderLineDraft(input.Id, 99999999m)] }), "total overflow")
          .Message == "Line total must be positive and fit numeric(14,4)", "total overflow message");
    Reject<DomainNotFoundException>(() => workOrders.Create(firm.Id, orderDraft with { Lines = [new WorkOrderLineDraft(Guid.NewGuid(), 1m)] }), "missing input");
    Reject<DomainNotFoundException>(() => workOrders.Create(firm.Id, orderDraft with { Plots = [new WorkOrderPlotDraft(Guid.NewGuid(), 1m)] }), "missing plot");
    Reject<DomainNotFoundException>(() => workOrders.Create(Guid.NewGuid(), orderDraft), "missing firm");
    Reject<DomainNotFoundException>(() => workOrders.Create(firm.Id, orderDraft with { LaborTypeId = Guid.NewGuid() }), "missing labor");
    Reject<DomainNotFoundException>(() => workOrders.Create(firm.Id, orderDraft with { StageId = Guid.NewGuid() }), "missing stage");
    Reject<DomainNotFoundException>(() => workOrders.Create(firm.Id, orderDraft with { ContractorId = Guid.NewGuid() }), "missing contractor");
    Reject<DomainNotFoundException>(() => workOrders.Create(firm.Id, orderDraft with { CampaignId = Guid.NewGuid() }), "missing campaign");
    Reject<DomainNotFoundException>(() => workOrders.Create(firm.Id, orderDraft with { CropId = Guid.NewGuid() }), "missing crop");
    Check(WorkOrderState() == orderBefore && NextNumber(firm.Id) == 1, "rejected work order creates changed stored rows or the next number");

    var firstOrder = workOrders.Create(firm.Id, orderDraft);
    Check(firstOrder is { Number: 1, Status: "emitida", CancelReason: null, Revision: 1, Variety: "Híbrido ficticio 1",
          Observations: "Observación ficticia", ResponsibleEngineer: "Ingeniero ficticio" } && firstOrder.FirmId == firm.Id &&
          firstOrder.IssuedOn == issuedOn && firstOrder.Plots.All(item => item.FieldId == ownField.Id) && firstOrder.StageId == stage.Id && firstOrder.CropId == soy.Id,
          "first work order header");
    // Worked areas sum 16.5 ha: 2 × 16.5 = 33 and 1.3333 × 16.5 = 21.99945, rounded half away from zero to 21.9995.
    Check(firstOrder.Plots.Count == 2 &&
          firstOrder.Plots.Single(item => item.PlotId == codedPlot.Id) is { AreaHectares: 10m, WorkedAreaHectares: 10m, WorkedAreaExceedsPlot: false } &&
          firstOrder.Plots.Single(item => item.PlotId == blankCodePlot.Id) is { AreaHectares: 5m, WorkedAreaHectares: 6.5m, WorkedAreaExceedsPlot: true },
          "plot area snapshot and worked area flag");
    Check(firstOrder.Lines.Count == 2 &&
          firstOrder.Lines[0] is { Position: 1, DosePerHectare: 2m, Unit: "kg", Total: 33m, DoseOutOfRange: false } && firstOrder.Lines[0].InputId == minimalInput.Id &&
          firstOrder.Lines[1] is { Position: 2, DosePerHectare: 1.3333m, Unit: "l", Total: 21.9995m, DoseOutOfRange: true } && firstOrder.Lines[1].InputId == input.Id,
          "line totals, unit snapshot and dose range flag; the dose is kept");
    Check(NextNumber(firm.Id) == 2 && workOrders.Get(firstOrder.Id) is { Number: 1, Revision: 1 } detail && detail.Lines.Count == 2 && detail.Plots.Count == 2,
          "work order detail");
    var secondOrder = workOrders.Create(firm.Id, orderDraft with { Lines = [] });
    var otherFirmOrder = workOrders.Create(secondFirm.Id, orderDraft);
    Check(secondOrder is { Number: 2, Lines.Count: 0 } && otherFirmOrder.Number == 1 && NextNumber(firm.Id) == 3 && NextNumber(secondFirm.Id) == 2,
          "numbers consecutive per firm and independent between firms; zero lines allowed");
    Check(workOrders.Get(Guid.NewGuid()) is null, "unknown work order");

    // The next number is editable to continue the workbook numbering, but never back onto an issued number.
    orderBefore = WorkOrderState();
    var secondFirmNow = firms.List().Single(item => item.Id == secondFirm.Id);
    foreach (var next in new[] { 1, 0, -5 })
        Check(Rejected<DomainValidationException>(() => firms.Update(secondFirm.Id, secondFirmNow.Revision, secondFirmNow.Name, null, next), $"next number {next}")
              .Message == "Next number must be greater than 1", "next number message");
    Check(Rejected<DomainValidationException>(() => firms.Update(otherClientFirm.Id, otherClientFirm.Revision, otherClientFirm.Name, null, 0), "next number 0 without orders")
          .Message == "Next number must be greater than 0", "next number message without orders");
    Reject<DomainConflictException>(() => firms.Update(secondFirm.Id, secondFirmNow.Revision + 1, secondFirmNow.Name, null, 50), "stale next number");
    Check(WorkOrderState() == orderBefore && firms.List().Single(item => item.Id == secondFirm.Id) == secondFirmNow, "rejected next numbers changed stored rows");
    var renumbered = firms.Update(secondFirm.Id, secondFirmNow.Revision, secondFirmNow.Name, null, 100);
    Check(renumbered is { NextWorkOrderNumber: 100 } && renumbered.Revision == secondFirmNow.Revision + 1, "custom next number stored");
    Check(workOrders.Create(secondFirm.Id, orderDraft).Number == 100 && NextNumber(secondFirm.Id) == 101, "custom next number honored");
    var renamed = firms.Update(secondFirm.Id, renumbered.Revision, "Otra firma SA", null);
    Check(renamed is { NextWorkOrderNumber: 101, Name: "Otra firma SA" }, "omitted next number unchanged");

    // Concurrent creates for one firm serialize on the firm row: distinct consecutive numbers, no gaps.
    using (var start = new Barrier(9))
    {
        var racers = Enumerable.Range(0, 8).Select(_ => Task.Run(() => { start.SignalAndWait(); return workOrders.Create(firm.Id, orderDraft).Number; })).ToArray();
        start.SignalAndWait();
        var numbers = (await Task.WhenAll(racers)).Order().ToArray();
        Check(numbers.SequenceEqual(Enumerable.Range(3, 8)) && NextNumber(firm.Id) == 11, $"concurrent numbers {string.Join(",", numbers)}");
    }
    orderBefore = WorkOrderState();
    Reject<DomainValidationException>(() => workOrders.Create(firm.Id, orderDraft with { Plots = [new WorkOrderPlotDraft(plot.Id, 1m)] }), "rejected create after race");
    Check(WorkOrderState() == orderBefore && NextNumber(firm.Id) == 11, "a rejected create leaves no gap");

    // Edit: full replace of header, plots and lines while emitida; firm and number never change.
    var editDraft = orderDraft with { StageId = null, CampaignId = null, CropId = null, Variety = " ", Observations = null, ResponsibleEngineer = null,
        Plots = [new WorkOrderPlotDraft(noCodePlot.Id, 5m)], Lines = [new WorkOrderLineDraft(input.Id, 2m)] };
    orderBefore = WorkOrderState();
    Check(Rejected<DomainValidationException>(() => workOrders.Update(firstOrder.Id, firstOrder.Revision, editDraft with { Plots = [new WorkOrderPlotDraft(plot.Id, 1m)] }),
          "edit to plot of another client").Message == "Every plot must belong to the firm's client", "edit to plot of another client message");
    Reject<DomainValidationException>(() => workOrders.Update(firstOrder.Id, firstOrder.Revision, editDraft with { Plots = [] }), "edit to zero plots");
    Reject<DomainNotFoundException>(() => workOrders.Update(firstOrder.Id, firstOrder.Revision, editDraft with { Lines = [new WorkOrderLineDraft(Guid.NewGuid(), 1m)] }), "edit to missing input");
    Reject<DomainNotFoundException>(() => workOrders.Update(Guid.NewGuid(), 1, editDraft), "edit of missing work order");
    Check(Rejected<DomainConflictException>(() => workOrders.Update(firstOrder.Id, firstOrder.Revision + 1, editDraft), "stale edit").Message == "Stale revision", "stale edit message");
    Check(WorkOrderState() == orderBefore, "rejected edits changed stored rows");
    var editedOrder = workOrders.Update(firstOrder.Id, firstOrder.Revision, editDraft);
    Check(editedOrder is { Number: 1, Revision: 2, Status: "emitida", StageId: null, CampaignId: null, CropId: null, Variety: null, Observations: null, ResponsibleEngineer: null } &&
          editedOrder.FirmId == firm.Id && editedOrder.Plots.Single() is { AreaHectares: 5m, WorkedAreaHectares: 5m, WorkedAreaExceedsPlot: false } &&
          editedOrder.Lines.Single() is { Position: 1, Total: 10m, DoseOutOfRange: false } && NextNumber(firm.Id) == 11, "edit replaces header, plots and lines");
    orderBefore = WorkOrderState();
    Reject<DomainConflictException>(() => workOrders.Update(firstOrder.Id, firstOrder.Revision, orderDraft), "edit with the replaced revision");
    Check(WorkOrderState() == orderBefore, "stale edit changed stored rows");

    // Cancel keeps the number, the order stays queryable and the next create takes the following number.
    Check(Rejected<DomainValidationException>(() => workOrders.Cancel(secondOrder.Id, secondOrder.Revision, "  "), "blank reason").Message == "Reason is required", "blank reason message");
    Reject<DomainConflictException>(() => workOrders.Cancel(secondOrder.Id, secondOrder.Revision + 1, "Motivo"), "stale cancel");
    Reject<DomainNotFoundException>(() => workOrders.Cancel(Guid.NewGuid(), 1, "Motivo"), "cancel of missing work order");
    Reject<DomainNotFoundException>(() => workOrders.Complete(Guid.NewGuid(), 1), "complete of missing work order");
    Reject<DomainConflictException>(() => workOrders.Complete(firstOrder.Id, firstOrder.Revision), "stale complete");
    Check(WorkOrderState() == orderBefore, "rejected cancel and complete changed stored rows");
    var cancelled = workOrders.Cancel(secondOrder.Id, secondOrder.Revision, " Lluvia ");
    Check(cancelled is { Number: 2, Status: "cancelada", CancelReason: "Lluvia", Revision: 2 } && workOrders.Get(secondOrder.Id) is { Status: "cancelada", Number: 2 },
          "cancelled order keeps its number and stays queryable");
    Check(workOrders.Create(firm.Id, orderDraft).Number == 11, "next create after cancel takes the following number");
    var completed = workOrders.Complete(editedOrder.Id, editedOrder.Revision);
    Check(completed is { Status: "realizada", CancelReason: null, Revision: 3, Number: 1 }, "complete");
    orderBefore = WorkOrderState();
    foreach (var (closed, label) in new[] { (cancelled, "cancelled"), (completed, "completed") })
    {
        Check(Rejected<DomainStateException>(() => workOrders.Update(closed.Id, closed.Revision, editDraft), $"edit {label}").Message == "Work order is not editable", $"edit {label} message");
        Check(Rejected<DomainStateException>(() => workOrders.Cancel(closed.Id, closed.Revision, "Motivo"), $"cancel {label}").Message == "Work order is not editable", $"cancel {label} message");
        Check(Rejected<DomainStateException>(() => workOrders.Complete(closed.Id, closed.Revision), $"complete {label}").Message == "Work order is not editable", $"complete {label} message");
    }
    Check(WorkOrderState() == orderBefore, "rejected transitions of closed orders changed stored rows");

    // Summary list, filtered by firm and status.
    var allOrders = workOrders.List();
    Check(allOrders.Count == 13 && workOrders.List(firm.Id).Count == 11 && workOrders.List(secondFirm.Id).Count == 2 && workOrders.List(Guid.NewGuid()).Count == 0,
          "work orders filtered by firm");
    Check(workOrders.List(status: "cancelada").Single() is { Number: 2, PlotCount: 2 } cancelledSummary && cancelledSummary.Id == secondOrder.Id &&
          workOrders.List(firm.Id, "realizada").Single().Id == firstOrder.Id && workOrders.List(secondFirm.Id, "emitida").Count == 2 &&
          allOrders.Single(item => item.Id == firstOrder.Id) is { PlotCount: 1, Revision: 3, Status: "realizada" }, "work orders filtered by status");
    Check(Rejected<DomainValidationException>(() => workOrders.List(status: "anulada"), "invalid status filter").Message ==
          "Status must be one of: emitida, realizada, cancelada, importada", "invalid status filter message");

    orderBefore = WorkOrderState();
    RejectSql("UPDATE work_orders SET status = 'anulada'", "work order status");
    RejectSql("UPDATE work_orders SET status = 'cancelada', cancel_reason = NULL", "cancelled without reason");
    RejectSql("UPDATE work_orders SET cancel_reason = 'Motivo' WHERE status = 'emitida'", "reason without cancel");
    RejectSql("UPDATE work_order_plots SET worked_area_hectares = 0", "positive worked area");
    RejectSql("UPDATE work_order_lines SET dose_per_hectare = 0", "positive dose");
    RejectSql("UPDATE commercial_firms SET next_work_order_number = 0", "positive next number");
    Check(WorkOrderState() == orderBefore, "rejected work order SQL changed stored rows");

    // 009: one OT covers plots of several fields of the firm's client; totals use every worked area.
    var rentedPlot = service.CreatePlot(rentedField.Id, new PlotDraft("Lote A", 4m, "ALQ-A"));
    var crossDraft = orderDraft with { Plots = [new WorkOrderPlotDraft(codedPlot.Id, 10m), new WorkOrderPlotDraft(rentedPlot.Id, 4.5m)],
        Lines = [new WorkOrderLineDraft(minimalInput.Id, 2m), new WorkOrderLineDraft(input.Id, 1m)] };
    orderBefore = WorkOrderState();
    Check(Rejected<DomainValidationException>(() => workOrders.Create(firm.Id, crossDraft with { Plots = [.. crossDraft.Plots!, new WorkOrderPlotDraft(plot.Id, 1m)] }),
          "cross-field order with a plot of another client").Message == "Every plot must belong to the firm's client", "cross-field rejection message");
    Check(WorkOrderState() == orderBefore && NextNumber(firm.Id) == 12 && workOrders.List().Count == 13,
          "a rejected cross-field create changed counts or the next number");
    var currentFirm = firms.List().Single(item => item.Id == firm.Id);
    firms.Update(firm.Id, currentFirm.Revision, currentFirm.Name, "30-11111111-1");
    var crossOrder = workOrders.Create(firm.Id, crossDraft);
    Check(crossOrder is { Number: 12, Plots.Count: 2 } && crossOrder.Plots.Single(item => item.PlotId == rentedPlot.Id).FieldId == rentedField.Id &&
          crossOrder.Plots.Single(item => item.PlotId == codedPlot.Id).FieldId == ownField.Id &&
          crossOrder.Lines[0].Total == 29m && crossOrder.Lines[1].Total == 14.5m && NextNumber(firm.Id) == 13, "work order across two fields");
    Check(workOrders.List().Single(item => item.Id == crossOrder.Id) is { PlotCount: 2 } crossSummary &&
          crossSummary.FieldIds.SequenceEqual([rentedField.Id, ownField.Id]) &&
          workOrders.List().Single(item => item.Id == firstOrder.Id).FieldIds.SequenceEqual([ownField.Id]), "summary field ids ordered by field name");

    // Search: the number when q is an integer, or q contained in the firm, field or plot name or the plot code.
    Guid[] Found(Guid? firmId = null, string? status = null, string? q = null) => workOrders.List(firmId, status, q).Select(item => item.Id).ToArray();
    var everyOrder = Found();
    Check(Found(q: " 100 ").Single() == workOrders.List(secondFirm.Id).Single(item => item.Number == 100).Id, "search by number");
    Check(Found(q: "11").SequenceEqual(workOrders.List(firm.Id).Where(item => item.Number == 11).Select(item => item.Id)), "search by another number");
    Check(Found(q: " otra FIRMA ").SequenceEqual(Found(secondFirm.Id)) && Found(q: "otra firma").Length == 2, "search by firm name keeps the order");
    Check(Found(q: "ALQUILADO").SequenceEqual([crossOrder.Id]), "search by field name");
    Check(Found(q: "lote a").SequenceEqual([crossOrder.Id]), "search by plot name");
    Check(Found(q: "alq-a").SequenceEqual([crossOrder.Id]), "search by plot code");
    Check(Found(q: "inexistente").Length == 0 && Found(q: "  ").SequenceEqual(everyOrder) && Found(q: null).SequenceEqual(everyOrder), "blank search is no filter");
    Check(Found(secondFirm.Id, q: "alquilado").Length == 0 && Found(status: "cancelada", q: "alquilado").Length == 0 &&
          Found(firm.Id, "emitida", "Alquilado").SequenceEqual([crossOrder.Id]) &&
          Found(status: "cancelada", q: "firma comercial").SequenceEqual([secondOrder.Id]), "search combined with firm and status");

    // Print document: display values resolved server-side and the workbook file name.
    Check(workOrders.Document(Guid.NewGuid()) is null, "document of a missing work order");
    var document = workOrders.Document(crossOrder.Id)!;
    Check(document is { Number: 12, Status: "emitida", CancelReason: null, ClientName: "Cliente con datos", StageName: "Cosecha", CampaignName: "2026-27",
          CropName: "Soja", Variety: "Híbrido ficticio 1", Observations: "Observación ficticia", ResponsibleEngineer: "Ingeniero ficticio",
          TotalWorkedAreaHectares: 14.5m } && document.IssuedOn == issuedOn &&
          document.Firm == new WorkOrderDocumentFirm("Firma comercial", "30111111111") &&
          document.Labor == new WorkOrderDocumentLabor("Labor de prueba", "ABCDEFGHIJKL") &&
          document.Contractor == new WorkOrderDocumentContractor("Contratista de prueba", true), "document header");
    Check(document.Plots.SequenceEqual([new WorkOrderDocumentPlot("Campo alquilado", "Lote A", "ALQ-A", 4m, 4.5m, true),
          new WorkOrderDocumentPlot("Campo propio", "Lote 1", null, 10m, 10m, false)]), "document plots ordered by field then plot");
    Check(document.Lines.SequenceEqual([new WorkOrderDocumentLine(1, "Producto mínimo", null, null, 2m, "kg", 29m, false, false),
          new WorkOrderDocumentLine(2, "Producto de prueba", "SC", 3, 1m, "l", 14.5m, true, true)]), "document lines");
    Check(document.FileName == "FIRMA COMERCIAL_ORDEN_12_CAMPO ALQUILADO_(Lote A)_CAMPO PROPIO_(Lote 1)_ABCDEFGHIJKL_24-nov", $"document file name {document.FileName}");
    var unabbreviated = laborTypes.List().Single(item => item.Name == "Labor sin abreviatura");
    var oddField = service.CreateField(fullClient.Id, new FieldDraft("Campo norte/sur"));
    var oddPlot = service.CreatePlot(oddField.Id, new PlotDraft("Lote <B>", 2m));
    var plainOrder = workOrders.Create(firm.Id, new WorkOrderDraft(new DateOnly(2027, 1, 5), unabbreviated.Id, null, ownContractor.Id, null, null, null, null, null,
        [new WorkOrderPlotDraft(oddPlot.Id, 2m)], []));
    var plainDocument = workOrders.Document(plainOrder.Id)!;
    Check(plainDocument is { StageName: null, CampaignName: null, CropName: null, Variety: null, Observations: null, ResponsibleEngineer: null,
          Lines.Count: 0, TotalWorkedAreaHectares: 2m } && plainDocument.Labor == new WorkOrderDocumentLabor("Labor sin abreviatura", null) &&
          plainDocument.Contractor == new WorkOrderDocumentContractor("Propio", true), "document without optional values");
    Check(plainDocument.FileName == "FIRMA COMERCIAL_ORDEN_13_CAMPO NORTE-SUR_(Lote -B-)_Labor sin abreviatura_5-ene", $"fallback file name {plainDocument.FileName}");
    Check(workOrders.Document(secondOrder.Id) is { Status: "cancelada", CancelReason: "Lluvia", Number: 2 }, "document of a cancelled work order");

    // 010: a field moves to another client and a plot to another field; an omitted target keeps the current one.
    // Work orders issued before keep their firm, number and plots; only the display order of their plots follows the fields.
    var plainBefore = workOrders.Get(plainOrder.Id)!;
    var crossBefore = workOrders.Get(crossOrder.Id)!;
    var moveBefore = Snapshot() + "|" + WorkOrderState();
    Reject<DomainNotFoundException>(() => service.UpdateField(oddField.Id, oddField.Revision, new FieldDraft("Campo norte/sur", ClientId: Guid.NewGuid())), "field moved to a missing client");
    Reject<DomainNotFoundException>(() => service.UpdateField(Guid.NewGuid(), 1, new FieldDraft("Campo", ClientId: client.Id)), "missing field moved");
    Reject<DomainConflictException>(() => service.UpdateField(oddField.Id, oddField.Revision + 1, new FieldDraft("Campo norte/sur", ClientId: client.Id)), "stale field move");
    Reject<DomainNotFoundException>(() => service.UpdatePlot(rentedPlot.Id, rentedPlot.Revision, new PlotDraft("Lote A", 4m, "ALQ-A", Guid.NewGuid())), "plot moved to a missing field");
    Reject<DomainNotFoundException>(() => service.UpdatePlot(Guid.NewGuid(), 1, new PlotDraft("Lote", 1m, null, ownField.Id)), "missing plot moved");
    Reject<DomainConflictException>(() => service.UpdatePlot(rentedPlot.Id, rentedPlot.Revision + 1, new PlotDraft("Lote A", 4m, "ALQ-A", ownField.Id)), "stale plot move");
    Check(Snapshot() + "|" + WorkOrderState() == moveBefore, "rejected moves changed stored rows");
    var orderState = WorkOrderState();
    var movedField = service.UpdateField(oddField.Id, oddField.Revision, new FieldDraft(" Campo norte/sur ", ClientId: client.Id));
    Check(movedField is { Name: "Campo norte/sur", Revision: 2 } && movedField.ClientId == client.Id && service.GetField(oddField.Id) == movedField &&
          service.ListFields(client.Id).Contains(movedField) && !service.ListFields(fullClient.Id).Any(item => item.Id == oddField.Id) &&
          service.ListPlots(oddField.Id).Single().Id == oddPlot.Id, "field moved to another client with its plots");
    var keptClient = service.UpdateField(oddField.Id, movedField.Revision, new FieldDraft("Campo norte/sur", "propio"));
    Check(keptClient is { Tenure: "propio", Revision: 3 } && keptClient.ClientId == client.Id, "an omitted client keeps the current one");
    var movedPlot = service.UpdatePlot(rentedPlot.Id, rentedPlot.Revision, new PlotDraft("Lote A", 4m, "ALQ-A", ownField.Id));
    Check(movedPlot is { Revision: 2, Code: "ALQ-A" } && movedPlot.FieldId == ownField.Id && service.ListPlots(ownField.Id).Contains(movedPlot) &&
          !service.ListPlots(rentedField.Id).Any(item => item.Id == rentedPlot.Id), "plot moved to another field");
    var keptField = service.UpdatePlot(rentedPlot.Id, movedPlot.Revision, new PlotDraft("Lote A", 4.5m, "ALQ-A"));
    Check(keptField is { AreaHectares: 4.5m, Revision: 3 } && keptField.FieldId == ownField.Id, "an omitted field keeps the current one");
    var plainAfter = workOrders.Get(plainOrder.Id)!;
    var crossAfter = workOrders.Get(crossOrder.Id)!;
    Check(WorkOrderState() == orderState && plainAfter.FirmId == plainBefore.FirmId && plainAfter.Number == plainBefore.Number &&
          plainAfter.Revision == plainBefore.Revision && plainAfter.Plots.Select(item => item.PlotId).Order().SequenceEqual(plainBefore.Plots.Select(item => item.PlotId).Order()) &&
          crossAfter.FirmId == firm.Id && crossAfter.Revision == crossBefore.Revision &&
          crossAfter.Plots.Select(item => item.PlotId).Order().SequenceEqual(crossBefore.Plots.Select(item => item.PlotId).Order()), "work orders keep their firm and plots after a move");

    // 011: providers of inputs and services, their contacts, the clients that buy from them, reference prices and quote comparisons.
    string ProviderStateOf(string connectionString)
    {
        using var connection = new NpgsqlConnection(connectionString);
        connection.Open();
        using var command = new NpgsqlCommand("""
            SELECT concat_ws('|',
              (SELECT coalesce(string_agg(to_jsonb(p)::text, ',' ORDER BY p.id), '') FROM providers p),
              (SELECT coalesce(string_agg(to_jsonb(c)::text, ',' ORDER BY c.id), '') FROM provider_contacts c),
              (SELECT coalesce(string_agg(to_jsonb(l)::text, ',' ORDER BY l.id), '') FROM client_providers l),
              (SELECT coalesce(string_agg(to_jsonb(p)::text, ',' ORDER BY p.id), '') FROM provider_prices p),
              (SELECT coalesce(string_agg(to_jsonb(c)::text, ',' ORDER BY c.id), '') FROM quote_comparisons c),
              (SELECT coalesce(string_agg(to_jsonb(q)::text, ',' ORDER BY q.id), '') FROM quotes q),
              (SELECT coalesce(string_agg(to_jsonb(l)::text, ',' ORDER BY l.id), '') FROM quote_lines l))
            """, connection);
        return (string)command.ExecuteScalar()!;
    }
    string ProviderState() => ProviderStateOf(builder.ConnectionString);
    var providers = new ProviderService(new PostgresProviderRepository(builder.ConnectionString));
    const string kindError = "Kind must be one of: insumos, laboratorio_suelos, laboratorio_semillas, plataforma_virtual, otro";
    var providerDraft = new ProviderDraft(" Proveedor de prueba ", " Insumos ", " 30-12345678-9 ", "  https://www.example.test/proveedor ", " 0000 000000 ",
        " ventas@example.test ", "  ");
    var providerState = ProviderState();
    foreach (var kind in new[] { null, " ", "contratista", "laboratorio" })
        Check(Rejected<DomainValidationException>(() => providers.Create(providerDraft with { Kind = kind }), $"invalid kind {kind}").Message == kindError, "kind message");
    foreach (var taxId in new[] { "2012345678", "20.12345678.9" })
        Check(Rejected<DomainValidationException>(() => providers.Create(providerDraft with { TaxId = taxId }), $"invalid provider CUIT {taxId}").Message ==
              "CUIT must have 11 digits", "provider CUIT message");
    foreach (var email in new[] { "sin-arroba", "a@b@c", "@example.test" })
        Check(Rejected<DomainValidationException>(() => providers.Create(providerDraft with { Email = email }), $"invalid provider email {email}").Message ==
              "Invalid email", "provider email message");
    foreach (var website in new[] { "www.example .test", new string('w', 201) })
        Check(Rejected<DomainValidationException>(() => providers.Create(providerDraft with { Website = website }), "invalid provider website").Message ==
              "Website must be a single address without spaces", "provider website message");
    Check(Rejected<DomainValidationException>(() => providers.Create(providerDraft with { Name = " " }), "blank provider").Message == "Name is required", "provider name message");
    Check(ProviderState() == providerState, "rejected provider creates changed stored rows");
    var provider = providers.Create(providerDraft);
    Check(provider is { Name: "Proveedor de prueba", Kind: "insumos", TaxId: "30123456789", Website: "https://www.example.test/proveedor", Phone: "0000 000000",
          Email: "ventas@example.test", Notes: null, Revision: 1 } && providers.List().Contains(provider), "provider creation/listing");
    var lab = providers.Create(new ProviderDraft("Laboratorio de prueba", "laboratorio_suelos", null, null, null, null, null));
    var otherProvider = providers.Create(new ProviderDraft("Otro proveedor", "insumos", null, null, null, null, null));
    providerState = ProviderState();
    Check(Rejected<DomainDuplicateException>(() => providers.Create(providerDraft with { Name = " PROVEEDOR DE PRUEBA " }), "duplicate provider").Message == "Duplicate name",
          "duplicate provider message");
    Reject<DomainDuplicateException>(() => providers.Update(lab.Id, lab.Revision, providerDraft with { Name = "proveedor de prueba" }), "rename to duplicate provider");
    Check(Rejected<DomainValidationException>(() => providers.Update(lab.Id, lab.Revision, providerDraft with { Name = "Laboratorio", Kind = "laboratorio" }),
          "invalid kind update").Message == kindError, "kind update message");
    Reject<DomainValidationException>(() => providers.Update(lab.Id, lab.Revision, providerDraft with { Name = "Laboratorio", TaxId = "1" }), "invalid CUIT update");
    Reject<DomainConflictException>(() => providers.Update(provider.Id, 0, providerDraft), "stale provider");
    Reject<DomainNotFoundException>(() => providers.Update(Guid.NewGuid(), 1, providerDraft with { Name = "Ausente" }), "missing provider");
    Check(ProviderState() == providerState, "rejected provider updates changed stored rows");
    var changedLab = providers.Update(lab.Id, lab.Revision, new ProviderDraft("Laboratorio de prueba", " LABORATORIO_SEMILLAS ", null, "www.lab.example.test", null, null, "Notas"));
    Check(changedLab is { Kind: "laboratorio_semillas", Website: "www.lab.example.test", Notes: "Notas", TaxId: null, Revision: 2 }, "provider update replaces");
    Check(providers.List("laboratorio_semillas").SequenceEqual([changedLab]) &&
          providers.List(" INSUMOS ").Select(item => item.Id).SequenceEqual([otherProvider.Id, provider.Id]) && providers.List("otro").Count == 0 &&
          providers.List(" ").Count == 3, "providers filter by kind");
    Check(Rejected<DomainValidationException>(() => providers.List("laboratorio"), "invalid kind filter").Message == kindError, "kind filter message");

    const string roleError = "Role must be one of: ventas, tecnico, otro";
    var contactDraft = new ProviderContactDraft(" Representante ", " Ventas ", " 0000 111111 ", " rep@example.test ", null);
    providerState = ProviderState();
    foreach (var role in new[] { null, " ", "comercial", "técnico" })
        Check(Rejected<DomainValidationException>(() => providers.CreateContact(provider.Id, contactDraft with { Role = role }), $"invalid role {role}").Message == roleError,
              "role message");
    Reject<DomainValidationException>(() => providers.CreateContact(provider.Id, contactDraft with { Name = " " }), "blank contact");
    Reject<DomainValidationException>(() => providers.CreateContact(provider.Id, contactDraft with { Email = "a@b@c" }), "invalid contact email");
    Reject<DomainNotFoundException>(() => providers.CreateContact(Guid.NewGuid(), contactDraft), "contact of a missing provider");
    Check(ProviderState() == providerState, "rejected contact creates changed stored rows");
    var contact = providers.CreateContact(provider.Id, contactDraft);
    Check(contact is { Name: "Representante", Role: "ventas", Phone: "0000 111111", Email: "rep@example.test", Notes: null, Revision: 1 } &&
          contact.ProviderId == provider.Id, "contact creation");
    var technician = providers.CreateContact(otherProvider.Id, contactDraft with { Name = "Técnico", Role = "TECNICO" });
    Check(technician is { Role: "tecnico" } && technician.ProviderId == otherProvider.Id, "technical contact");
    var changedContact = providers.UpdateContact(contact.Id, contact.Revision, new ProviderContactDraft("Representante", "otro", null, null, "Notas"));
    Check(changedContact is { Role: "otro", Phone: null, Email: null, Notes: "Notas", Revision: 2 } && changedContact.ProviderId == provider.Id,
          "contact update replaces and keeps its provider");
    providerState = ProviderState();
    Reject<DomainConflictException>(() => providers.UpdateContact(contact.Id, contact.Revision, contactDraft), "stale contact");
    Reject<DomainNotFoundException>(() => providers.UpdateContact(Guid.NewGuid(), 1, contactDraft), "missing contact");
    Check(Rejected<DomainValidationException>(() => providers.UpdateContact(contact.Id, changedContact.Revision, contactDraft with { Role = "x" }), "invalid role update")
          .Message == roleError, "role update message");
    Check(ProviderState() == providerState, "rejected contact updates changed stored rows");
    Check(providers.ListContacts(provider.Id).SequenceEqual([changedContact]) && providers.ListContacts(otherProvider.Id).SequenceEqual([technician]) &&
          providers.ListContacts().Count == 2 && providers.ListContacts(Guid.NewGuid()).Count == 0, "contacts filter by provider");

    providerState = ProviderState();
    Reject<DomainNotFoundException>(() => providers.Link(Guid.NewGuid(), provider.Id), "link to a missing client");
    Reject<DomainNotFoundException>(() => providers.Link(client.Id, Guid.NewGuid()), "link to a missing provider");
    Check(ProviderState() == providerState, "rejected links changed stored rows");
    var link = providers.Link(client.Id, provider.Id);
    var labLink = providers.Link(client.Id, lab.Id);
    Check(link.ClientId == client.Id && link.ProviderId == provider.Id, "client provider link");
    providerState = ProviderState();
    Check(Rejected<DomainDuplicateException>(() => providers.Link(client.Id, provider.Id), "duplicate link").Message == "Duplicate link", "duplicate link message");
    Check(ProviderState() == providerState, "duplicate link changed stored rows");
    Check(providers.ListLinks(client.Id).Count == 2 && providers.ListLinks(null, provider.Id).SequenceEqual([link]) &&
          providers.ListLinks(client.Id, lab.Id).SequenceEqual([labLink]) && providers.ListLinks(Guid.NewGuid()).Count == 0 && providers.ListLinks().Count == 2,
          "links filter by client and provider");
    providers.Unlink(labLink.Id);
    providerState = ProviderState();
    Reject<DomainNotFoundException>(() => providers.Unlink(labLink.Id), "unlink a missing link");
    Check(ProviderState() == providerState && providers.ListLinks(client.Id).SequenceEqual([link]), "unlink removes only the link");

    var priceDraft = new ProviderPriceDraft(provider.Id, input.Id, 12.5m, " usd ", null, new DateOnly(2026, 11, 1), "  ");
    providerState = ProviderState();
    foreach (var amount in new[] { 0m, -1m, 0.00001m, 10000000000m })
        Check(Rejected<DomainValidationException>(() => providers.CreatePrice(priceDraft with { Price = amount }), $"invalid price {amount}").Message ==
              "Price must be positive and fit numeric(14,4)", "price message");
    foreach (var currency in new[] { null, " ", "EUR", "u$s" })
        Check(Rejected<DomainValidationException>(() => providers.CreatePrice(priceDraft with { Currency = currency }), $"invalid currency {currency}").Message ==
              "Currency must be ARS or USD", "currency message");
    Check(Rejected<DomainValidationException>(() => providers.CreatePrice(priceDraft with { ValidOn = null }), "price without date").Message == "Valid on is required",
          "valid on message");
    Check(Rejected<DomainValidationException>(() => providers.CreatePrice(priceDraft with { ProviderId = null }), "price without provider").Message == "Provider is required",
          "price provider message");
    Check(Rejected<DomainValidationException>(() => providers.CreatePrice(priceDraft with { InputId = null }), "price without input").Message == "Input is required",
          "price input message");
    Reject<DomainNotFoundException>(() => providers.CreatePrice(priceDraft with { ProviderId = Guid.NewGuid() }), "price of a missing provider");
    Reject<DomainNotFoundException>(() => providers.CreatePrice(priceDraft with { InputId = Guid.NewGuid() }), "price of a missing input");
    Check(ProviderState() == providerState, "rejected price creates changed stored rows");
    var price = providers.CreatePrice(priceDraft);
    Check(price is { Price: 12.5m, Currency: "USD", Unit: "l", Notes: null, Revision: 1 } && price.ValidOn == new DateOnly(2026, 11, 1) &&
          price.ProviderId == provider.Id && price.InputId == input.Id, "price defaults to the input's unit");
    var bagPrice = providers.CreatePrice(priceDraft with { InputId = minimalInput.Id, Price = 9999999999.9999m, Currency = "ARS", Unit = " bolsa ",
        ValidOn = new DateOnly(2026, 11, 20) });
    Check(bagPrice is { Unit: "bolsa", Currency: "ARS", Price: 9999999999.9999m }, "price with its own unit");
    var movedPrice = providers.UpdatePrice(price.Id, price.Revision, new ProviderPriceDraft(otherProvider.Id, minimalInput.Id, 13m, "ARS", null, new DateOnly(2026, 11, 2), "Lista"));
    Check(movedPrice is { Price: 13m, Currency: "ARS", Unit: "kg", Notes: "Lista", Revision: 2 } && movedPrice.ProviderId == otherProvider.Id &&
          movedPrice.InputId == minimalInput.Id, "price update replaces and defaults to the new input's unit");
    var keptPrice = providers.UpdatePrice(price.Id, movedPrice.Revision, new ProviderPriceDraft(null, null, 14m, "USD", "tn", new DateOnly(2026, 11, 2), null));
    Check(keptPrice is { Price: 14m, Unit: "tn", Notes: null, Revision: 3 } && keptPrice.ProviderId == otherProvider.Id && keptPrice.InputId == minimalInput.Id,
          "price update without provider or input keeps them");
    providerState = ProviderState();
    Reject<DomainConflictException>(() => providers.UpdatePrice(price.Id, 1, priceDraft), "stale price");
    Reject<DomainNotFoundException>(() => providers.UpdatePrice(Guid.NewGuid(), 1, priceDraft), "missing price");
    Reject<DomainNotFoundException>(() => providers.UpdatePrice(price.Id, keptPrice.Revision, priceDraft with { InputId = Guid.NewGuid() }), "price moved to a missing input");
    Reject<DomainValidationException>(() => providers.UpdatePrice(price.Id, keptPrice.Revision, priceDraft with { Price = 0m }), "invalid price update");
    Check(ProviderState() == providerState, "rejected price updates changed stored rows");
    Check(providers.ListPrices(provider.Id).SequenceEqual([bagPrice]) && providers.ListPrices(null, minimalInput.Id).Select(item => item.Id).SequenceEqual([bagPrice.Id, price.Id]) &&
          providers.ListPrices().Count == 2 && providers.ListPrices(otherProvider.Id, input.Id).Count == 0, "prices filter by provider and input, newest first");
    RejectSql("INSERT INTO providers(id,name,kind) VALUES (gen_random_uuid(),'Proveedor SQL','contratista')", "provider kind check");
    RejectSql($"INSERT INTO provider_contacts(id,provider_id,name,role) VALUES (gen_random_uuid(),'{provider.Id}','Contacto','comercial')", "contact role check");
    RejectSql($"INSERT INTO provider_prices(id,provider_id,input_id,price,currency,unit,valid_on) VALUES (gen_random_uuid(),'{provider.Id}','{input.Id}',0,'ARS','l','2026-11-01')",
        "price check");
    RejectSql($"INSERT INTO provider_prices(id,provider_id,input_id,price,currency,unit,valid_on) VALUES (gen_random_uuid(),'{provider.Id}','{input.Id}',1,'EUR','l','2026-11-01')",
        "currency check");

    var comparisons = new QuoteComparisonService(new PostgresQuoteComparisonRepository(builder.ConnectionString));
    providerState = ProviderState();
    Check(Rejected<DomainValidationException>(() => comparisons.Create(client.Id, " ", new DateOnly(2026, 11, 10)), "blank title").Message == "Title is required", "title message");
    Check(Rejected<DomainValidationException>(() => comparisons.Create(client.Id, "Comparación", null), "comparison without date").Message == "Requested on is required",
          "requested on message");
    Reject<DomainNotFoundException>(() => comparisons.Create(Guid.NewGuid(), "Comparación", new DateOnly(2026, 11, 10)), "comparison of a missing client");
    Check(ProviderState() == providerState, "rejected comparison creates changed stored rows");
    var comparison = comparisons.Create(client.Id, " Herbicidas de barbecho ", new DateOnly(2026, 11, 10));
    Check(comparison is { Title: "Herbicidas de barbecho", Status: "abierta", ChosenQuoteId: null, DecisionReason: null, Revision: 1 } && comparison.ClientId == client.Id &&
          comparison.RequestedOn == new DateOnly(2026, 11, 10), "comparison creation");
    var otherComparison = comparisons.Create(client.Id, "Fertilizantes", new DateOnly(2026, 11, 5));
    var quoteDraft = new QuoteDraft(provider.Id, new DateOnly(2026, 11, 12), " ars ", "  ",
        [new QuoteLineDraft(input.Id, null, 10m, null, 5.5m), new QuoteLineDraft(null, "  Coadyuvante X ", 2m, " l ", 3.3333m)]);
    providerState = ProviderState();
    foreach (var (invalid, message) in new (QuoteDraft, string)[] {
        (quoteDraft with { Lines = [new QuoteLineDraft(null, " ", 1m, "l", 1m)] }, "Each line needs an input or a product"),
        (quoteDraft with { Lines = [new QuoteLineDraft(input.Id, null, 0m, null, 1m)] }, "Quantity must be positive"),
        (quoteDraft with { Lines = [new QuoteLineDraft(input.Id, null, -1m, null, 1m)] }, "Quantity must be positive"),
        (quoteDraft with { Lines = [new QuoteLineDraft(input.Id, null, 0.00001m, null, 1m)] }, "Quantity must be positive"),
        (quoteDraft with { Lines = [new QuoteLineDraft(input.Id, null, 1m, null, -1m)] }, "Unit price must be zero or positive"),
        (quoteDraft with { Lines = [new QuoteLineDraft(input.Id, null, 1m, null, 0.00001m)] }, "Unit price must be zero or positive"),
        (quoteDraft with { Lines = [new QuoteLineDraft(null, "Producto", 1m, " ", 1m)] }, "Unit is required"),
        (quoteDraft with { Currency = "EUR" }, "Currency must be ARS or USD"),
        (quoteDraft with { ReceivedOn = null }, "Received on is required"),
        (quoteDraft with { ProviderId = null }, "Provider is required") })
        Check(Rejected<DomainValidationException>(() => comparisons.AddQuote(comparison.Id, invalid), message).Message == message, $"quote message {message}");
    Reject<DomainNotFoundException>(() => comparisons.AddQuote(Guid.NewGuid(), quoteDraft), "quote of a missing comparison");
    Reject<DomainNotFoundException>(() => comparisons.AddQuote(comparison.Id, quoteDraft with { ProviderId = Guid.NewGuid() }), "quote of a missing provider");
    Reject<DomainNotFoundException>(() => comparisons.AddQuote(comparison.Id, quoteDraft with { Lines = [new QuoteLineDraft(Guid.NewGuid(), null, 1m, "l", 1m)] }),
        "quote line of a missing input");
    Check(ProviderState() == providerState, "rejected quotes changed stored rows");
    var arsQuote = comparisons.AddQuote(comparison.Id, quoteDraft);
    Check(arsQuote is { Currency: "ARS", Notes: null, Revision: 1, Total: 61.6666m } && arsQuote.ComparisonId == comparison.Id && arsQuote.ProviderId == provider.Id &&
          arsQuote.Lines is [{ Position: 1, ProductText: null, Quantity: 10m, Unit: "l", UnitPrice: 5.5m } firstLine, { Position: 2, InputId: null, ProductText: "Coadyuvante X",
              Quantity: 2m, Unit: "l", UnitPrice: 3.3333m }] && firstLine.InputId == input.Id, "quote with an input line and a product line");
    var cheapQuote = comparisons.AddQuote(comparison.Id, new QuoteDraft(otherProvider.Id, new DateOnly(2026, 11, 11), "ARS", "Contado",
        [new QuoteLineDraft(input.Id, null, 10m, null, 5m), new QuoteLineDraft(null, " coadyuvante   X ", 2m, "l", 3.3333m)]));
    var usdQuote = comparisons.AddQuote(comparison.Id, new QuoteDraft(provider.Id, new DateOnly(2026, 11, 13), "USD", null,
        [new QuoteLineDraft(input.Id, null, 10m, null, 0.005m), new QuoteLineDraft(null, "Otro producto", 0.3333m, "kg", 0.3333m)]));
    var foreignQuote = comparisons.AddQuote(otherComparison.Id, quoteDraft);
    Check(cheapQuote.Total == 56.6666m && usdQuote.Total == 0.1611m, "quote totals rounded to 4 decimals");
    var comparisonDetail = comparisons.Detail(comparison.Id)!;
    Check(comparisonDetail.Comparison == comparison && comparisonDetail.Quotes.Select(item => item.Id).SequenceEqual([cheapQuote.Id, arsQuote.Id, usdQuote.Id]), "detail quotes by received date");
    Check(comparisonDetail.Products.Select(item => (item.Key, item.Label)).SequenceEqual([("text:coadyuvante   x", "coadyuvante   X"), ("text:coadyuvante x", "Coadyuvante X"),
          ("text:otro producto", "Otro producto"), ($"input:{input.Id}", "Producto de prueba")]), $"detail products {string.Join(",", comparisonDetail.Products.Select(item => item.Key))}");
    var inputProduct = comparisonDetail.Products[3];
    Check(inputProduct.Offers.Select(item => (item.QuoteId, item.ProviderId, item.UnitPrice, item.Currency, item.Quantity, item.Unit, item.LineTotal)).SequenceEqual([
          (cheapQuote.Id, otherProvider.Id, 5m, "ARS", 10m, "l", 50m), (arsQuote.Id, provider.Id, 5.5m, "ARS", 10m, "l", 55m), (usdQuote.Id, provider.Id, 0.005m, "USD", 10m, "l", 0.05m)]) &&
          inputProduct.CheapestQuoteIdByCurrency.Count == 2 && inputProduct.CheapestQuoteIdByCurrency["ARS"] == cheapQuote.Id &&
          inputProduct.CheapestQuoteIdByCurrency["USD"] == usdQuote.Id, "cheapest quote per currency");
    Check(comparisonDetail.Products[2].CheapestQuoteIdByCurrency.Single() is { Key: "USD" } usd && usd.Value == usdQuote.Id &&
          comparisonDetail.Products[2].Offers.Single().LineTotal == 0.1111m, "product offered in one currency");
    // Same unit price: the earliest received quote wins.
    var tied = comparisons.AddQuote(comparison.Id, new QuoteDraft(lab.Id, new DateOnly(2026, 11, 14), "ARS", null, [new QuoteLineDraft(null, "Coadyuvante X", 5m, "l", 3.3333m)]));
    comparisonDetail = comparisons.Detail(comparison.Id)!;
    Check(comparisonDetail.Products[1] is { Key: "text:coadyuvante x" } tiedProduct && tiedProduct.Offers.Count == 2 && tiedProduct.CheapestQuoteIdByCurrency["ARS"] == arsQuote.Id &&
          comparisonDetail.Products[0].CheapestQuoteIdByCurrency["ARS"] == cheapQuote.Id, "price ties go to the earliest received quote");
    Check(comparisons.Detail(Guid.NewGuid()) is null, "missing comparison detail");

    providerState = ProviderState();
    Check(Rejected<DomainValidationException>(() => comparisons.Decide(comparison.Id, comparison.Revision, cheapQuote.Id, "  "), "decision without reason").Message ==
          "Reason is required", "reason message");
    Reject<DomainNotFoundException>(() => comparisons.Decide(comparison.Id, comparison.Revision, foreignQuote.Id, "Motivo"), "decision on a quote of another comparison");
    Reject<DomainNotFoundException>(() => comparisons.Decide(comparison.Id, comparison.Revision, Guid.NewGuid(), "Motivo"), "decision on a missing quote");
    Reject<DomainNotFoundException>(() => comparisons.Decide(Guid.NewGuid(), 1, cheapQuote.Id, "Motivo"), "decision on a missing comparison");
    Reject<DomainConflictException>(() => comparisons.Decide(comparison.Id, 0, cheapQuote.Id, "Motivo"), "stale decision");
    Check(ProviderState() == providerState, "rejected decisions changed stored rows");
    var decided = comparisons.Decide(comparison.Id, comparison.Revision, cheapQuote.Id, " Menor precio en pesos ");
    Check(decided is { Status: "decidida", DecisionReason: "Menor precio en pesos", Revision: 2 } && decided.ChosenQuoteId == cheapQuote.Id, "decision");
    providerState = ProviderState();
    foreach (var (action, label) in new (Action, string)[] {
        (() => comparisons.Update(comparison.Id, decided.Revision, "Nuevo título", new DateOnly(2026, 11, 10)), "update"),
        (() => comparisons.AddQuote(comparison.Id, quoteDraft), "new quote"),
        (() => comparisons.UpdateQuote(cheapQuote.Id, cheapQuote.Revision, quoteDraft), "quote edit"),
        (() => comparisons.Decide(comparison.Id, decided.Revision, arsQuote.Id, "Otro motivo"), "second decision") })
        Check(Rejected<DomainStateException>(action, $"decided comparison {label}").Message == "Comparison is not open", $"not open message on {label}");
    Check(Rejected<DomainStateException>(() => comparisons.Reopen(otherComparison.Id, otherComparison.Revision), "reopen an open comparison").Message ==
          "Comparison is not decided", "reopen message");
    Reject<DomainConflictException>(() => comparisons.Reopen(comparison.Id, 1), "stale reopen");
    Reject<DomainNotFoundException>(() => comparisons.Reopen(Guid.NewGuid(), 1), "reopen a missing comparison");
    Check(ProviderState() == providerState, "rejected edits of a decided comparison changed stored rows");
    var reopened = comparisons.Reopen(comparison.Id, decided.Revision);
    Check(reopened is { Status: "abierta", DecisionReason: "Menor precio en pesos", Revision: 3 } && reopened.ChosenQuoteId == cheapQuote.Id,
          "reopen keeps the previous decision");
    var editedQuote = comparisons.UpdateQuote(cheapQuote.Id, cheapQuote.Revision, quoteDraft with { ProviderId = null,
        Lines = [new QuoteLineDraft(input.Id, " Producto de prueba a granel ", 20m, "kg", 4m)] });
    Check(editedQuote is { Revision: 2, Currency: "ARS", Notes: null, Total: 80m } && editedQuote.ProviderId == otherProvider.Id &&
          editedQuote.ReceivedOn == new DateOnly(2026, 11, 12) && editedQuote.Lines is [{ Position: 1, Unit: "kg", ProductText: "Producto de prueba a granel" }],
          "quote edit after reopening replaces lines and keeps an omitted provider");
    var renamedComparison = comparisons.Update(comparison.Id, reopened.Revision, " Herbicidas ", new DateOnly(2026, 11, 9));
    Check(renamedComparison is { Title: "Herbicidas", Status: "abierta", Revision: 4 } && renamedComparison.RequestedOn == new DateOnly(2026, 11, 9), "comparison edit after reopening");
    providerState = ProviderState();
    Reject<DomainConflictException>(() => comparisons.UpdateQuote(cheapQuote.Id, cheapQuote.Revision, quoteDraft), "stale quote");
    Reject<DomainNotFoundException>(() => comparisons.UpdateQuote(Guid.NewGuid(), 1, quoteDraft), "missing quote");
    Reject<DomainNotFoundException>(() => comparisons.UpdateQuote(cheapQuote.Id, editedQuote.Revision, quoteDraft with { ProviderId = Guid.NewGuid() }), "quote moved to a missing provider");
    Reject<DomainValidationException>(() => comparisons.UpdateQuote(cheapQuote.Id, editedQuote.Revision, quoteDraft with { Lines = [new QuoteLineDraft(null, null, 1m, "l", 1m)] }),
        "quote edit with a line without product");
    Reject<DomainConflictException>(() => comparisons.Update(comparison.Id, reopened.Revision, "Stale", new DateOnly(2026, 11, 9)), "stale comparison");
    Reject<DomainNotFoundException>(() => comparisons.Update(Guid.NewGuid(), 1, "Ausente", new DateOnly(2026, 11, 9)), "missing comparison");
    Reject<DomainValidationException>(() => comparisons.Update(comparison.Id, renamedComparison.Revision, " ", new DateOnly(2026, 11, 9)), "blank title update");
    Check(ProviderState() == providerState, "rejected quote and comparison edits changed stored rows");
    var redecided = comparisons.Decide(comparison.Id, renamedComparison.Revision, arsQuote.Id, "Mejor servicio técnico");
    Check(redecided is { Status: "decidida", DecisionReason: "Mejor servicio técnico", Revision: 5 } && redecided.ChosenQuoteId == arsQuote.Id, "a new decision replaces the previous one");
    Check(comparisons.List(client.Id).Select(item => item.Id).SequenceEqual([comparison.Id, otherComparison.Id]) &&
          comparisons.List(null, " DECIDIDA ").SequenceEqual([redecided]) && comparisons.List(client.Id, "abierta").Select(item => item.Id).SequenceEqual([otherComparison.Id]) &&
          comparisons.List(Guid.NewGuid()).Count == 0 && comparisons.List().Count == 2, "comparisons filter by client and status");
    Check(Rejected<DomainValidationException>(() => comparisons.List(null, "cerrada"), "invalid status filter").Message == "Status must be one of: abierta, decidida",
          "status filter message");
    RejectSql($"UPDATE quote_comparisons SET status='decidida', chosen_quote_id=NULL, decision_reason=NULL WHERE id='{otherComparison.Id}'", "decided comparison without a choice");
    RejectSql($"UPDATE quote_comparisons SET decision_reason=NULL WHERE id='{comparison.Id}'", "choice without reason");
    RejectSql($"INSERT INTO quote_lines(id,quote_id,position,quantity,unit,unit_price) VALUES (gen_random_uuid(),'{arsQuote.Id}',9,1,'l',1)", "line without input or product");
    RejectSql($"INSERT INTO quote_lines(id,quote_id,position,product_text,quantity,unit,unit_price) VALUES (gen_random_uuid(),'{arsQuote.Id}',9,'P',0,'l',1)", "line quantity check");
    using (var connection = new NpgsqlConnection(builder.ConnectionString))
    {
        connection.Open();
        using var foreignChoice = new NpgsqlCommand($"UPDATE quote_comparisons SET chosen_quote_id='{foreignQuote.Id}' WHERE id='{comparison.Id}'", connection);
        try { foreignChoice.ExecuteNonQuery(); throw new Exception("A quote of another comparison was chosen"); }
        catch (PostgresException error) when (error.SqlState == PostgresErrorCodes.ForeignKeyViolation) { }
    }
    Check(tied.Total == 16.6665m, "tied quote total");

    // 012: soil analyses per plot and campaign with their results, and seed analyses per client, crop and variety.
    string AnalysisStateOf(string connectionString)
    {
        using var connection = new NpgsqlConnection(connectionString);
        connection.Open();
        using var command = new NpgsqlCommand("""
            SELECT concat_ws('|',
              (SELECT coalesce(string_agg(to_jsonb(a)::text, ',' ORDER BY a.id), '') FROM soil_analyses a),
              (SELECT coalesce(string_agg(to_jsonb(r)::text, ',' ORDER BY r.id), '') FROM soil_analysis_results r),
              (SELECT coalesce(string_agg(to_jsonb(s)::text, ',' ORDER BY s.id), '') FROM seed_analyses s))
            """, connection);
        return (string)command.ExecuteScalar()!;
    }
    string AnalysisState() => AnalysisStateOf(builder.ConnectionString);
    var soil = new SoilAnalysisService(new PostgresSoilAnalysisRepository(builder.ConnectionString));
    var seeds = new SeedAnalysisService(new PostgresSeedAnalysisRepository(builder.ConnectionString));
    var soilLab = providers.Create(new ProviderDraft("Laboratorio de suelos", "laboratorio_suelos", null, null, null, null, null));
    var earlierCampaign = campaigns.Create("2025-26");
    var soilDraft = new SoilAnalysisDraft(campaign.Id, new DateOnly(2026, 9, 1), new DateOnly(2026, 9, 10), soilLab.Id, " Promedio ", "  ",
        " https://maps.example.test/lote.kml ", null,
        [new SoilResultDraft(" pH ", 6.2m, "  ", " 0-20 cm ", null), new SoilResultDraft("Fósforo extractable (P Bray)", 12.5m, "ppm", "0-20 cm", null)]);
    var stationsDraft = soilDraft with { SamplingMethod = "ESTACIONES", SamplingDetail = "Tres estaciones georreferenciadas",
        Results = [new SoilResultDraft("Materia orgánica", 2.8m, "%", null, "E1"), new SoilResultDraft("Materia orgánica", 3.1m, "%", null, " E2 ")] };
    var analysisState = AnalysisState();
    void SoilRejected(SoilAnalysisDraft draft, string message, string label) =>
        Check(Rejected<DomainValidationException>(() => soil.Create(plot.Id, draft), label).Message == message, $"{label} message");
    SoilRejected(soilDraft with { SampledOn = null }, "Sampled on is required", "soil analysis without sampling date");
    SoilRejected(soilDraft with { CampaignId = null }, "Campaign is required", "soil analysis without campaign");
    foreach (var method in new[] { null, " ", "lote", "estacion" })
        SoilRejected(soilDraft with { SamplingMethod = method }, "Sampling method must be promedio or estaciones", $"sampling method {method}");
    foreach (var mapLink in new[] { "https://maps.example.test/a b.kml", new string('m', 301) })
        SoilRejected(soilDraft with { MapLink = mapLink }, "Map link must be a single address without spaces", "invalid map link");
    SoilRejected(soilDraft with { Results = [] }, "At least one result is required", "soil analysis without results");
    SoilRejected(soilDraft with { Results = null }, "At least one result is required", "soil analysis with absent results");
    SoilRejected(soilDraft with { Results = [new SoilResultDraft(" ", 1m, null, null, null)] }, "Parameter is required", "result without parameter");
    SoilRejected(soilDraft with { Results = [new SoilResultDraft("pH", null, null, null, null)] }, "Value is required", "result without value");
    foreach (var value in new[] { 0.00001m, 10000000000m, -10000000000m })
        SoilRejected(soilDraft with { Results = [new SoilResultDraft("pH", value, null, null, null)] }, "Value must fit numeric(14,4)", $"result value {value}");
    SoilRejected(soilDraft with { Results = [new SoilResultDraft(new string('p', 101), 1m, null, null, null)] }, "Parameter must be at most 100 characters", "long parameter");
    SoilRejected(soilDraft with { Results = [new SoilResultDraft("pH", 1m, new string('u', 31), null, null)] }, "Unit must be at most 30 characters", "long unit");
    SoilRejected(soilDraft with { Results = [new SoilResultDraft("pH", 1m, null, new string('d', 31), null)] }, "Depth must be at most 30 characters", "long depth");
    SoilRejected(soilDraft with { Results = [new SoilResultDraft("pH", 1m, null, null, new string('s', 61))] }, "Station must be at most 60 characters", "long station");
    SoilRejected(stationsDraft with { Results = [new SoilResultDraft("pH", 6m, null, null, "E1"), new SoilResultDraft("pH", 6.1m, null, null, " ")] },
        "Each result needs a station when sampling by stations", "station missing on one result");
    SoilRejected(soilDraft with { LaboratoryId = changedLab.Id }, "Laboratory must be a soil laboratory", "seed laboratory on a soil analysis");
    SoilRejected(soilDraft with { LaboratoryId = provider.Id }, "Laboratory must be a soil laboratory", "input supplier on a soil analysis");
    Reject<DomainNotFoundException>(() => soil.Create(plot.Id, soilDraft with { LaboratoryId = Guid.NewGuid() }), "soil analysis with a missing laboratory");
    Reject<DomainNotFoundException>(() => soil.Create(Guid.NewGuid(), soilDraft), "soil analysis of a missing plot");
    Reject<DomainNotFoundException>(() => soil.Create(plot.Id, soilDraft with { CampaignId = Guid.NewGuid() }), "soil analysis of a missing campaign");
    Check(AnalysisState() == analysisState, "rejected soil analysis creates changed stored rows");
    var soilAnalysis = soil.Create(plot.Id, soilDraft);
    Check(soilAnalysis is { SamplingMethod: "promedio", SamplingDetail: null, MapLink: "https://maps.example.test/lote.kml", Notes: null, Revision: 1 } &&
          soilAnalysis.PlotId == plot.Id && soilAnalysis.CampaignId == campaign.Id && soilAnalysis.LaboratoryId == soilLab.Id &&
          soilAnalysis.SampledOn == new DateOnly(2026, 9, 1) && soilAnalysis.AnalyzedOn == new DateOnly(2026, 9, 10) &&
          soilAnalysis.Results is [{ Position: 1, Parameter: "pH", Value: 6.2m, Unit: null, Depth: "0-20 cm", Station: null },
              { Position: 2, Parameter: "Fósforo extractable (P Bray)", Value: 12.5m, Unit: "ppm", Station: null }], "soil analysis creation with a blank unit stored as absent");
    var stored = soil.Get(soilAnalysis.Id)!;
    Check(stored with { Results = soilAnalysis.Results } == soilAnalysis && stored.Results.SequenceEqual(soilAnalysis.Results) && soil.Get(Guid.NewGuid()) is null,
          "soil analysis read");
    var stationAnalysis = soil.Create(plot.Id, stationsDraft with { CampaignId = earlierCampaign.Id, SampledOn = new DateOnly(2025, 9, 1), AnalyzedOn = null, LaboratoryId = null });
    Check(stationAnalysis is { SamplingMethod: "estaciones", SamplingDetail: "Tres estaciones georreferenciadas", LaboratoryId: null, AnalyzedOn: null } &&
          stationAnalysis.Results is [{ Station: "E1", Unit: "%", Depth: null }, { Station: "E2", Value: 3.1m }], "soil analysis by stations");
    var sameDayAnalysis = soil.Create(plot.Id, soilDraft with { AnalyzedOn = new DateOnly(2026, 9, 5), Results = [new SoilResultDraft("Zinc", 0m, "ppm", null, null)] });
    var otherPlotAnalysis = soil.Create(codedPlot.Id, soilDraft with { Results = [new SoilResultDraft("Boro", -0.5m, null, null, null)] });
    Check(otherPlotAnalysis.Results is [{ Value: -0.5m }], "negative result value");
    Check(soil.List(plot.Id).Select(item => item.Id).SequenceEqual([soilAnalysis.Id, sameDayAnalysis.Id, stationAnalysis.Id]) &&
          soil.List(plot.Id).Select(item => item.Results.Count).SequenceEqual([2, 1, 2]) && soil.List(plot.Id)[2].Results[1].Station == "E2" &&
          soil.List(codedPlot.Id).Select(item => item.Id).SequenceEqual([otherPlotAnalysis.Id]) && soil.List().Count == 4 && soil.List(Guid.NewGuid()).Count == 0,
          "soil analyses list newest first across campaigns with their results");
    analysisState = AnalysisState();
    Reject<DomainConflictException>(() => soil.Update(soilAnalysis.Id, 0, stationsDraft), "stale soil analysis");
    Reject<DomainNotFoundException>(() => soil.Update(Guid.NewGuid(), 1, stationsDraft), "missing soil analysis");
    Check(Rejected<DomainValidationException>(() => soil.Update(soilAnalysis.Id, 1, stationsDraft with { Results = [new SoilResultDraft("pH", 6m, null, null, null)] }),
          "update without station").Message == "Each result needs a station when sampling by stations", "station update message");
    Check(Rejected<DomainValidationException>(() => soil.Update(soilAnalysis.Id, 1, stationsDraft with { LaboratoryId = changedLab.Id }), "update to a seed laboratory").Message ==
          "Laboratory must be a soil laboratory", "laboratory update message");
    Check(Rejected<DomainValidationException>(() => soil.Update(soilAnalysis.Id, 1, stationsDraft with { Results = [] }), "update without results").Message ==
          "At least one result is required", "results update message");
    Reject<DomainNotFoundException>(() => soil.Update(soilAnalysis.Id, 1, stationsDraft with { CampaignId = Guid.NewGuid() }), "update to a missing campaign");
    Reject<DomainNotFoundException>(() => soil.Update(soilAnalysis.Id, 1, stationsDraft with { LaboratoryId = Guid.NewGuid() }), "update to a missing laboratory");
    Check(AnalysisState() == analysisState, "rejected soil analysis updates changed stored rows and results");
    var replacedAnalysis = soil.Update(soilAnalysis.Id, 1, stationsDraft with { CampaignId = earlierCampaign.Id, LaboratoryId = null, MapLink = null, Notes = " Nota ",
        Results = [new SoilResultDraft("Nitratos (N-NO3)", 18m, "ppm", "0-60 cm", "E3")] });
    Check(replacedAnalysis is { SamplingMethod: "estaciones", LaboratoryId: null, MapLink: null, Notes: "Nota", Revision: 2 } && replacedAnalysis.PlotId == plot.Id &&
          replacedAnalysis.CampaignId == earlierCampaign.Id && replacedAnalysis.Results is [{ Position: 1, Parameter: "Nitratos (N-NO3)", Station: "E3", Depth: "0-60 cm" }] &&
          replacedAnalysis.Results[0].Id != soilAnalysis.Results[0].Id && soil.Get(soilAnalysis.Id)!.Results.SequenceEqual(replacedAnalysis.Results),
          "soil analysis update replaces the header and its results and keeps the plot");
    using (var connection = new NpgsqlConnection(builder.ConnectionString))
    {
        connection.Open();
        using var count = new NpgsqlCommand("SELECT count(*) FROM soil_analysis_results", connection);
        Check((long)count.ExecuteScalar()! == 5, "replaced results removed");
    }
    RejectSql($"UPDATE soil_analyses SET sampling_method = 'lote' WHERE id = '{soilAnalysis.Id}'", "sampling method check");
    RejectSql($"UPDATE soil_analyses SET map_link = 'a b' WHERE id = '{soilAnalysis.Id}'", "map link check");
    RejectSql($"UPDATE soil_analyses SET sampling_detail = ' ' WHERE id = '{soilAnalysis.Id}'", "sampling detail blank check");
    RejectSql($"UPDATE soil_analysis_results SET parameter = repeat('p', 101) WHERE analysis_id = '{soilAnalysis.Id}'", "parameter length check");
    RejectSql($"UPDATE soil_analysis_results SET unit = ' ' WHERE analysis_id = '{soilAnalysis.Id}'", "unit blank check");
    RejectSql($"UPDATE soil_analysis_results SET station = repeat('s', 61) WHERE analysis_id = '{soilAnalysis.Id}'", "station length check");

    var seedDraft = new SeedAnalysisDraft(client.Id, crop.Id, " Variedad ficticia ", campaign.Id, new DateOnly(2026, 8, 1), changedLab.Id, 152.3456m,
        90m, 5m, 3m, 2m, 85.5m, 7m, 5m, 2.5m, 80m, "  ");
    analysisState = AnalysisState();
    void SeedRejected(SeedAnalysisDraft draft, string message, string label) =>
        Check(Rejected<DomainValidationException>(() => seeds.Create(draft), label).Message == message, $"{label} message");
    SeedRejected(seedDraft with { ClientId = null }, "Client is required", "seed analysis without client");
    SeedRejected(seedDraft with { CropId = null }, "Crop is required", "seed analysis without crop");
    SeedRejected(seedDraft with { AnalyzedOn = null }, "Analyzed on is required", "seed analysis without date");
    foreach (var weight in new[] { 0m, -1m, 0.00001m, 1000000m })
        SeedRejected(seedDraft with { ThousandSeedWeightG = weight }, "Thousand seed weight must be positive and fit numeric(10,4)", $"thousand seed weight {weight}");
    SeedAnalysisDraft[] outOfRange = [seedDraft with { GerminationTreatedPct = 100.01m }, seedDraft with { AbnormalTreatedPct = -0.01m }, seedDraft with { DeadTreatedPct = 101m },
        seedDraft with { HardTreatedPct = -1m }, seedDraft with { GerminationUntreatedPct = 100.5m }, seedDraft with { AbnormalUntreatedPct = -2m },
        seedDraft with { DeadUntreatedPct = 200m }, seedDraft with { HardUntreatedPct = -0.5m }, seedDraft with { VigorPct = 100.01m }];
    foreach (var draft in outOfRange) SeedRejected(draft, "Percentages must be between 0 and 100", "percentage out of range");
    SeedRejected(seedDraft with { VigorPct = 33.333m }, "Percentages must have at most two decimals", "percentage with three decimals");
    SeedRejected(seedDraft with { HardTreatedPct = 2.01m }, "Seed fractions add up to more than 100", "treated fractions over 100");
    SeedRejected(seedDraft with { GerminationUntreatedPct = 95m, AbnormalUntreatedPct = null, DeadUntreatedPct = 5.01m, HardUntreatedPct = null },
        "Seed fractions add up to more than 100", "untreated present fractions over 100");
    SeedRejected(seedDraft with { LaboratoryId = soilLab.Id }, "Laboratory must be a seed laboratory", "soil laboratory on a seed analysis");
    SeedRejected(seedDraft with { LaboratoryId = provider.Id }, "Laboratory must be a seed laboratory", "input supplier on a seed analysis");
    Reject<DomainNotFoundException>(() => seeds.Create(seedDraft with { LaboratoryId = Guid.NewGuid() }), "seed analysis with a missing laboratory");
    Reject<DomainNotFoundException>(() => seeds.Create(seedDraft with { ClientId = Guid.NewGuid() }), "seed analysis of a missing client");
    Reject<DomainNotFoundException>(() => seeds.Create(seedDraft with { CropId = Guid.NewGuid() }), "seed analysis of a missing crop");
    Reject<DomainNotFoundException>(() => seeds.Create(seedDraft with { CampaignId = Guid.NewGuid() }), "seed analysis of a missing campaign");
    Check(AnalysisState() == analysisState, "rejected seed analysis creates changed stored rows");
    var seedAnalysis = seeds.Create(seedDraft);
    Check(seedAnalysis is { Variety: "Variedad ficticia", ThousandSeedWeightG: 152.3456m, GerminationTreatedPct: 90m, AbnormalTreatedPct: 5m, DeadTreatedPct: 3m,
          HardTreatedPct: 2m, GerminationUntreatedPct: 85.5m, AbnormalUntreatedPct: 7m, DeadUntreatedPct: 5m, HardUntreatedPct: 2.5m, VigorPct: 80m, Notes: null, Revision: 1 } &&
          seedAnalysis.ClientId == client.Id && seedAnalysis.CropId == crop.Id && seedAnalysis.CampaignId == campaign.Id && seedAnalysis.LaboratoryId == changedLab.Id &&
          seedAnalysis.AnalyzedOn == new DateOnly(2026, 8, 1) && seeds.Get(seedAnalysis.Id) == seedAnalysis && seeds.Get(Guid.NewGuid()) is null,
          "seed analysis creation with fractions adding up to exactly 100");
    var otherSeedCrop = crops.Create("Cultivo de semilla");
    var emptySeed = seeds.Create(new SeedAnalysisDraft(client.Id, otherSeedCrop.Id, null, null,
        new DateOnly(2026, 8, 15), null, null, null, null, null, null, null, null, null, null, null, null));
    Check(emptySeed is { Variety: null, CampaignId: null, LaboratoryId: null, ThousandSeedWeightG: null, GerminationTreatedPct: null, VigorPct: null, Revision: 1 },
          "seed analysis without measured values");
    var fullClientSeed = seeds.Create(seedDraft with { ClientId = fullClient.Id, AnalyzedOn = new DateOnly(2026, 7, 1), VigorPct = 100m, GerminationTreatedPct = 0m });
    Check(seeds.List().Select(item => item.Id).SequenceEqual([emptySeed.Id, seedAnalysis.Id, fullClientSeed.Id]) &&
          seeds.List(client.Id).Select(item => item.Id).SequenceEqual([emptySeed.Id, seedAnalysis.Id]) &&
          seeds.List(null, crop.Id).Select(item => item.Id).SequenceEqual([seedAnalysis.Id, fullClientSeed.Id]) &&
          seeds.List(client.Id, crop.Id).Select(item => item.Id).SequenceEqual([seedAnalysis.Id]) && seeds.List(Guid.NewGuid()).Count == 0,
          "seed analyses filter by client and crop, newest first");
    analysisState = AnalysisState();
    Reject<DomainConflictException>(() => seeds.Update(seedAnalysis.Id, 0, seedDraft), "stale seed analysis");
    Reject<DomainNotFoundException>(() => seeds.Update(Guid.NewGuid(), 1, seedDraft), "missing seed analysis");
    Check(Rejected<DomainValidationException>(() => seeds.Update(seedAnalysis.Id, 1, seedDraft with { DeadTreatedPct = 3.5m }), "update over 100").Message ==
          "Seed fractions add up to more than 100", "fraction update message");
    Check(Rejected<DomainValidationException>(() => seeds.Update(seedAnalysis.Id, 1, seedDraft with { LaboratoryId = soilLab.Id }), "update to a soil laboratory").Message ==
          "Laboratory must be a seed laboratory", "seed laboratory update message");
    Reject<DomainNotFoundException>(() => seeds.Update(seedAnalysis.Id, 1, seedDraft with { CropId = Guid.NewGuid() }), "update to a missing crop");
    Check(AnalysisState() == analysisState, "rejected seed analysis updates changed stored rows");
    var changedSeed = seeds.Update(seedAnalysis.Id, 1, seedDraft with { Variety = null, CampaignId = null, LaboratoryId = null, ThousandSeedWeightG = null,
        GerminationTreatedPct = null, AbnormalTreatedPct = null, Notes = " Sin curasemilla repetido " });
    Check(changedSeed is { Variety: null, CampaignId: null, LaboratoryId: null, ThousandSeedWeightG: null, GerminationTreatedPct: null, AbnormalTreatedPct: null,
          DeadTreatedPct: 3m, Notes: "Sin curasemilla repetido", Revision: 2 } && seeds.Get(seedAnalysis.Id) == changedSeed, "seed analysis update replaces");
    RejectSql($"UPDATE seed_analyses SET vigor_pct = 100.5 WHERE id = '{seedAnalysis.Id}'", "vigor range check");
    RejectSql($"UPDATE seed_analyses SET germination_untreated_pct = 90, dead_untreated_pct = 20 WHERE id = '{seedAnalysis.Id}'", "untreated fraction sum check");
    RejectSql($"UPDATE seed_analyses SET germination_treated_pct = 99, hard_treated_pct = 2 WHERE id = '{seedAnalysis.Id}'", "treated fraction sum check");
    RejectSql($"UPDATE seed_analyses SET thousand_seed_weight_g = 0 WHERE id = '{seedAnalysis.Id}'", "thousand seed weight check");
    RejectSql($"UPDATE seed_analyses SET variety = ' ' WHERE id = '{seedAnalysis.Id}'", "variety blank check");

    // 013: company staff; a work order's responsible is an active engineer whose full name the order keeps as a snapshot.
    string StaffStateOf(string connectionString)
    {
        using var connection = new NpgsqlConnection(connectionString);
        connection.Open();
        using var command = new NpgsqlCommand("SELECT coalesce(string_agg(to_jsonb(s)::text, ',' ORDER BY s.id), '') FROM staff s", connection);
        return (string)command.ExecuteScalar()!;
    }
    string StaffState() => StaffStateOf(builder.ConnectionString) + "|" + WorkOrderState();
    var staff = new StaffCatalog(new PostgresStaffRepository(builder.ConnectionString));
    const string staffRoleError = "Role must be one of: ingeniero, administrativo, otro";
    var engineerDraft = new StaffDraft(" Ingeniera Ejemplo ", " Ingeniera agrónoma ", " Ingeniero ", " MP 0000 ", " ingeniera@example.test ", " 0000 000000 ",
        true, "  ");
    Check(staff.List().Count == 0, "staff is not seeded");
    var staffState = StaffState();
    foreach (var name in new[] { null, "", " \t " })
        Check(Rejected<DomainValidationException>(() => staff.Create(engineerDraft with { FullName = name }), $"blank full name '{name}'").Message ==
              "Full name is required", "blank full name message");
    Check(Rejected<DomainValidationException>(() => staff.Create(engineerDraft with { FullName = new string('n', 201) }), "full name over 200").Message ==
          "Full name must be at most 200 characters", "full name length message");
    foreach (var role in new[] { null, " ", "ingeniera", "jefe" })
        Check(Rejected<DomainValidationException>(() => staff.Create(engineerDraft with { Role = role }), $"invalid role '{role}'").Message == staffRoleError, "role message");
    Check(Rejected<DomainValidationException>(() => staff.Create(engineerDraft with { Title = new string('t', 101) }), "title over 100").Message ==
          "Title must be at most 100 characters", "title length message");
    Check(Rejected<DomainValidationException>(() => staff.Create(engineerDraft with { LicenseNumber = new string('m', 51) }), "license over 50").Message ==
          "License number must be at most 50 characters", "license length message");
    Check(Rejected<DomainValidationException>(() => staff.Create(engineerDraft with { Email = "sin-arroba" }), "invalid staff email").Message ==
          "Invalid email", "staff email message");
    Check(StaffState() == staffState && staff.List().Count == 0, "rejected staff creates changed stored rows");
    var engineer = staff.Create(engineerDraft);
    Check(engineer is { FullName: "Ingeniera Ejemplo", Title: "Ingeniera agrónoma", Role: "ingeniero", LicenseNumber: "MP 0000", Email: "ingeniera@example.test",
          Phone: "0000 000000", Active: true, Notes: null, Revision: 1 } && staff.Get(engineer.Id) == engineer, "staff member stored trimmed");
    var clerk = staff.Create(new StaffDraft("Administrativo Ejemplo", null, "administrativo", null, null, null));
    var retired = staff.Create(new StaffDraft("Ingeniero Inactivo", null, "ingeniero", null, null, null, false, "Nota ficticia"));
    var longest = staff.Create(new StaffDraft(new string('n', 200), new string('t', 100), "OTRO", new string('m', 50), null, " "));
    Check(clerk is { Title: null, LicenseNumber: null, Email: null, Phone: null, Active: true, Notes: null, Revision: 1 } &&
          retired is { Active: false, Notes: "Nota ficticia" } && longest is { Role: "otro", Phone: null, Active: true } && longest.FullName.Length == 200,
          "active by default, optional values absent, limits inclusive");
    staffState = StaffState();
    Check(Rejected<DomainDuplicateException>(() => staff.Create(engineerDraft with { FullName = " INGENIERA ejemplo ", Role = "otro" }), "duplicate staff name").Message ==
          "Duplicate name", "duplicate staff name message");
    Check(StaffState() == staffState, "rejected duplicate staff changed stored rows");
    Check(staff.Get(Guid.NewGuid()) is null, "unknown staff member");
    Guid[] StaffIds(string? role = null, bool? active = null) => staff.List(role, active).Select(item => item.Id).ToArray();
    Check(StaffIds().SequenceEqual([clerk.Id, engineer.Id, retired.Id, longest.Id]) && StaffIds("ingeniero").SequenceEqual([engineer.Id, retired.Id]) &&
          StaffIds(" Administrativo ").SequenceEqual([clerk.Id]) && StaffIds(active: false).SequenceEqual([retired.Id]) &&
          StaffIds("ingeniero", true).SequenceEqual([engineer.Id]) && StaffIds("  ").Length == 4 && StaffIds("otro", false).Length == 0, "staff filtered by role and active");
    Check(Rejected<DomainValidationException>(() => staff.List("jefe"), "invalid role filter").Message == staffRoleError, "invalid role filter message");
    Check(Rejected<DomainValidationException>(() => staff.Update(clerk.Id, clerk.Revision, new StaffDraft(" ", null, "administrativo", null, null, null)), "blank update")
          .Message == "Full name is required", "blank update message");
    Check(Rejected<DomainValidationException>(() => staff.Update(clerk.Id, clerk.Revision, new StaffDraft("Administrativo Ejemplo", null, "jefe", null, null, null)), "role update")
          .Message == staffRoleError, "role update message");
    Check(Rejected<DomainDuplicateException>(() => staff.Update(clerk.Id, clerk.Revision, new StaffDraft("ingeniera ejemplo", null, "administrativo", null, null, null)),
          "duplicate update").Message == "Duplicate name", "duplicate update message");
    Check(Rejected<DomainConflictException>(() => staff.Update(clerk.Id, clerk.Revision + 1, new StaffDraft("Otro nombre", null, "administrativo", null, null, null)),
          "stale staff update").Message == "Stale revision", "stale staff message");
    Reject<DomainNotFoundException>(() => staff.Update(Guid.NewGuid(), 1, new StaffDraft("Otro nombre", null, "otro", null, null, null)), "missing staff update");
    Check(StaffState() == staffState, "rejected staff updates changed stored rows");
    var clerkChanged = staff.Update(clerk.Id, clerk.Revision, new StaffDraft(" Administrativa Ejemplo ", "Administración", "administrativo", null, "adm@example.test", "0000 1111"));
    Check(clerkChanged is { FullName: "Administrativa Ejemplo", Title: "Administración", Email: "adm@example.test", Phone: "0000 1111", Active: true, Revision: 2 } &&
          staff.Get(clerk.Id) == clerkChanged, "staff update replaces every value");
    RejectSql("UPDATE staff SET role = 'jefe'", "staff role check");
    RejectSql("UPDATE staff SET full_name = ' '", "staff full name check");
    RejectSql("UPDATE staff SET email = 'sin-arroba'", "staff email check");
    RejectSql($"UPDATE staff SET license_number = '{new string('m', 51)}'", "staff license length check");

    // A missing staff member is not found; an inactive one or another role is rejected; nothing changes, the next number included.
    staffState = StaffState();
    var nextBeforeStaff = NextNumber(firm.Id);
    Reject<DomainNotFoundException>(() => workOrders.Create(firm.Id, orderDraft with { ResponsibleStaffId = Guid.NewGuid() }), "missing responsible");
    foreach (var (member, label) in new[] { (retired, "inactive engineer"), (clerkChanged, "administrative"), (longest, "other role") })
        Check(Rejected<DomainValidationException>(() => workOrders.Create(firm.Id, orderDraft with { ResponsibleStaffId = member.Id }), label).Message ==
              "Responsible must be an active engineer", $"{label} message");
    Check(StaffState() == staffState && NextNumber(firm.Id) == nextBeforeStaff, "rejected responsible changed stored rows or the next number");
    var staffOrder = workOrders.Create(firm.Id, orderDraft with { ResponsibleStaffId = engineer.Id, ResponsibleEngineer = " Texto libre " });
    Check(staffOrder is { ResponsibleEngineer: "Ingeniera Ejemplo" } && staffOrder.ResponsibleStaffId == engineer.Id &&
          workOrders.Get(staffOrder.Id) is { ResponsibleEngineer: "Ingeniera Ejemplo" } staffStored && staffStored.ResponsibleStaffId == engineer.Id &&
          workOrders.List().Single(item => item.Id == staffOrder.Id).ResponsibleStaffId == engineer.Id &&
          workOrders.List().Single(item => item.Id == crossOrder.Id).ResponsibleStaffId is null, "work order stores the staff id and the name snapshot");
    // Renaming the engineer keeps the snapshot; the document shows the engineer's current data.
    var renamedEngineer = staff.Update(engineer.Id, engineer.Revision, engineerDraft with { FullName = "Ingeniera Renombrada", Phone = "2222 222222" });
    var staffDocument = workOrders.Document(staffOrder.Id)!;
    Check(workOrders.Get(staffOrder.Id) is { ResponsibleEngineer: "Ingeniera Ejemplo" } && staffDocument.ResponsibleEngineer == "Ingeniera Ejemplo" &&
          staffDocument.Responsible == new WorkOrderDocumentResponsible("Ingeniera Renombrada", "Ingeniera agrónoma", "MP 0000", "2222 222222", "ingeniera@example.test"),
          "snapshot kept and document shows current staff data");
    Check(workOrders.Document(crossOrder.Id) is { ResponsibleEngineer: "Ingeniero ficticio", Responsible: null } &&
          workOrders.Get(crossOrder.Id) is { ResponsibleEngineer: "Ingeniero ficticio", ResponsibleStaffId: null }, "work order without staff keeps the free text");
    // Edit is a full replace: without a staff id the free text is stored again; an inactive engineer is rejected on edit too.
    staffState = StaffState();
    foreach (var (member, label) in new[] { (retired, "edit to inactive engineer"), (clerkChanged, "edit to administrative") })
        Check(Rejected<DomainValidationException>(() => workOrders.Update(staffOrder.Id, staffOrder.Revision, orderDraft with { ResponsibleStaffId = member.Id }), label)
              .Message == "Responsible must be an active engineer", $"{label} message");
    Reject<DomainNotFoundException>(() => workOrders.Update(staffOrder.Id, staffOrder.Revision, orderDraft with { ResponsibleStaffId = Guid.NewGuid() }), "edit to missing responsible");
    Check(StaffState() == staffState, "rejected responsible edits changed stored rows");
    var freeTextOrder = workOrders.Update(staffOrder.Id, staffOrder.Revision, orderDraft with { ResponsibleEngineer = " Responsable anterior " });
    Check(freeTextOrder is { ResponsibleEngineer: "Responsable anterior", ResponsibleStaffId: null, Revision: 2 } &&
          workOrders.Document(staffOrder.Id) is { ResponsibleEngineer: "Responsable anterior", Responsible: null }, "edit without staff stores the free text");
    var restaffed = workOrders.Update(staffOrder.Id, freeTextOrder.Revision, orderDraft with { ResponsibleStaffId = engineer.Id, ResponsibleEngineer = null });
    Check(restaffed is { ResponsibleEngineer: "Ingeniera Renombrada", Revision: 3 } && restaffed.ResponsibleStaffId == engineer.Id, "edit with staff takes the current name");
    // A later deactivation keeps the stored order and its document; a work order with staff always has the name snapshot.
    staff.Update(engineer.Id, renamedEngineer.Revision, engineerDraft with { FullName = "Ingeniera Renombrada", Active = false });
    Check(workOrders.Get(staffOrder.Id) is { ResponsibleEngineer: "Ingeniera Renombrada", Revision: 3 } &&
          workOrders.Document(staffOrder.Id)!.Responsible?.FullName == "Ingeniera Renombrada", "deactivation keeps issued orders");
    RejectSql($"UPDATE work_orders SET responsible_engineer = NULL WHERE id = '{staffOrder.Id}'", "staff order without name snapshot");

    // 014: preferences of the logged-in identity, keyed by its email in lower case; a missing row reads as the light default.
    string PreferenceStateOf(string connectionString)
    {
        using var connection = new NpgsqlConnection(connectionString);
        connection.Open();
        using var command = new NpgsqlCommand(
            "SELECT coalesce(string_agg(to_jsonb(p)::text, ',' ORDER BY p.identity_email), '') FROM user_preferences p", connection);
        return (string)command.ExecuteScalar()!;
    }
    string StoredIdentities()
    {
        using var connection = new NpgsqlConnection(builder.ConnectionString);
        connection.Open();
        using var command = new NpgsqlCommand(
            "SELECT coalesce(string_agg(identity_email || ':' || theme || ':' || revision, ',' ORDER BY identity_email), '') FROM user_preferences", connection);
        return (string)command.ExecuteScalar()!;
    }
    var preferences = new UserPreferenceService(new PostgresUserPreferenceRepository(builder.ConnectionString));
    const string themeError = "Theme must be light or dark";
    Check(preferences.Get("owner@example.test") == new UserPreferences("light", 0) && PreferenceStateOf(builder.ConnectionString) == "",
          "missing preferences read as light without writing");
    foreach (var theme in new[] { null, "", " ", "blue", "darkest", "light dark" })
        Check(Rejected<DomainValidationException>(() => preferences.Save("owner@example.test", 0, theme), $"invalid theme '{theme}'").Message == themeError,
              "theme message");
    Check(PreferenceStateOf(builder.ConnectionString) == "", "rejected theme created a row");
    var createdPreferences = preferences.Save(" Owner@Example.TEST ", 0, "dark");
    Check(createdPreferences == new UserPreferences("dark", 1) && preferences.Get("owner@example.test") == createdPreferences &&
          preferences.Get("OWNER@EXAMPLE.test") == createdPreferences && StoredIdentities() == "owner@example.test:dark:1", "preferences created under the lower-case email");
    var preferenceState = PreferenceStateOf(builder.ConnectionString);
    foreach (var theme in new[] { "blue", " " })
        Check(Rejected<DomainValidationException>(() => preferences.Save("owner@example.test", 1, theme), $"invalid theme update '{theme}'").Message == themeError,
              "theme update message");
    foreach (var revision in new[] { 0L, 2L, -1L })
        Check(Rejected<DomainConflictException>(() => preferences.Save("OWNER@example.test", revision, "light"), $"stale preferences {revision}").Message ==
              "Stale revision", "stale preferences message");
    Check(Rejected<DomainConflictException>(() => preferences.Save("nobody@example.test", 1, "light"), "update without a row").Message == "Stale revision",
          "update without a row message");
    Check(Rejected<DomainValidationException>(() => preferences.Save(" ", 0, "light"), "blank identity").Message == "Identity email is required",
          "blank identity message");
    Check(PreferenceStateOf(builder.ConnectionString) == preferenceState && preferences.Get("nobody@example.test") == new UserPreferences("light", 0),
          "rejected preference writes changed stored rows");
    var updatedPreferences = preferences.Save("OWNER@EXAMPLE.TEST", 1, " Light ");
    var otherPreferences = preferences.Save("Otra@Example.test", 0, "light");
    Check(updatedPreferences == new UserPreferences("light", 2) && preferences.Get("owner@example.test") == updatedPreferences &&
          otherPreferences == new UserPreferences("light", 1) && StoredIdentities() == "otra@example.test:light:1,owner@example.test:light:2",
          "revision-guarded update and independent identities");
    RejectSql("UPDATE user_preferences SET theme = 'blue'", "preference theme check");
    RejectSql("UPDATE user_preferences SET identity_email = 'Owner@example.test' WHERE identity_email = 'owner@example.test'", "lower-case identity check");
    RejectSql("UPDATE user_preferences SET revision = 0", "preference revision check");

    // From 018 the repositories read the active flag of master and catalog records. The chain below reads its earlier schemas
    // through them, so it adds that flag ahead of 018 (the same column, default true) to the tables that exist by then.
    string[] activeTables = ["clients", "commercial_firms", "fields", "plots", "inputs", "contractors", "labor_types", "stages", "crops", "campaigns",
        "providers", "provider_contacts", "recipes"];
    void AddActiveFlags(string connectionString)
    {
        using var connection = new NpgsqlConnection(connectionString);
        connection.Open();
        using var command = new NpgsqlCommand(string.Concat(activeTables.Select(table =>
            $"ALTER TABLE IF EXISTS {table} ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;")), connection);
        command.ExecuteNonQuery();
    }
    // 006 on a database that already holds rows in every earlier table, including a same-name labor.
    Migrate(seedBuilder.ConnectionString, previousMigrations);
    var keptLaborId = Guid.NewGuid();
    var discoLaborId = Guid.NewGuid();
    using (var connection = new NpgsqlConnection(seedBuilder.ConnectionString))
    {
        connection.Open();
        using var existing = new NpgsqlCommand($$"""
            INSERT INTO clients(id,name) VALUES ('{{client.Id}}','Client');
            INSERT INTO fields(id,client_id,name) VALUES ('{{field.Id}}','{{client.Id}}','Field');
            INSERT INTO plots(id,field_id,name,area_hectares) VALUES ('{{plot.Id}}','{{field.Id}}','Plot',1);
            INSERT INTO crops(id,name) VALUES ('{{keptCropId}}','TRIGO');
            INSERT INTO campaigns(id,name) VALUES ('{{campaign.Id}}','2026-27');
            INSERT INTO plot_campaign_areas(id,plot_id,campaign_id,area_hectares) VALUES ('{{plotArea.Id}}','{{plot.Id}}','{{campaign.Id}}',1);
            INSERT INTO labor_types(id,name) VALUES ('{{keptLaborId}}','siembra GRUESA'), ('{{discoLaborId}}','DISCO');
            INSERT INTO recipes(id,plot_id,campaign_id,labor_type_id,stage,target_use,responsible_engineer)
              VALUES ('{{recipe.Id}}','{{plot.Id}}','{{campaign.Id}}','{{keptLaborId}}','presiembra','Barbecho','Responsable');
            INSERT INTO recipe_lines(id,recipe_id,product_name,dose_value,dose_unit) VALUES ('{{recipeLine.Id}}','{{recipe.Id}}','Producto',1,'l/ha');
            INSERT INTO import_records(id,entity_type,entity_id,source_reference,raw_payload) VALUES ('{{Guid.NewGuid()}}','client','{{client.Id}}','fixture','{}');
            """, connection);
        existing.ExecuteNonQuery();
    }
    Migrate(seedBuilder.ConnectionString, "006_catalogs.sql");
    // Before 010 the repository cannot read labors, it selects the 010 columns; these rows carry no category or description.
    List<LaborType> LaborsBefore010()
    {
        using var connection = new NpgsqlConnection(seedBuilder.ConnectionString);
        connection.Open();
        using var command = new NpgsqlCommand("SELECT id,name,abbreviation,revision FROM labor_types ORDER BY name,id", connection);
        using var row = command.ExecuteReader();
        var labors = new List<LaborType>();
        while (row.Read()) labors.Add(new(row.GetGuid(0), row.GetString(1), row.IsDBNull(2) ? null : row.GetString(2), null, null, row.GetInt64(3)));
        return labors;
    }
    var existingLabors = LaborsBefore010();
    Check(existingLabors.Count == expectedLabors.Length &&
          existingLabors.Single(item => item.Id == keptLaborId) is { Name: "siembra GRUESA", Abbreviation: "SIEM-GRU" } &&
          existingLabors.Single(item => item.Id == discoLaborId) is { Name: "DISCO", Abbreviation: "DISCO" } &&
          expectedLabors.All(expected => existingLabors.Any(item => string.Equals(item.Name, expected.Name, StringComparison.OrdinalIgnoreCase) &&
              item.Abbreviation == expected.Abbreviation)), "seed kept same-name labors and filled abbreviations");
    using (var connection = new NpgsqlConnection(seedBuilder.ConnectionString))
    {
        connection.Open();
        using var rows = new NpgsqlCommand("""
            SELECT (SELECT count(*) FROM clients) + (SELECT count(*) FROM fields) + (SELECT count(*) FROM plots) + (SELECT count(*) FROM crops)
              + (SELECT count(*) FROM campaigns) + (SELECT count(*) FROM plot_campaign_areas) + (SELECT count(*) FROM recipes)
              + (SELECT count(*) FROM recipe_lines) + (SELECT count(*) FROM import_records)
            """, connection);
        Check((long)rows.ExecuteScalar()! == 9, "existing rows kept by 006");
        using var keep = new NpgsqlCommand($"UPDATE labor_types SET abbreviation = 'DSC' WHERE id = '{discoLaborId}'", connection);
        keep.ExecuteNonQuery();
    }
    var rerunBefore = SnapshotOf(seedBuilder.ConnectionString, withAttributes: false);
    Migrate(seedBuilder.ConnectionString, "006_catalogs.sql");
    Check(SnapshotOf(seedBuilder.ConnectionString, withAttributes: false) == rerunBefore, "rerunning 006 changed stored rows");

    // 007 on a database that already holds rows in every earlier table, including a same-name crop.
    using (var connection = new NpgsqlConnection(seedBuilder.ConnectionString))
    {
        connection.Open();
        using var existing = new NpgsqlCommand($"INSERT INTO inputs(id,commercial_name,unit) VALUES ('{Guid.NewGuid()}','Producto','l')", connection);
        existing.ExecuteNonQuery();
    }
    var earlierRows = SnapshotOf(seedBuilder.ConnectionString, withAttributes: false);
    Migrate(seedBuilder.ConnectionString, "007_attributes.sql");
    Check(SnapshotOf(seedBuilder.ConnectionString, withAttributes: false) == earlierRows, "007 changed rows stored by earlier migrations");
    AddActiveFlags(seedBuilder.ConnectionString);
    var existingOperations = new OperationsService(new PostgresOperationsRepository(seedBuilder.ConnectionString));
    var existingCrops = new CropCatalog(new PostgresCropRepository(seedBuilder.ConnectionString)).List();
    Check(existingOperations.GetClient(client.Id) is { TaxId: null, Producers: null, Email: null, Phone: null, Address: null } &&
          existingOperations.GetField(field.Id) is { Tenure: null, Locality: null } && existingOperations.GetPlot(plot.Id) is { Code: null },
          "007 leaves new attributes of existing rows absent");
    Check(existingCrops.Count == referenceCrops.Length && existingCrops.Single(item => item.Id == keptCropId) is { Name: "TRIGO", Revision: 1 } &&
          referenceCrops.All(name => existingCrops.Any(item => string.Equals(item.Name, name, StringComparison.OrdinalIgnoreCase))),
          "crop seed kept the same-name crop and added the rest");
    rerunBefore = SnapshotOf(seedBuilder.ConnectionString) + "|" + AttributeTablesOf(seedBuilder.ConnectionString);
    Migrate(seedBuilder.ConnectionString, "007_attributes.sql");
    Check(SnapshotOf(seedBuilder.ConnectionString) + "|" + AttributeTablesOf(seedBuilder.ConnectionString) == rerunBefore, "rerunning 007 changed stored rows");

    // 008 on a database that already holds rows in every earlier table, then rerun with a stored work order.
    var seedFirmId = Guid.NewGuid();
    using (var connection = new NpgsqlConnection(seedBuilder.ConnectionString))
    {
        connection.Open();
        using var existing = new NpgsqlCommand($"""
            INSERT INTO commercial_firms(id,client_id,name) VALUES ('{seedFirmId}','{client.Id}','Firma');
            INSERT INTO plot_crops(id,plot_id,campaign_id,crop_id,position,role) VALUES ('{Guid.NewGuid()}','{plot.Id}','{campaign.Id}','{keptCropId}',1,'renta');
            """, connection);
        existing.ExecuteNonQuery();
    }
    earlierRows = SnapshotOf(seedBuilder.ConnectionString) + "|" + AttributeTablesOf(seedBuilder.ConnectionString);
    Migrate(seedBuilder.ConnectionString, "008_work_orders.sql");
    Check(SnapshotOf(seedBuilder.ConnectionString) + "|" + AttributeTablesOf(seedBuilder.ConnectionString, withNextNumber: false) == earlierRows,
          "008 changed rows stored by earlier migrations");
    var seedFirm = new CommercialFirmCatalog(new PostgresCommercialFirmRepository(seedBuilder.ConnectionString)).List().Single();
    Check(seedFirm is { NextWorkOrderNumber: 1, Revision: 1 }, "008 starts existing firms at number 1");

    // 009 on clients with and without a firm: one firm per firmless client named like it, unless the name is taken.
    var firmlessClientId = Guid.NewGuid();
    var takenClientId = Guid.NewGuid();
    using (var connection = new NpgsqlConnection(seedBuilder.ConnectionString))
    {
        connection.Open();
        using var existing = new NpgsqlCommand($"INSERT INTO clients(id,name) VALUES ('{firmlessClientId}',' Cliente sin firma '), ('{takenClientId}','FIRMA')", connection);
        existing.ExecuteNonQuery();
    }
    string WorkOrderColumns()
    {
        using var connection = new NpgsqlConnection(seedBuilder.ConnectionString);
        connection.Open();
        using var command = new NpgsqlCommand(
            "SELECT string_agg(column_name, ',' ORDER BY column_name) FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'work_orders'", connection);
        return (string)command.ExecuteScalar()!;
    }
    Check(WorkOrderColumns().Split(',').Contains("field_id"), "008 schema has the single field");
    earlierRows = SnapshotOf(seedBuilder.ConnectionString);
    Migrate(seedBuilder.ConnectionString, "009_ot_across_fields.sql");
    var seedFirms = new CommercialFirmCatalog(new PostgresCommercialFirmRepository(seedBuilder.ConnectionString));
    Check(SnapshotOf(seedBuilder.ConnectionString) == earlierRows && !WorkOrderColumns().Split(',').Contains("field_id"), "009 keeps earlier rows and drops the single field");
    Check(seedFirms.List().Count == 2 && seedFirms.List(client.Id).Single() == seedFirm && seedFirms.List(takenClientId).Count == 0 &&
          seedFirms.List(firmlessClientId).Single() is { Name: "Cliente sin firma", TaxId: null, NextWorkOrderNumber: 1, Revision: 1 }, "009 firm backfill");
    // Read without the repository, which selects the 010 website column.
    Guid seedContractorId;
    using (var connection = new NpgsqlConnection(seedBuilder.ConnectionString))
    {
        connection.Open();
        using var command = new NpgsqlCommand("SELECT id FROM contractors", connection);
        seedContractorId = (Guid)command.ExecuteScalar()!;
    }
    // Written without the repository, which writes the 013 responsible staff column; as it does, the number comes from the firm.
    int seedOrderNumber;
    using (var connection = new NpgsqlConnection(seedBuilder.ConnectionString))
    {
        connection.Open();
        using var command = new NpgsqlCommand($"""
            WITH allocated AS (UPDATE commercial_firms SET next_work_order_number=next_work_order_number+1 WHERE id='{seedFirmId}'
              RETURNING next_work_order_number-1 AS number),
            inserted AS (INSERT INTO work_orders(id,firm_id,number,issued_on,labor_type_id,contractor_id)
              SELECT '{Guid.NewGuid()}','{seedFirmId}',number,'{issuedOn:yyyy-MM-dd}','{keptLaborId}','{seedContractorId}' FROM allocated RETURNING id,number),
            plotted AS (INSERT INTO work_order_plots(work_order_id,plot_id,area_hectares,worked_area_hectares)
              SELECT inserted.id,p.id,p.area_hectares,1 FROM inserted, plots p WHERE p.id='{plot.Id}')
            SELECT number FROM inserted
            """, connection);
        seedOrderNumber = (int)command.ExecuteScalar()!;
    }
    Check(seedOrderNumber == 1, "work order over migrated schema");
    rerunBefore = SnapshotOf(seedBuilder.ConnectionString) + "|" + AttributeTablesOf(seedBuilder.ConnectionString) + "|" + WorkOrderStateOf(seedBuilder.ConnectionString);
    Migrate(seedBuilder.ConnectionString, "008_work_orders.sql", "009_ot_across_fields.sql");
    Check(SnapshotOf(seedBuilder.ConnectionString) + "|" + AttributeTablesOf(seedBuilder.ConnectionString) + "|" + WorkOrderStateOf(seedBuilder.ConnectionString) == rerunBefore,
          "rerunning 008 and 009 changed stored rows");

    // 010 on a database with rows in every earlier table: a same-name reference labor, a user-edited crop and a taken new crop name.
    var cosechaLaborId = Guid.NewGuid();
    var takenCropId = Guid.NewGuid();
    using (var connection = new NpgsqlConnection(seedBuilder.ConnectionString))
    {
        connection.Open();
        using var existing = new NpgsqlCommand($"""
            INSERT INTO labor_types(id,name) VALUES ('{cosechaLaborId}','COSECHA');
            UPDATE crops SET revision = 2 WHERE name = 'Raigrás';
            INSERT INTO crops(id,name) VALUES ('{takenCropId}','POROTO MUNGO');
            """, connection);
        existing.ExecuteNonQuery();
    }
    // Every row 010 must not change, without its new columns; labors and crops are checked one by one below.
    string Untouched010()
    {
        using var connection = new NpgsqlConnection(seedBuilder.ConnectionString);
        connection.Open();
        using var command = new NpgsqlCommand("""
            SELECT concat_ws('|',
              (SELECT coalesce(string_agg(to_jsonb(c)::text, ',' ORDER BY c.id), '') FROM clients c),
              (SELECT coalesce(string_agg(to_jsonb(f)::text, ',' ORDER BY f.id), '') FROM fields f),
              (SELECT coalesce(string_agg(to_jsonb(p)::text, ',' ORDER BY p.id), '') FROM plots p),
              (SELECT coalesce(string_agg(to_jsonb(c)::text, ',' ORDER BY c.id), '') FROM campaigns c),
              (SELECT coalesce(string_agg(to_jsonb(a)::text, ',' ORDER BY a.id), '') FROM plot_campaign_areas a),
              (SELECT coalesce(string_agg(to_jsonb(r)::text, ',' ORDER BY r.id), '') FROM recipes r),
              (SELECT coalesce(string_agg(to_jsonb(rl)::text, ',' ORDER BY rl.id), '') FROM recipe_lines rl),
              (SELECT coalesce(string_agg(to_jsonb(s)::text, ',' ORDER BY s.id), '') FROM stages s),
              (SELECT coalesce(string_agg(to_jsonb(i)::text, ',' ORDER BY i.id), '') FROM inputs i),
              (SELECT coalesce(string_agg(to_jsonb(ir)::text, ',' ORDER BY ir.id), '') FROM import_records ir),
              (SELECT coalesce(string_agg(to_jsonb(f)::text, ',' ORDER BY f.id), '') FROM commercial_firms f),
              (SELECT coalesce(string_agg((to_jsonb(c) - 'website')::text, ',' ORDER BY c.id), '') FROM contractors c),
              (SELECT coalesce(string_agg((to_jsonb(pc) - '{grain_yield_kg_ha,forage_biomass_kg_ha}'::text[])::text, ',' ORDER BY pc.id), '') FROM plot_crops pc))
            """, connection);
        return (string)command.ExecuteScalar()! + "|" + WorkOrderStateOf(seedBuilder.ConnectionString);
    }
    string ConstraintsOf(string connectionString)
    {
        using var connection = new NpgsqlConnection(connectionString);
        connection.Open();
        using var command = new NpgsqlCommand("""
            SELECT string_agg(conrelid::regclass::text || ':' || conname || ':' || pg_get_constraintdef(oid), ',' ORDER BY conrelid::regclass::text, conname)
            FROM pg_constraint WHERE connamespace = current_schema()::regnamespace
            """, connection);
        return (string)command.ExecuteScalar()!;
    }
    var seedLabors = new LaborTypeCatalog(new PostgresLaborTypeRepository(seedBuilder.ConnectionString));
    var seedCrops = new CropCatalog(new PostgresCropRepository(seedBuilder.ConnectionString));
    var laborsBefore010 = LaborsBefore010();
    var untouched = Untouched010();
    Migrate(seedBuilder.ConnectionString, "010_reference_alignment.sql");
    Check(Untouched010() == untouched, "010 changed rows stored by earlier migrations");
    var labors010 = seedLabors.List();
    Check(laborsBefore010.Count == 15 && labors010.Count == 15 + referenceLabors.Length - 1 &&
          laborsBefore010.All(before => labors010.Single(item => item.Id == before.Id) is var after && after.Revision == before.Revision + 1 &&
              after.Name == before.Name && after.Abbreviation == before.Abbreviation),
          "010 adds the missing reference labors and revises each existing labor it fills");
    Check(labors010.Single(item => item.Id == keptLaborId) is { Name: "siembra GRUESA", Abbreviation: "SIEM-GRU", Category: "siembra", Description: null } &&
          labors010.Single(item => item.Id == discoLaborId) is { Name: "DISCO", Abbreviation: "DSC", Category: "labranza" } &&
          labors010.Single(item => item.Id == cosechaLaborId) is { Name: "COSECHA", Abbreviation: null, Category: "cosecha", Description: null, Revision: 2 } &&
          labors010.Single(item => item.Name == "Cosecha fina") is { Category: "cosecha", Description: "trigo, cebada, colza, etc." } &&
          expectedLabors.All(expected => labors010.Any(item => string.Equals(item.Name, expected.Name, StringComparison.OrdinalIgnoreCase) &&
              item.Category == expected.Category && item.Description == expected.Description)) &&
          referenceLabors.All(expected => labors010.Any(item => string.Equals(item.Name, expected.Name, StringComparison.OrdinalIgnoreCase) &&
              item.Category == expected.Category && item.Description == expected.Description)), "010 fills categories and keeps same-name labors");
    var crops010 = seedCrops.List();
    Check(crops010.Single(item => item.Name == "Pasturas puras de gramíneas").Revision == 2 &&
          crops010.Single(item => item.Name == "Pasturas puras de leguminosas").Revision == 2 &&
          !crops010.Any(item => item.Name is "Pastura de gramíneas" or "Pastura de leguminosas" or "Raygrass") &&
          crops010.Single(item => item.Name == "Raigrás").Revision == 2 && crops010.Single(item => item.Name == "Poroto mung").Revision == 1 &&
          crops010.Single(item => item.Id == takenCropId) is { Name: "POROTO MUNGO", Revision: 1 } &&
          crops010.Single(item => item.Id == keptCropId) is { Name: "TRIGO", Revision: 1 } && crops010.Count == referenceCrops.Length + 1,
          "010 renames only seeded crops at revision 1 whose new name is free");
    Check(new ContractorCatalog(new PostgresContractorRepository(seedBuilder.ConnectionString)).List().All(item => item.Website is null) &&
          new PlotCropService(new PostgresPlotCropRepository(seedBuilder.ConnectionString)).List().All(item => item is { GrainYieldKgHa: null, ForageBiomassKgHa: null }),
          "010 leaves the new attributes of existing rows absent");
    // A category or description the user set is kept by a rerun, which changes nothing at all.
    var userDisco = labors010.Single(item => item.Id == discoLaborId);
    seedLabors.Update(discoLaborId, userDisco.Revision, userDisco.Name, userDisco.Abbreviation, "siembra", "Descripción del usuario");
    seedLabors.Update(cosechaLaborId, 2, "COSECHA", null, "forrajes", null);
    var userFine = labors010.Single(item => item.Name == "Cosecha fina");
    seedLabors.Update(userFine.Id, userFine.Revision, userFine.Name, userFine.Abbreviation, "cosecha", "Descripción propia");
    rerunBefore = SnapshotOf(seedBuilder.ConnectionString) + "|" + AttributeTablesOf(seedBuilder.ConnectionString) + "|" +
        WorkOrderStateOf(seedBuilder.ConnectionString) + "|" + ConstraintsOf(seedBuilder.ConnectionString);
    Migrate(seedBuilder.ConnectionString, "010_reference_alignment.sql");
    Check(SnapshotOf(seedBuilder.ConnectionString) + "|" + AttributeTablesOf(seedBuilder.ConnectionString) + "|" +
          WorkOrderStateOf(seedBuilder.ConnectionString) + "|" + ConstraintsOf(seedBuilder.ConnectionString) == rerunBefore, "rerunning 010 changed stored rows or constraints");
    var rerunLabors = seedLabors.List();
    Check(rerunLabors.Count == labors010.Count && rerunLabors.Single(item => item.Id == discoLaborId) is { Category: "siembra", Description: "Descripción del usuario" } &&
          rerunLabors.Single(item => item.Id == cosechaLaborId) is { Category: "forrajes", Revision: 3 } &&
          rerunLabors.Single(item => item.Id == userFine.Id).Description == "Descripción propia", "user-set labor categories and descriptions kept");

    // 011 on a database with rows in every earlier table keeps them and their constraints; a rerun over its own rows changes nothing.
    string EarlierConstraintsOf(string connectionString)
    {
        using var connection = new NpgsqlConnection(connectionString);
        connection.Open();
        using var command = new NpgsqlCommand("""
            SELECT string_agg(conrelid::regclass::text || ':' || conname || ':' || pg_get_constraintdef(oid), ',' ORDER BY conrelid::regclass::text, conname)
            FROM pg_constraint WHERE connamespace = current_schema()::regnamespace
              AND conrelid::regclass::text NOT IN ('providers','provider_contacts','client_providers','provider_prices','quote_comparisons','quotes','quote_lines')
            """, connection);
        return (string)command.ExecuteScalar()!;
    }
    string EarlierStateOf(string connectionString) => SnapshotOf(connectionString) + "|" + AttributeTablesOf(connectionString) + "|" +
        WorkOrderStateOf(connectionString) + "|" + EarlierConstraintsOf(connectionString);
    var before011 = EarlierStateOf(seedBuilder.ConnectionString);
    Migrate(seedBuilder.ConnectionString, "011_providers_and_quotes.sql");
    Check(EarlierStateOf(seedBuilder.ConnectionString) == before011, "011 changed rows or constraints of earlier tables");
    AddActiveFlags(seedBuilder.ConnectionString);
    var seedProviders = new ProviderService(new PostgresProviderRepository(seedBuilder.ConnectionString));
    var seedComparisons = new QuoteComparisonService(new PostgresQuoteComparisonRepository(seedBuilder.ConnectionString));
    var seedInput = new InputCatalog(new PostgresInputRepository(seedBuilder.ConnectionString)).Create(new InputDraft("Producto 011", null, null, null, null, null, "l", null, null, null, false));
    var seedProvider = seedProviders.Create(new ProviderDraft("Proveedor 011", "insumos", null, null, null, null, null));
    seedProviders.CreateContact(seedProvider.Id, new ProviderContactDraft("Contacto 011", "ventas", null, null, null));
    seedProviders.Link(firmlessClientId, seedProvider.Id);
    seedProviders.CreatePrice(new ProviderPriceDraft(seedProvider.Id, seedInput.Id, 1m, "ARS", null, new DateOnly(2026, 11, 1), null));
    var seedComparison = seedComparisons.Create(firmlessClientId, "Comparación 011", new DateOnly(2026, 11, 1));
    var seedQuote = seedComparisons.AddQuote(seedComparison.Id, new QuoteDraft(seedProvider.Id, new DateOnly(2026, 11, 2), "USD", null,
        [new QuoteLineDraft(seedInput.Id, null, 1m, null, 2m), new QuoteLineDraft(null, "Producto libre", 1m, "kg", 0m)]));
    seedComparisons.Decide(seedComparison.Id, seedComparison.Revision, seedQuote.Id, "Motivo");
    rerunBefore = EarlierStateOf(seedBuilder.ConnectionString) + "|" + ProviderStateOf(seedBuilder.ConnectionString) + "|" + ConstraintsOf(seedBuilder.ConnectionString);
    Migrate(seedBuilder.ConnectionString, "011_providers_and_quotes.sql");
    Check(EarlierStateOf(seedBuilder.ConnectionString) + "|" + ProviderStateOf(seedBuilder.ConnectionString) + "|" + ConstraintsOf(seedBuilder.ConnectionString) == rerunBefore,
          "rerunning 011 changed stored rows or constraints");

    // 012 on a database with rows in every earlier table keeps them and their constraints; a rerun over its own rows changes nothing.
    string ConstraintsBefore012(string connectionString)
    {
        using var connection = new NpgsqlConnection(connectionString);
        connection.Open();
        using var command = new NpgsqlCommand("""
            SELECT string_agg(conrelid::regclass::text || ':' || conname || ':' || pg_get_constraintdef(oid), ',' ORDER BY conrelid::regclass::text, conname)
            FROM pg_constraint WHERE connamespace = current_schema()::regnamespace
              AND conrelid::regclass::text NOT IN ('soil_analyses','soil_analysis_results','seed_analyses')
            """, connection);
        return (string)command.ExecuteScalar()!;
    }
    string StateBefore012(string connectionString) => SnapshotOf(connectionString) + "|" + AttributeTablesOf(connectionString) + "|" +
        WorkOrderStateOf(connectionString) + "|" + ProviderStateOf(connectionString) + "|" + ConstraintsBefore012(connectionString);
    var before012 = StateBefore012(seedBuilder.ConnectionString);
    Migrate(seedBuilder.ConnectionString, "012_analyses.sql");
    Check(StateBefore012(seedBuilder.ConnectionString) == before012, "012 changed rows or constraints of earlier tables");
    var seedSoil = new SoilAnalysisService(new PostgresSoilAnalysisRepository(seedBuilder.ConnectionString));
    var seedSeeds = new SeedAnalysisService(new PostgresSeedAnalysisRepository(seedBuilder.ConnectionString));
    var seedSoilLab = seedProviders.Create(new ProviderDraft("Laboratorio 012", "laboratorio_suelos", null, null, null, null, null));
    var seedSeedLab = seedProviders.Create(new ProviderDraft("Semillas 012", "laboratorio_semillas", null, null, null, null, null));
    seedSoil.Create(plot.Id, new SoilAnalysisDraft(campaign.Id, new DateOnly(2026, 9, 1), null, seedSoilLab.Id, "estaciones", null, "https://maps.example.test/012.kml", null,
        [new SoilResultDraft("pH", 6m, null, "0-20 cm", "E1")]));
    seedSeeds.Create(new SeedAnalysisDraft(client.Id, keptCropId, "Variedad 012", campaign.Id, new DateOnly(2026, 8, 1), seedSeedLab.Id, 40m,
        90m, 5m, 3m, 2m, null, null, null, null, 75m, null));
    rerunBefore = EarlierStateOf(seedBuilder.ConnectionString) + "|" + ProviderStateOf(seedBuilder.ConnectionString) + "|" + AnalysisStateOf(seedBuilder.ConnectionString) + "|" +
        ConstraintsOf(seedBuilder.ConnectionString);
    Migrate(seedBuilder.ConnectionString, "012_analyses.sql");
    Check(EarlierStateOf(seedBuilder.ConnectionString) + "|" + ProviderStateOf(seedBuilder.ConnectionString) + "|" + AnalysisStateOf(seedBuilder.ConnectionString) + "|" +
          ConstraintsOf(seedBuilder.ConnectionString) == rerunBefore, "rerunning 012 changed stored rows or constraints");

    // 013 on a database with rows in every earlier table keeps them and their constraints; a rerun over its own rows changes nothing.
    string ConstraintsBefore013(string connectionString)
    {
        using var connection = new NpgsqlConnection(connectionString);
        connection.Open();
        using var command = new NpgsqlCommand("""
            SELECT string_agg(conrelid::regclass::text || ':' || conname || ':' || pg_get_constraintdef(oid), ',' ORDER BY conrelid::regclass::text, conname)
            FROM pg_constraint WHERE connamespace = current_schema()::regnamespace
              AND conrelid::regclass::text <> 'staff' AND conname NOT LIKE 'work_orders_responsible_staff%'
            """, connection);
        return (string)command.ExecuteScalar()!;
    }
    string StateBefore013(string connectionString) => SnapshotOf(connectionString) + "|" + AttributeTablesOf(connectionString) + "|" +
        WorkOrderStateOf(connectionString, withStaff: false) + "|" + ProviderStateOf(connectionString) + "|" + AnalysisStateOf(connectionString) + "|" +
        ConstraintsBefore013(connectionString);
    var before013 = StateBefore013(seedBuilder.ConnectionString);
    Check(WorkOrderStateOf(seedBuilder.ConnectionString, withStaff: false).Split('|')[0].Length > 0, "013 runs over stored work orders");
    Migrate(seedBuilder.ConnectionString, "013_staff.sql");
    Check(StateBefore013(seedBuilder.ConnectionString) == before013, "013 changed rows or constraints of earlier tables");
    var seedStaff = new StaffCatalog(new PostgresStaffRepository(seedBuilder.ConnectionString));
    var seedEngineer = seedStaff.Create(new StaffDraft("Ingeniero 013", "Ingeniero agrónomo", "ingeniero", "MP 013", null, null));
    seedStaff.Create(new StaffDraft("Administrativo 013", null, "administrativo", null, null, null, false));
    using (var connection = new NpgsqlConnection(seedBuilder.ConnectionString))
    {
        connection.Open();
        using var staffLink = new NpgsqlCommand($"""
            UPDATE work_orders SET responsible_staff_id = '{seedEngineer.Id}', responsible_engineer = 'Ingeniero 013'
            WHERE id = (SELECT id FROM work_orders ORDER BY id LIMIT 1)
            """, connection);
        Check(staffLink.ExecuteNonQuery() == 1, "seed work order linked to staff");
    }
    rerunBefore = EarlierStateOf(seedBuilder.ConnectionString) + "|" + ProviderStateOf(seedBuilder.ConnectionString) + "|" + AnalysisStateOf(seedBuilder.ConnectionString) + "|" +
        StaffStateOf(seedBuilder.ConnectionString) + "|" + ConstraintsOf(seedBuilder.ConnectionString);
    Migrate(seedBuilder.ConnectionString, "013_staff.sql");
    Check(EarlierStateOf(seedBuilder.ConnectionString) + "|" + ProviderStateOf(seedBuilder.ConnectionString) + "|" + AnalysisStateOf(seedBuilder.ConnectionString) + "|" +
          StaffStateOf(seedBuilder.ConnectionString) + "|" + ConstraintsOf(seedBuilder.ConnectionString) == rerunBefore, "rerunning 013 changed stored rows or constraints");

    // 014 on a database with rows in every earlier table keeps them and their constraints; a rerun over its own rows changes nothing.
    string ConstraintsBefore014(string connectionString)
    {
        using var connection = new NpgsqlConnection(connectionString);
        connection.Open();
        using var command = new NpgsqlCommand("""
            SELECT string_agg(conrelid::regclass::text || ':' || conname || ':' || pg_get_constraintdef(oid), ',' ORDER BY conrelid::regclass::text, conname)
            FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conrelid::regclass::text <> 'user_preferences'
            """, connection);
        return (string)command.ExecuteScalar()!;
    }
    string StateBefore014(string connectionString) => SnapshotOf(connectionString) + "|" + AttributeTablesOf(connectionString) + "|" +
        WorkOrderStateOf(connectionString) + "|" + ProviderStateOf(connectionString) + "|" + AnalysisStateOf(connectionString) + "|" +
        StaffStateOf(connectionString) + "|" + ConstraintsBefore014(connectionString);
    var before014 = StateBefore014(seedBuilder.ConnectionString);
    Migrate(seedBuilder.ConnectionString, "014_user_preferences.sql");
    Check(StateBefore014(seedBuilder.ConnectionString) == before014, "014 changed rows or constraints of earlier tables");
    // The repository reads the 017 layout column, so before 017 the row is written and read with SQL.
    string SeedPreference() => Text(seedBuilder.ConnectionString, "SELECT string_agg(identity_email || ':' || theme || ':' || revision, ',') FROM user_preferences") ?? "";
    Text(seedBuilder.ConnectionString, "INSERT INTO user_preferences(identity_email,theme) VALUES ('owner@example.test','dark') RETURNING theme");
    rerunBefore = StateBefore014(seedBuilder.ConnectionString) + "|" + PreferenceStateOf(seedBuilder.ConnectionString) + "|" + ConstraintsOf(seedBuilder.ConnectionString);
    Migrate(seedBuilder.ConnectionString, "014_user_preferences.sql");
    Check(StateBefore014(seedBuilder.ConnectionString) + "|" + PreferenceStateOf(seedBuilder.ConnectionString) + "|" + ConstraintsOf(seedBuilder.ConnectionString) == rerunBefore &&
          SeedPreference() == "owner@example.test:dark:1", "rerunning 014 changed stored rows or constraints");

    // 015 on a database with rows in every earlier table keeps them and their constraints; a rerun over its own rows changes nothing.
    string ConstraintsBefore015(string connectionString)
    {
        using var connection = new NpgsqlConnection(connectionString);
        connection.Open();
        using var command = new NpgsqlCommand("""
            SELECT string_agg(conrelid::regclass::text || ':' || conname || ':' || pg_get_constraintdef(oid), ',' ORDER BY conrelid::regclass::text, conname)
            FROM pg_constraint WHERE connamespace = current_schema()::regnamespace
              AND conrelid::regclass::text NOT IN ('identity_accounts', 'data_protection_keys')
            """, connection);
        return (string)command.ExecuteScalar()!;
    }
    string? Text(string connectionString, string sql)
    {
        using var connection = new NpgsqlConnection(connectionString);
        connection.Open();
        using var command = new NpgsqlCommand(sql, connection);
        return command.ExecuteScalar() is { } value and not DBNull ? Convert.ToString(value) : null;
    }
    string AccountStateOf(string connectionString) => Text(connectionString, """
        SELECT string_agg(concat_ws(':', id, email, password_hash, active, security_stamp, display_name, role, staff_id, must_change_password,
            revision, created_at, last_login_at), ',' ORDER BY id) FROM identity_accounts
        """) ?? "";
    string StateBefore015(string connectionString) => SnapshotOf(connectionString) + "|" + AttributeTablesOf(connectionString) + "|" +
        WorkOrderStateOf(connectionString) + "|" + ProviderStateOf(connectionString) + "|" + AnalysisStateOf(connectionString) + "|" +
        StaffStateOf(connectionString) + "|" + PreferenceStateOf(connectionString) + "|" + ConstraintsBefore015(connectionString);
    var before015 = StateBefore015(seedBuilder.ConnectionString);
    Migrate(seedBuilder.ConnectionString, "015_accounts.sql");
    Check(StateBefore015(seedBuilder.ConnectionString) == before015, "015 changed rows or constraints of earlier tables");
    var seedAccounts = new AccountService(seedBuilder.ConnectionString);
    var seedAccount = seedAccounts.Create(new AccountDraft("Cuenta015@Example.test", "Cuenta 015", "ingeniero", seedEngineer.Id));
    Check(seedAccount.Account is { Email: "cuenta015@example.test", Role: "ingeniero", Active: true, MustChangePassword: true, Revision: 1 } &&
          seedAccount.Account.StaffId == seedEngineer.Id && AccountService.MeetsPolicy(seedAccount.TemporaryPassword) &&
          seedAccount.TemporaryPassword.Length >= 16, "015 account create");
    var accountState = AccountStateOf(seedBuilder.ConnectionString);
    Check(Rejected<DomainDuplicateException>(() => seedAccounts.Create(new AccountDraft("CUENTA015@example.test", "Otra", "ingeniero", null)),
              "case-insensitive duplicate email").Message == "Duplicate email" &&
          Rejected<DomainValidationException>(() => seedAccounts.Create(new AccountDraft("otra@example.test", "Otra", "gerente", null)),
              "unknown role").Message == "Role must be administrador or ingeniero" &&
          AccountStateOf(seedBuilder.ConnectionString) == accountState, "rejected accounts changed stored rows");
    Reject<DomainNotFoundException>(() => seedAccounts.Create(new AccountDraft("otra@example.test", "Otra", "ingeniero", Guid.NewGuid())), "missing staff");
    Check(AccountStateOf(seedBuilder.ConnectionString) == accountState, "account with a missing staff member stored a row");
    rerunBefore = StateBefore015(seedBuilder.ConnectionString) + "|" + accountState + "|" + ConstraintsOf(seedBuilder.ConnectionString);
    Migrate(seedBuilder.ConnectionString, "015_accounts.sql");
    Check(StateBefore015(seedBuilder.ConnectionString) + "|" + AccountStateOf(seedBuilder.ConnectionString) + "|" + ConstraintsOf(seedBuilder.ConnectionString) ==
          rerunBefore, "rerunning 015 changed stored rows or constraints");

    // 016 on a database with rows in every earlier table keeps them and every other constraint; it only widens the work order status and
    // provenance entity checks. A rerun over its own rows (an importada order with work_order provenance) changes nothing.
    string ConstraintsBefore016(string connectionString) => Text(connectionString, """
        SELECT string_agg(conrelid::regclass::text || ':' || conname || ':' || pg_get_constraintdef(oid), ',' ORDER BY conrelid::regclass::text, conname)
        FROM pg_constraint WHERE connamespace = current_schema()::regnamespace
          AND conname NOT IN ('work_orders_status_check', 'import_records_entity_type_check')
        """) ?? "";
    string RowsBefore016(string connectionString) => SnapshotOf(connectionString) + "|" + AttributeTablesOf(connectionString) + "|" +
        WorkOrderStateOf(connectionString) + "|" + ProviderStateOf(connectionString) + "|" + AnalysisStateOf(connectionString) + "|" +
        StaffStateOf(connectionString) + "|" + PreferenceStateOf(connectionString) + "|" + AccountStateOf(connectionString);
    string CheckDefinition(string connectionString, string name) => Text(connectionString,
        $"SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conname = '{name}'") ?? "";
    var before016 = RowsBefore016(seedBuilder.ConnectionString) + "|" + ConstraintsBefore016(seedBuilder.ConnectionString);
    Check(!CheckDefinition(seedBuilder.ConnectionString, "work_orders_status_check").Contains("'importada'"), "015 schema has no importada status");
    Migrate(seedBuilder.ConnectionString, "016_imported_orders.sql");
    Check(RowsBefore016(seedBuilder.ConnectionString) + "|" + ConstraintsBefore016(seedBuilder.ConnectionString) == before016, "016 changed rows or other constraints");
    var statusCheck = CheckDefinition(seedBuilder.ConnectionString, "work_orders_status_check");
    var entityCheck = CheckDefinition(seedBuilder.ConnectionString, "import_records_entity_type_check");
    Check(new[] { "'emitida'", "'realizada'", "'cancelada'", "'importada'" }.All(statusCheck.Contains) &&
          new[] { "'client'", "'field'", "'plot'", "'contractor'", "'input'", "'work_order'" }.All(entityCheck.Contains) &&
          Text(seedBuilder.ConnectionString, "SELECT to_regclass('work_order_plots_plot_id_idx')::text") is not null, $"016 checks: {statusCheck} {entityCheck}");
    using (var connection = new NpgsqlConnection(seedBuilder.ConnectionString))
    {
        connection.Open();
        using var importedSeed = new NpgsqlCommand("""
            WITH target AS (SELECT id FROM work_orders ORDER BY id LIMIT 1),
            changed AS (UPDATE work_orders SET status = 'importada' WHERE id = (SELECT id FROM target) RETURNING id)
            INSERT INTO import_records(id,entity_type,entity_id,source_reference,raw_payload)
            SELECT gen_random_uuid(),'work_order',id,'Registros!2-3','{"ORDEN":1}' FROM changed
            """, connection);
        Check(importedSeed.ExecuteNonQuery() == 1, "016 stores an importada order with work_order provenance");
    }
    rerunBefore = RowsBefore016(seedBuilder.ConnectionString) + "|" + ConstraintsOf(seedBuilder.ConnectionString);
    Migrate(seedBuilder.ConnectionString, "016_imported_orders.sql");
    Check(RowsBefore016(seedBuilder.ConnectionString) + "|" + ConstraintsOf(seedBuilder.ConnectionString) == rerunBefore, "rerunning 016 changed stored rows or constraints");

    // 017 on a database with rows in every earlier table keeps them and their constraints; existing preferences read an empty layout.
    // A rerun over its own rows (a stored layout and a note answer) changes nothing.
    string PreferencesWithoutLayout(string connectionString) => Text(connectionString,
        "SELECT string_agg((to_jsonb(p) - 'layout')::text, ',' ORDER BY p.identity_email) FROM user_preferences p") ?? "";
    string ConstraintsBefore017(string connectionString) => Text(connectionString, """
        SELECT string_agg(conrelid::regclass::text || ':' || conname || ':' || pg_get_constraintdef(oid), ',' ORDER BY conrelid::regclass::text, conname)
        FROM pg_constraint WHERE connamespace = current_schema()::regnamespace
          AND conrelid::regclass::text <> 'engineer_note_answer' AND conname <> 'user_preferences_layout_check'
        """) ?? "";
    string RowsBefore017(string connectionString) => SnapshotOf(connectionString) + "|" + AttributeTablesOf(connectionString) + "|" +
        WorkOrderStateOf(connectionString) + "|" + ProviderStateOf(connectionString) + "|" + AnalysisStateOf(connectionString) + "|" +
        StaffStateOf(connectionString) + "|" + PreferencesWithoutLayout(connectionString) + "|" + AccountStateOf(connectionString) + "|" +
        ConstraintsBefore017(connectionString);
    var before017 = RowsBefore017(seedBuilder.ConnectionString);
    Check(Text(seedBuilder.ConnectionString, "SELECT to_regclass('engineer_note_answer')::text") is null, "016 schema has no note answers");
    Migrate(seedBuilder.ConnectionString, "017_layout_and_notes.sql");
    Check(RowsBefore017(seedBuilder.ConnectionString) == before017, "017 changed rows or constraints of earlier tables");
    var seedPreferences = new UserPreferenceService(new PostgresUserPreferenceRepository(seedBuilder.ConnectionString));
    Check(Text(seedBuilder.ConnectionString, "SELECT string_agg(layout::text, ',') FROM user_preferences") == "{}" &&
          seedPreferences.Get("owner@example.test") == new UserPreferences("dark", 1), "existing preferences read an empty layout after 017");
    seedPreferences.SaveLayout("owner@example.test", "clients", "hidden", "cards");
    new EngineerNoteService(new PostgresEngineerNoteRepository(seedBuilder.ConnectionString)).Create("owner@example.test", "contractor-labors", "Respuesta ficticia");
    string NotesOf(string connectionString) => Text(connectionString,
        "SELECT string_agg(to_jsonb(n)::text, ',' ORDER BY n.id) FROM engineer_note_answer n") ?? "";
    rerunBefore = RowsBefore017(seedBuilder.ConnectionString) + "|" + PreferenceStateOf(seedBuilder.ConnectionString) + "|" + NotesOf(seedBuilder.ConnectionString) + "|" +
        ConstraintsOf(seedBuilder.ConnectionString);
    Check(NotesOf(seedBuilder.ConnectionString) != "" && rerunBefore.Contains("hidden"), "017 stores a layout and a note answer");
    Migrate(seedBuilder.ConnectionString, "017_layout_and_notes.sql");
    Check(RowsBefore017(seedBuilder.ConnectionString) + "|" + PreferenceStateOf(seedBuilder.ConnectionString) + "|" + NotesOf(seedBuilder.ConnectionString) + "|" +
          ConstraintsOf(seedBuilder.ConnectionString) == rerunBefore, "rerunning 017 changed stored rows or constraints");

    // S4: the migration runner applies every migration once, in name order, records it in schema_migrations and does nothing on
    // a rerun; --baseline records the migrations an old launcher applied without running them; a failing migration rolls back.
    var apiAssembly = Path.Combine(AppContext.BaseDirectory, "AgroOperations.Api.dll");
    (int Code, string Output) RunMigrate(string? connectionString, Dictionary<string, string>? variables, params string[] arguments)
    {
        var start = new ProcessStartInfo("dotnet") { UseShellExecute = false, RedirectStandardOutput = true, RedirectStandardError = true };
        start.ArgumentList.Add(apiAssembly);
        start.ArgumentList.Add("migrate");
        foreach (var argument in arguments) start.ArgumentList.Add(argument);
        foreach (var name in new[] { "AGRO_DATABASE", "AGRO_BOOTSTRAP_ADMIN_EMAIL", "AGRO_BOOTSTRAP_ADMIN_PASSWORD" }) start.Environment.Remove(name);
        if (connectionString is not null) start.Environment["AGRO_DATABASE"] = connectionString;
        foreach (var (name, value) in variables ?? []) start.Environment[name] = value;
        using var process = Process.Start(start) ?? throw new Exception("Unable to start the migration runner");
        var output = process.StandardOutput.ReadToEndAsync();
        var error = process.StandardError.ReadToEndAsync();
        if (!process.WaitForExit(120_000)) { process.Kill(entireProcessTree: true); throw new Exception("Migration runner did not finish"); }
        return (process.ExitCode, output.Result + error.Result);
    }
    string Recorded(string connectionString) => Text(connectionString, "SELECT to_regclass('schema_migrations')::text") is null ? "" :
        Text(connectionString, "SELECT string_agg(name || '@' || applied_at, ',' ORDER BY name) FROM schema_migrations") ?? "";
    string RecordedNames(string connectionString) => Text(connectionString, "SELECT to_regclass('schema_migrations')::text") is null ? "" :
        Text(connectionString, "SELECT string_agg(name, ',' ORDER BY name) FROM schema_migrations") ?? "";
    string Tables(string connectionString) =>
        Text(connectionString, "SELECT string_agg(tablename, ',' ORDER BY tablename) FROM pg_tables WHERE schemaname = current_schema()") ?? "";
    string[] migrationFiles = [.. Directory.GetFiles(migrations, "*.sql").Select(file => Path.GetFileName(file)).Order(StringComparer.Ordinal)];
    var allMigrations = string.Join(",", migrationFiles);
    Check(string.Join(",", MigrationRunner.Embedded().Select(migration => migration.Name)) == allMigrations, "the API ships every migration file");
    var run = new NpgsqlConnectionStringBuilder(baseConnection) { SearchPath = runSchema }.ConnectionString;
    var fresh = RunMigrate(run, null);
    Check(fresh.Code == 0 && RecordedNames(run) == allMigrations, $"fresh migrate did not record every migration: {fresh.Code} {fresh.Output}");
    Check(Text(run, """
        SELECT count(*) FROM pg_tables WHERE schemaname = current_schema()
          AND tablename IN ('clients', 'identity_accounts', 'identity_invitations', 'staff', 'user_preferences', 'data_protection_keys')
        """) == "6", "fresh migrate did not create the schema");
    var recorded = Recorded(run);
    var runTables = Tables(run);
    var rerun = RunMigrate(run, null);
    Check(rerun.Code == 0 && Recorded(run) == recorded && Tables(run) == runTables, $"rerunning migrate changed the database: {rerun.Output}");
    Check(Rejected<MigrationException>(() => MigrationRunner.Apply(run, [.. MigrationRunner.Embedded(),
              new Migration("999_failing.sql", "CREATE TABLE failing_probe (id int); SELECT 1 / 0;")]), "failing migration").Message.Contains("999_failing.sql") &&
          Recorded(run) == recorded && Tables(run) == runTables, "a failing migration was not rolled back");
    Check(RunMigrate(null, null).Code != 0, "migrate without AGRO_DATABASE succeeded");
    Check(RunMigrate(new NpgsqlConnectionStringBuilder(run) { Password = "invalid-test-password" }.ConnectionString, null).Code != 0,
        "migrate with rejected credentials succeeded");
    Check(RunMigrate(run, null, "--unknown").Code != 0 && Recorded(run) == recorded, "migrate accepted an unknown argument");

    // Railway hands out postgres:// URLs; both forms reach the same database.
    var url = new NpgsqlConnectionStringBuilder(DatabaseConnection.Normalize("postgresql://user%40x:p%3Ass@db.internal:6543/rail%20way?sslmode=disable"));
    Check(url is { Host: "db.internal", Port: 6543, Username: "user@x", Password: "p:ss", Database: "rail way", SslMode: SslMode.Disable } &&
          new NpgsqlConnectionStringBuilder(DatabaseConnection.Normalize("postgres://u:p@h/db")).Port == 5432, "postgres URL parsing");
    var runParts = new NpgsqlConnectionStringBuilder(run);
    var runUrl = $"postgres://{Uri.EscapeDataString(runParts.Username!)}:{Uri.EscapeDataString(runParts.Password!)}@{runParts.Host}:{runParts.Port}/" +
        $"{Uri.EscapeDataString(runParts.Database!)}?search_path={runSchema}";
    var viaUrl = RunMigrate(runUrl, null);
    Check(viaUrl.Code == 0 && Recorded(run) == recorded, "migrate through a postgres URL");

    var baseline = new NpgsqlConnectionStringBuilder(baseConnection) { SearchPath = baselineSchema }.ConnectionString;
    // A baseline describes a database the old launcher created, so an empty one (no clients table) is refused untouched.
    var emptyBaseline = RunMigrate(baseline, null, "--baseline", "014_user_preferences.sql");
    Check(emptyBaseline.Code == 1 && emptyBaseline.Output.Contains("A baseline needs an existing database: the clients table is missing") &&
          Tables(baseline) == "", $"baseline on an empty database: {emptyBaseline.Code} {emptyBaseline.Output}");
    // What the old launcher applied by table checks: everything up to 014 except 002.
    Migrate(baseline, [.. previousMigrations, "006_catalogs.sql", "007_attributes.sql", "008_work_orders.sql", "009_ot_across_fields.sql",
        "010_reference_alignment.sql", "011_providers_and_quotes.sql", "012_analyses.sql", "013_staff.sql", "014_user_preferences.sql"]);
    var oldTables = Tables(baseline);
    Check(RunMigrate(baseline, null, "--baseline", "099_missing.sql").Code != 0 && RecordedNames(baseline) == "" && Tables(baseline) == oldTables,
        "an unknown baseline changed the database");
    var baselined = RunMigrate(baseline, null, "--baseline", "014_user_preferences.sql");
    Check(baselined.Code == 0 && RecordedNames(baseline) == allMigrations, $"baseline did not record every migration: {baselined.Output}");
    Check(Text(baseline, "SELECT to_regclass('identity_invitations')::text") is null &&
          Text(baseline, "SELECT to_regclass('identity_accounts')::text") is not null &&
          Text(baseline, "SELECT to_regclass('data_protection_keys')::text") is not null, "baseline ran a recorded migration or skipped 015");
    var baselineRecorded = Recorded(baseline);
    Check(RunMigrate(baseline, null, "--baseline", "014_user_preferences.sql").Code != 0 && Recorded(baseline) == baselineRecorded,
        "baseline over a tracked database");

    // The first administrator comes from the deployment only while no active administrator exists; the password never shows.
    Dictionary<string, string> Bootstrap(string email, string password) =>
        new() { ["AGRO_BOOTSTRAP_ADMIN_EMAIL"] = email, ["AGRO_BOOTSTRAP_ADMIN_PASSWORD"] = password };
    string Accounts(string connectionString) => Text(connectionString, """
        SELECT string_agg(concat_ws(':', email, role, active, must_change_password), ',' ORDER BY email) FROM identity_accounts
        """) ?? "";
    var weak = RunMigrate(run, Bootstrap("first@example.test", "Short-1a"));
    Check(weak.Code != 0 && !weak.Output.Contains("Short-1a") && Accounts(run) == "", "a weak bootstrap password created an administrator");
    const string bootstrapPassword = "Bootstrap-Password-42";
    var bootstrapped = RunMigrate(run, Bootstrap("First@Example.test", bootstrapPassword));
    Check(bootstrapped.Code == 0 && !bootstrapped.Output.Contains(bootstrapPassword) && Accounts(run) == "first@example.test:administrador:t:t",
        $"bootstrap administrator: {bootstrapped.Output}");
    Check(Text(run, $"SELECT count(*) FROM identity_accounts WHERE password_hash LIKE '%{bootstrapPassword}%'") == "0" &&
          new AccountService(run).Login("FIRST@example.test", bootstrapPassword) is { Role: "administrador", MustChangePassword: true },
        "bootstrap administrator cannot log in or stores the plain password");
    Check(RunMigrate(run, Bootstrap("second@example.test", bootstrapPassword)).Code == 0 && Accounts(run) == "first@example.test:administrador:t:t",
        "bootstrap created a second administrator while one is active");
    using (var connection = new NpgsqlConnection(run))
    {
        connection.Open();
        using var deactivate = new NpgsqlCommand("UPDATE identity_accounts SET active = false", connection);
        deactivate.ExecuteNonQuery();
    }
    Check(RunMigrate(run, Bootstrap("second@example.test", bootstrapPassword)).Code == 0 &&
          Accounts(run) == "first@example.test:administrador:f:t,second@example.test:administrador:t:t",
        "bootstrap did not create an administrator when none is active");

    // 016 rules of the historical order import: normalised names, units, campaigns from dates, labor and stage, crop and variety.
    Check(WorkbookOrderRules.Key("  la_esperanza   Ñandú ") == "LA ESPERANZA NANDU" && WorkbookOrderRules.Key(null) == "" &&
          WorkbookOrderRules.Key("Fertilización  al_voleo") == "FERTILIZACION AL VOLEO", "normalised names");
    foreach (var (raw, unit) in new (string?, string?)[] { ("Lt", "l"), ("Lrt", "l"), ("Lt/ha", "l"), ("lt", "l"), ("Kg", "kg"), ("KG", "kg"), ("kg/ha", "kg"),
             ("Cm3", "cm3"), ("cc", "cm3"), ("Cc", "cm3"), ("Gr", "g"), ("gr", "g"), ("gr/ha", "g"), ("Pack", "pack"), ("BOLSAS", "bolsa"), ("Cajas", "caja"),
             ("Unidad", "unidad"), (" Veg ", "Veg"), ("semilla/metro", "semilla/metro"), ("  ", null), (null, null) })
        Check(WorkbookOrderRules.Unit(raw) == unit, $"unit {raw} -> {WorkbookOrderRules.Unit(raw)}");
    foreach (var (date, name) in new[] { (new DateOnly(2026, 11, 10), "2026-27"), (new DateOnly(2026, 5, 1), "2026-27"), (new DateOnly(2026, 4, 30), "2025-26"),
             (new DateOnly(2020, 5, 6), "2020-21"), (new DateOnly(2021, 1, 1), "2020-21"), (new DateOnly(2099, 6, 1), "2099-00") })
        Check(WorkbookOrderRules.CampaignName(date) == name, $"campaign of {date}");
    string[] stageNames = ["Barbecho", "Presiembra", "Preemergencia", "Postsiembra", "Postemergencia", "Prefloración", "Postfloración"];
    foreach (var (task, moment, labor, stageName) in new (string?, string?, string?, string?)[] {
             ("PULV TERRESTRE BARBECHO", null, "PULVERIZACION TERRESTRE", "Barbecho"),
             ("PULV TERRESTRE POSTEMERGENCIA", "", "PULVERIZACION TERRESTRE", "Postemergencia"),
             ("Pulv_Terrestre  Pre-Emergencia", "#REF!", "PULVERIZACION TERRESTRE", "Preemergencia"),
             ("PULV TERRESTRE BARBECHO", "PRESIEMBRA", "PULVERIZACION TERRESTRE", "Presiembra"),
             ("PULV TERRESTRE", null, "PULVERIZACION TERRESTRE", null),
             ("FERTILIZACION AL VOLEO", "PRE-EMERGENCIA", "FERTILIZACION AL VOLEO", "Preemergencia"),
             ("FERTILIZACION LIQUIDA", "POSTSIEMBRA", "FERTILIZACION LIQUIDA", "Postsiembra"),
             ("SIEMBRA GRUESA", "SIEMBRA GRUESA", "SIEMBRA GRUESA", null),
             ("DISCO", "Postfloración", "DISCO", "Postfloración"),
             ("RASTRA Y ROLO", "PREFLORACION", "RASTRA Y ROLO", "Prefloración"),
             ("ROLO", "BARBECHO", "ROLO", "Barbecho"),
             ("PULVERIZACION AEREA", "#REF!", "PULVERIZACION AEREA", null),
             ("", "PRESIEMBRA", null, null), (null, null, null, null) })
        Check(WorkbookOrderRules.LaborAndStage(task, moment, stageNames) == (labor, stageName),
              $"labor and stage of {task}/{moment} -> {WorkbookOrderRules.LaborAndStage(task, moment, stageNames)}");
    string[] cropNames = ["Soja", "Maíz", "Maíz silo", "Maíz pisingallo", "Trigo"];
    foreach (var (text, cropName, variety) in new (string?, string?, string?)[] { ("MAIZ NK 855 VIP3", "Maíz", "NK 855 VIP3"),
             (" Maíz silo  DK_72 ", "Maíz silo", "DK 72"), ("SOJA", "Soja", null), ("SOJAX 1", null, "SOJAX 1"), ("ALGODON X1", null, "ALGODON X1"),
             ("maiz_pisingallo", "Maíz pisingallo", null), ("  ", null, null), (null, null, null) })
        Check(WorkbookOrderRules.Crop(text, cropNames) == (cropName, variety), $"crop of {text} -> {WorkbookOrderRules.Crop(text, cropNames)}");

    // 016 import-orders over a seeded schema: JSON lines from the exporter become importada orders with unverified provenance.
    var importDb = new NpgsqlConnectionStringBuilder(baseConnection) { SearchPath = importSchema }.ConnectionString;
    Migrate(importDb, currentMigrations);
    var importOperations = new OperationsService(new PostgresOperationsRepository(importDb));
    var importFirms = new CommercialFirmCatalog(new PostgresCommercialFirmRepository(importDb));
    var importOrders = new WorkOrderService(new PostgresWorkOrderRepository(importDb));
    var southClient = importOperations.CreateClient(new ClientDraft("Cliente Sur"));
    var northClient = importOperations.CreateClient(new ClientDraft("Cliente Norte"));
    var southFirm = importFirms.List(southClient.Id).Single();
    southFirm = importFirms.Update(southFirm.Id, southFirm.Revision, "Firma Peña", null, 2000);
    var northFirm = importFirms.List(northClient.Id).Single();
    var esperanza = importOperations.CreateField(southClient.Id, new FieldDraft("La Esperanza"));
    var sanJose = importOperations.CreateField(southClient.Id, new FieldDraft("San José"));
    var lote1 = importOperations.CreatePlot(esperanza.Id, new PlotDraft("Lote 1", 25m));
    var lote2 = importOperations.CreatePlot(esperanza.Id, new PlotDraft("Lote 2", 10m));
    var lote3 = importOperations.CreatePlot(esperanza.Id, new PlotDraft("Lote 3", 8m));
    var bajo = importOperations.CreatePlot(sanJose.Id, new PlotDraft("Bajo", 12m));
    var northField = importOperations.CreatePlot(importOperations.CreateField(northClient.Id, new FieldDraft("Campo del Norte")).Id, new PlotDraft("Lote 1", 40m));
    importOperations.CreatePlot(importOperations.CreateField(northClient.Id, new FieldDraft("La Esperanza")).Id, new PlotDraft("Lote 9", 5m));
    var importContractors = new ContractorCatalog(new PostgresContractorRepository(importDb));
    var aerial = importContractors.Create(new ContractorDraft("Aplicaciones Río", null, null, null, null, false));
    var own = importContractors.List().Single(item => item.Name == "Propio");
    var importInputs = new InputCatalog(new PostgresInputRepository(importDb));
    var glyphosate = importInputs.Create(new InputDraft("Glifosato Premium", null, null, null, null, null, "l", null, null, null, false));
    var importCampaigns = new CampaignCatalog(new PostgresCampaignRepository(importDb));
    var campaign2025 = importCampaigns.Create("2025-26");
    var importLabors = new LaborTypeCatalog(new PostgresLaborTypeRepository(importDb)).List();
    var importStages = new StageCatalog(new PostgresStageRepository(importDb)).List();
    var importCrops = new CropCatalog(new PostgresCropRepository(importDb)).List();
    Guid LaborId(string name) => importLabors.Single(item => item.Name == name).Id;
    Guid StageId(string name) => importStages.Single(item => item.Name == name).Id;
    Guid CropId(string name) => importCrops.Single(item => item.Name == name).Id;
    var northOrder = importOrders.Create(northFirm.Id, new WorkOrderDraft(new DateOnly(2026, 1, 5), LaborId("Disco"), null, own.Id, null, null, null, null, null,
        [new WorkOrderPlotDraft(northField.Id, 40m)], []));

    static object Product(string name, object? dose, string? unit) => new { name, dose, unit };
    static object Row(int row, string field, string plot, decimal area, decimal worked, params object[] products) => new { row, field, plot, area, worked, products };
    static string Order(string firm, int number, string date, string? task, string? moment, string? contractor, string? crop, params object[] rows) =>
        JsonSerializer.Serialize(new { firm, number, date, task, moment, contractor, crop, rows, raw = new { ORDEN = number, FIRMA = firm, FECHA = date } });
    var importLines = new[]
    {
        Order("FIRMA PENA", 1709, "2026-11-10", "PULV TERRESTRE BARBECHO", null, "APLICACIONES RIO", "MAIZ NK 855 VIP3",
            Row(12, "LA_ESPERANZA", "LOTE  1", 25m, 14m, Product("Glifosato premium", 2.0m, "Lt"), Product("Atrazina 90", 1.5m, "Kg"), Product("2,4-D", "#VALUE!", "Lt")),
            Row(13, "la esperanza", "lote 2", 0m, 0m, Product("GLIFOSATO PREMIUM", 2.5m, "lt"), Product("ATRAZINA 90", 1.5m, "KG"), Product("Coadyuvante X", 0m, "cc")),
            Row(14, "LA ESPERANZA", "LOTE 9", 5m, 5m, Product("Otro producto", 1m, "l"))),
        Order("Firma Peña", 1710, "2026-05-01", "PULV TERRESTRE PRE-EMERGENCIA", "POSTEMERGENCIA", "PROPIO", "MAIZ SILO DK_72",
            Row(20, "SAN JOSE", "BAJO", 12m, 12m, Product("atrazina 90", 1m, "Gr"))),
        Order("FIRMA PENA", 1711, "2026-04-30", "SIEMBRA GRUESA", "SIEMBRA GRUESA", "propio", "SOJA",
            Row(21, "LA ESPERANZA", "LOTE 3", 8m, 0m, Product("Semilla Soja DM", 80m, "kg/ha"))),
        Order("FIRMA PENA", 1712, "2021-03-15", "FERTILIZACION AL VOLEO", "PRE-EMERGENCIA", "PROPIO", "ALGODON X1",
            Row(22, "LA ESPERANZA", "LOTE 1", 25m, 25m, Product("Glifosato Premium", 1m, "Cc"))),
        Order("FIRMA PENA", 1713, "2026-11-10", "PULVERIZACION AEREA", "#REF!", "PROPIO", null,
            Row(23, "LA ESPERANZA", "LOTE 1", 25m, 25m), Row(24, "SAN JOSE", "BAJO", 12m, 6m)),
        Order("FIRMA INEXISTENTE", 1, "2026-01-10", "DISCO", null, "PROPIO", null, Row(25, "LA ESPERANZA", "LOTE 1", 25m, 25m)),
        Order("FIRMA PENA", 1720, "2026-01-10", "DISCO", null, "PROPIO", null, Row(30, "LA ESPERANZA", "LOTE 9", 5m, 5m), Row(31, "CAMPO DEL NORTE", "LOTE 1", 40m, 40m)),
        Order("FIRMA PENA", 1721, "2026-01-10", "COSECHA RARA", null, "PROPIO", null, Row(32, "LA ESPERANZA", "LOTE 1", 25m, 25m)),
        Order("FIRMA PENA", 1722, "2026-01-10", "", "PRESIEMBRA", "PROPIO", null, Row(33, "LA ESPERANZA", "LOTE 1", 25m, 25m)),
        Order("FIRMA PENA", 1723, "2026-01-10", "DISCO", null, "NADIE", null, Row(34, "LA ESPERANZA", "LOTE 1", 25m, 25m)),
        Order("FIRMA PENA", 2000, "2026-01-10", "DISCO", null, "PROPIO", null, Row(35, "LA ESPERANZA", "LOTE 1", 25m, 25m)),
        Order("CLIENTE NORTE", 1, "2026-01-10", "DISCO", null, "PROPIO", null, Row(36, "CAMPO DEL NORTE", "LOTE 1", 40m, 40m)),
        "{broken",
        Order("FIRMA PENA", 0, "2026-01-10", "DISCO", null, "PROPIO", null, Row(37, "LA ESPERANZA", "LOTE 1", 25m, 25m)),
        "",
        Order("FIRMA PENA", 1724, "10/11/2026", "DISCO", null, "PROPIO", null, Row(38, "LA ESPERANZA", "LOTE 1", 25m, 25m)),
    };
    var importInput = string.Join("\n", importLines) + "\n";
    (int Code, string Output, string Error) Import(string input, params string[] arguments)
    {
        using var output = new StringWriter();
        using var error = new StringWriter();
        var code = ImportOrdersCommand.Run(arguments, importDb, new StringReader(input), output, error);
        return (code, output.ToString(), error.ToString());
    }
    string ImportState() => WorkOrderStateOf(importDb) + "|" + (Text(importDb, """
        SELECT concat_ws('|',
          (SELECT coalesce(string_agg(to_jsonb(c)::text, ',' ORDER BY c.id), '') FROM campaigns c),
          (SELECT coalesce(string_agg(to_jsonb(i)::text, ',' ORDER BY i.id), '') FROM inputs i),
          (SELECT coalesce(string_agg(to_jsonb(r)::text, ',' ORDER BY r.id), '') FROM import_records r))
        """) ?? "");
    static string Summary(int read, int imported, int firm, int plot, int labor, int contractor, int collision, int already, int invalid,
        int unmatchedRows, int dosesDiffer, int campaignsCreated, int inputsCreated, int linesSkipped) => string.Join(Environment.NewLine,
        $"Orders read: {read}", $"Imported: {imported}", $"Skipped, firm not found: {firm}", $"Skipped, no plot matched: {plot}",
        $"Skipped, labor unknown: {labor}", $"Skipped, contractor unknown: {contractor}", $"Skipped, number collision: {collision}",
        $"Skipped, already imported: {already}", $"Skipped, invalid: {invalid}", $"Rows with unmatched plot: {unmatchedRows}",
        $"Orders with differing doses: {dosesDiffer}", $"Campaigns created: {campaignsCreated}", $"Inputs created: {inputsCreated}",
        $"Lines skipped: {linesSkipped}") + Environment.NewLine;
    var firstSummary = Summary(15, 5, 1, 1, 2, 1, 2, 0, 3, 3, 1, 2, 2, 2);
    var importBefore = ImportState();
    var dryRun = Import(importInput, "--dry-run");
    Check(dryRun.Code == 0 && dryRun.Error == "" && dryRun.Output == firstSummary + "Dry run: nothing was written." + Environment.NewLine,
          $"import dry run output: {dryRun.Code} {dryRun.Output} {dryRun.Error}");
    Check(ImportState() == importBefore, "import dry run wrote rows");
    Check(Import(importInput, "--bogus") is { Code: 2, Output: "" } usage && usage.Error.Contains("Usage: import-orders [--dry-run]") && ImportState() == importBefore,
          "import with an unknown argument");
    var firstImport = Import(importInput);
    Check(firstImport.Code == 0 && firstImport.Error == "" &&
          firstImport.Output == firstSummary + "Imported orders are marked unverified for human review." + Environment.NewLine,
          $"import output: {firstImport.Code} {firstImport.Output} {firstImport.Error}");
    var imported = importOrders.List(status: "importada");
    WorkOrder ImportedOrder(int number) => importOrders.Get(imported.Single(item => item.Number == number).Id)!;
    var campaign2026 = importCampaigns.List().Single(item => item.Name == "2026-27");
    var campaign2020 = importCampaigns.List().Single(item => item.Name == "2020-21");
    var atrazine = importInputs.List().Single(item => item.CommercialName == "Atrazina 90");
    var soySeed = importInputs.List().Single(item => item.CommercialName == "Semilla Soja DM");
    Check(imported.Select(item => item.Number).Order().SequenceEqual([1709, 1710, 1711, 1712, 1713]) && imported.All(item => item.FirmId == southFirm.Id) &&
          importCampaigns.List().Count == 3 && importInputs.List().Count == 3 && atrazine is { Unit: "kg", DoseMin: null, MixOrder: null } && soySeed.Unit == "kg",
          "imported orders, created campaigns and inputs");
    var order1709 = ImportedOrder(1709);
    Check(order1709 is { Status: "importada", Revision: 1, Variety: "NK 855 VIP3", Observations: null, ResponsibleEngineer: null, CancelReason: null,
          ResponsibleStaffId: null } && order1709.IssuedOn == new DateOnly(2026, 11, 10) && order1709.LaborTypeId == LaborId("Pulverización terrestre") &&
          order1709.StageId == StageId("Barbecho") && order1709.ContractorId == aerial.Id && order1709.CropId == CropId("Maíz") && order1709.CampaignId == campaign2026.Id,
          "order 1709 header");
    Check(order1709.Plots.Count == 2 && order1709.Plots.Single(item => item.PlotId == lote1.Id) is { AreaHectares: 25m, WorkedAreaHectares: 14m } &&
          order1709.Plots.Single(item => item.PlotId == lote2.Id) is { AreaHectares: 10m, WorkedAreaHectares: 10m }, "order 1709 plots: row areas, else plot area");
    Check(order1709.Lines.Count == 2 && order1709.Lines[0] is { Position: 1, DosePerHectare: 2m, Unit: "l", Total: 48m } && order1709.Lines[0].InputId == glyphosate.Id &&
          order1709.Lines[1] is { Position: 2, DosePerHectare: 1.5m, Unit: "kg", Total: 36m } && order1709.Lines[1].InputId == atrazine.Id,
          "order 1709 lines: distinct products, first dose, total over the worked areas");
    var order1710 = ImportedOrder(1710);
    Check(order1710 is { Variety: "DK 72" } && order1710.StageId == StageId("Postemergencia") && order1710.LaborTypeId == LaborId("Pulverización terrestre") &&
          order1710.ContractorId == own.Id && order1710.CropId == CropId("Maíz silo") && order1710.CampaignId == campaign2026.Id &&
          order1710.Plots.Single() is { AreaHectares: 12m, WorkedAreaHectares: 12m } && order1710.Plots.Single().PlotId == bajo.Id &&
          order1710.Lines.Single() is { DosePerHectare: 1m, Unit: "g", Total: 12m } && order1710.Lines.Single().InputId == atrazine.Id,
          "order 1710: moment stage, longest crop, May boundary, row unit snapshot");
    var order1711 = ImportedOrder(1711);
    Check(order1711 is { StageId: null, Variety: null } && order1711.LaborTypeId == LaborId("Siembra gruesa") && order1711.CropId == CropId("Soja") &&
          order1711.CampaignId == campaign2025.Id && order1711.Plots.Single() is { AreaHectares: 8m, WorkedAreaHectares: 8m } &&
          order1711.Lines.Single() is { DosePerHectare: 80m, Unit: "kg", Total: 640m } && order1711.Lines.Single().InputId == soySeed.Id, "order 1711");
    var order1712 = ImportedOrder(1712);
    Check(order1712 is { CropId: null, Variety: "ALGODON X1" } && order1712.LaborTypeId == LaborId("Fertilización al voleo") &&
          order1712.StageId == StageId("Preemergencia") && order1712.CampaignId == campaign2020.Id &&
          order1712.Lines.Single() is { DosePerHectare: 1m, Unit: "cm3", Total: 25m }, "order 1712");
    var order1713 = ImportedOrder(1713);
    Check(order1713 is { StageId: null, CropId: null, Variety: null, Lines.Count: 0 } && order1713.LaborTypeId == LaborId("Pulverización aérea") &&
          order1713.Plots.Count == 2 && order1713.Plots.Single(item => item.PlotId == bajo.Id) is { AreaHectares: 12m, WorkedAreaHectares: 6m }, "order 1713");
    Check(importFirms.List(southClient.Id).Single().NextWorkOrderNumber == 2000 && importFirms.List(northClient.Id).Single().NextWorkOrderNumber == 2,
          "the import never changes the next numbers");
    var importProvenance = new ImportProvenanceService(new PostgresImportRecordRepository(importDb));
    var orderRecord = importProvenance.Find("work_order", order1709.Id);
    Check(orderRecord is { Verified: false, SourceReference: "Registros!12-14" } &&
          JsonDocument.Parse(orderRecord.RawPayloadJson).RootElement.GetProperty("ORDEN").GetInt32() == 1709 &&
          importProvenance.Find("work_order", order1710.Id) is { SourceReference: "Registros!20-20" } &&
          importProvenance.List().Count(item => item.EntityType == "work_order") == 5 && importProvenance.Find("work_order", northOrder.Id) is null &&
          importProvenance.Find("input", atrazine.Id) is { Verified: false, SourceReference: "Registros!12" } &&
          importProvenance.Find("input", soySeed.Id) is { SourceReference: "Registros!21" } && importProvenance.Find("input", glyphosate.Id) is null,
          "imported orders and created inputs carry unverified provenance");
    Check(importOrders.Document(order1709.Id) is { Status: "importada", Number: 1709, StageName: "Barbecho", CropName: "Maíz", CampaignName: "2026-27" } doc1709 &&
          doc1709.Lines.Select(item => (item.InputName, item.Unit, item.Total)).SequenceEqual([("Glifosato Premium", "l", 48m), ("Atrazina 90", "kg", 36m)]),
          "document of an imported order");

    // Rerunning imports nothing twice.
    var importedState = ImportState();
    var rerunImport = Import(importInput);
    Check(rerunImport.Code == 0 && rerunImport.Output == Summary(15, 0, 1, 1, 2, 1, 2, 5, 3, 2, 0, 0, 0, 0) +
          "Imported orders are marked unverified for human review." + Environment.NewLine && ImportState() == importedState,
          $"import rerun: {rerunImport.Output} {rerunImport.Error}");

    // An imported order is read-only: edit, cancel and complete answer "Work order is not editable" and change nothing.
    var editImported = new WorkOrderDraft(new DateOnly(2026, 11, 11), LaborId("Disco"), null, own.Id, null, null, null, null, null, [new WorkOrderPlotDraft(lote1.Id, 1m)], []);
    Check(Rejected<DomainStateException>(() => importOrders.Update(order1709.Id, 1, editImported), "edit imported").Message == "Work order is not editable" &&
          Rejected<DomainStateException>(() => importOrders.Cancel(order1709.Id, 1, "Motivo"), "cancel imported").Message == "Work order is not editable" &&
          Rejected<DomainStateException>(() => importOrders.Complete(order1709.Id, 1), "complete imported").Message == "Work order is not editable" &&
          ImportState() == importedState, "imported orders are not editable, cancelable or completable");

    // The list filters by plot and pages: newest first, default 100, at most 500, with the filtered total.
    Guid[] Listed(Guid? firmId = null, string? status = null, string? q = null, Guid? plotId = null) =>
        importOrders.List(firmId, status, q, plotId).Select(item => item.Id).ToArray();
    Check(Listed(plotId: lote1.Id).SequenceEqual([order1713.Id, order1709.Id, order1712.Id]) && Listed(plotId: bajo.Id).SequenceEqual([order1713.Id, order1710.Id]) &&
          Listed(plotId: northField.Id).SequenceEqual([northOrder.Id]) && Listed(plotId: Guid.NewGuid()).Length == 0 &&
          Listed(northFirm.Id, plotId: lote1.Id).Length == 0 && Listed(status: "importada", plotId: bajo.Id).SequenceEqual([order1713.Id, order1710.Id]) &&
          Listed(status: "emitida").SequenceEqual([northOrder.Id]), "list filtered by plot and status");
    var page = importOrders.Page(plotId: lote1.Id, limit: 2, offset: 1);
    Check(page.Total == 3 && page.Items.Select(item => item.Id).SequenceEqual([order1709.Id, order1712.Id]), "page of a plot's orders");
    Check(importOrders.Page(offset: 10) is { Total: 6, Items.Count: 0 } && importOrders.Page(limit: 1) is { Total: 6, Items: [var newest] } && newest.Id == order1713.Id,
          "page beyond the end and first page");
    foreach (var limit in new[] { 0, -1, 501 })
        Check(Rejected<DomainValidationException>(() => importOrders.Page(limit: limit), $"limit {limit}").Message == "Limit must be between 1 and 500", $"limit {limit} message");
    Check(Rejected<DomainValidationException>(() => importOrders.Page(offset: -1), "negative offset").Message == "Offset must not be negative", "negative offset message");
    using (var connection = new NpgsqlConnection(importDb))
    {
        connection.Open();
        using var many = new NpgsqlCommand($"""
            INSERT INTO work_orders(id,firm_id,number,issued_on,labor_type_id,contractor_id,status)
            SELECT gen_random_uuid(),'{northFirm.Id}',100 + n,'2019-01-01','{LaborId("Disco")}','{own.Id}','importada' FROM generate_series(1, 120) AS n
            """, connection);
        Check(many.ExecuteNonQuery() == 120, "many imported orders stored");
    }
    Check(importOrders.List().Count == 100 && importOrders.Page().Total == 126 && importOrders.Page(limit: 500).Items.Count == 126 &&
          importOrders.Page(status: "importada", limit: 500, offset: 100) is { Total: 125, Items.Count: 25 } &&
          importOrders.List().Take(6).Select(item => item.Id).SequenceEqual([order1713.Id, order1709.Id, order1710.Id, order1711.Id, northOrder.Id, order1712.Id]),
          "default page of 100 and the filtered total");

    // The command as deployed: `dotnet AgroOperations.Api.dll import-orders [--dry-run]` reads stdin and AGRO_DATABASE and prints only counts.
    (int Code, string Output) RunImport(string? connectionString, string input, params string[] arguments)
    {
        var start = new ProcessStartInfo("dotnet") { UseShellExecute = false, RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true };
        start.ArgumentList.Add(apiAssembly);
        start.ArgumentList.Add("import-orders");
        foreach (var argument in arguments) start.ArgumentList.Add(argument);
        start.Environment.Remove("AGRO_DATABASE");
        if (connectionString is not null) start.Environment["AGRO_DATABASE"] = connectionString;
        using var process = Process.Start(start) ?? throw new Exception("Unable to start the import command");
        var output = process.StandardOutput.ReadToEndAsync();
        var error = process.StandardError.ReadToEndAsync();
        process.StandardInput.Write(input);
        process.StandardInput.Close();
        if (!process.WaitForExit(120_000)) { process.Kill(entireProcessTree: true); throw new Exception("Import command did not finish"); }
        return (process.ExitCode, output.Result + error.Result);
    }
    var commandInput = Order("FIRMA PENA", 1714, "2026-11-12", "DISCO", null, "PROPIO", "SOJA DM 46", Row(40, "LA ESPERANZA", "LOTE 2", 10m, 10m,
        Product("Producto nuevo", 3m, "Lt"))) + "\n";
    var processBefore = ImportState();
    var processDryRun = RunImport(importDb, commandInput, "--dry-run");
    Check(processDryRun.Code == 0 && processDryRun.Output == Summary(1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0) + "Dry run: nothing was written." + Environment.NewLine &&
          ImportState() == processBefore, $"import-orders process dry run: {processDryRun.Code} {processDryRun.Output}");
    Check(RunImport(null, commandInput).Code == 2 && RunImport(importDb, commandInput, "--dry-run", "--dry-run").Code == 2 &&
          RunImport(new NpgsqlConnectionStringBuilder(importDb) { Password = "invalid-test-password" }.ConnectionString, commandInput).Code == 1 &&
          ImportState() == processBefore, "import-orders without a database, with bad arguments or rejected credentials");
    var processImport = RunImport(importDb, commandInput);
    Check(processImport.Code == 0 && processImport.Output.StartsWith(Summary(1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0)) &&
          !new[] { "FIRMA", "Peña", "ESPERANZA", "Producto nuevo" }.Any(processImport.Output.Contains) &&
          importOrders.List(status: "importada", plotId: lote2.Id).Select(item => item.Number).SequenceEqual([1714, 1709]), $"import-orders process: {processImport.Output}");

    // soil-section-provider-email S4: one email rule for clients, contractors, providers, provider contacts, staff and accounts:
    // a local part, one @ and a domain with a dot and a top-level part of two or more letters, no spaces; "Invalid email" otherwise.
    var emailDb = new NpgsqlConnectionStringBuilder(baseConnection) { SearchPath = emailSchema }.ConnectionString;
    Migrate(emailDb, currentMigrations);
    var emailOperations = new OperationsService(new PostgresOperationsRepository(emailDb));
    var emailContractors = new ContractorCatalog(new PostgresContractorRepository(emailDb));
    var emailProviders = new ProviderService(new PostgresProviderRepository(emailDb));
    var emailStaff = new StaffCatalog(new PostgresStaffRepository(emailDb));
    var emailAccounts = new AccountService(emailDb);
    var emailProvider = emailProviders.Create(new ProviderDraft("Proveedor email", "insumos", null, null, null, null, null));
    var emailNumber = 0;
    var emailCreates = new (string Entity, Func<string, string?> Create)[]
    {
        ("client", email => emailOperations.CreateClient(new ClientDraft($"Cliente {++emailNumber}", Email: email)).Email),
        ("contractor", email => emailContractors.Create(new ContractorDraft($"Contratista {++emailNumber}", null, null, email, null, false)).Email),
        ("provider", email => emailProviders.Create(new ProviderDraft($"Proveedor {++emailNumber}", "insumos", null, null, null, email, null)).Email),
        ("contact", email => emailProviders.CreateContact(emailProvider.Id, new ProviderContactDraft($"Contacto {++emailNumber}", "ventas", null, email, null)).Email),
        ("staff", email => emailStaff.Create(new StaffDraft($"Persona {++emailNumber}", null, "ingeniero", null, email, null)).Email),
        ("account", email => emailAccounts.Create(new AccountDraft(email, $"Cuenta {++emailNumber}", "ingeniero", null)).Account.Email),
    };
    string EmailState()
    {
        using var connection = new NpgsqlConnection(emailDb);
        connection.Open();
        using var command = new NpgsqlCommand("SELECT concat_ws(',', (SELECT count(*) FROM clients), (SELECT count(*) FROM contractors), " +
            "(SELECT count(*) FROM providers), (SELECT count(*) FROM provider_contacts), (SELECT count(*) FROM staff), (SELECT count(*) FROM identity_accounts))", connection);
        return (string)command.ExecuteScalar()!;
    }
    var emailState = EmailState();
    foreach (var (entity, create) in emailCreates)
        foreach (var email in new[] { "a@b", "a@b.", "a b@c.com", "a@@b.com", "@b.com", "a@.com", "a@b.c", "a@b.c0m", "sin-arroba", "a@b@c.com" })
            Check(Rejected<DomainValidationException>(() => create(email), $"{entity} accepted {email}").Message == "Invalid email", $"{entity} email message for {email}");
    Check(EmailState() == emailState, "rejected emails changed stored rows");
    foreach (var (entity, create) in emailCreates)
    {
        Check(create(" Admin@Empresa.com.ar ") is "Admin@Empresa.com.ar" or "admin@empresa.com.ar", $"{entity} keeps a valid email with several dots, trimmed");
        Check(create("a.b+c@sub.dominio.com") == "a.b+c@sub.dominio.com", $"{entity} keeps a valid email with a dotted local part");
    }

    // round-density-notes-dashboard S14/S16: per-user layout choices (panel shown or hidden, list or cards view) per section, merged
    // last-write-wins without touching the theme or its revision; at most 100 sections per map; "Invalid layout" otherwise.
    var roundDb = new NpgsqlConnectionStringBuilder(baseConnection) { SearchPath = roundSchema }.ConnectionString;
    Migrate(roundDb, currentMigrations);
    var roundPreferences = new UserPreferenceService(new PostgresUserPreferenceRepository(roundDb));
    string LayoutState() => Text(roundDb,
        "SELECT string_agg(identity_email || ':' || theme || ':' || revision || ':' || layout::text, ',' ORDER BY identity_email) FROM user_preferences") ?? "";
    string LayoutJson(UserPreferences stored) => JsonSerializer.Serialize(stored.Layout);
    const string layoutError = "Invalid layout";
    Check(roundPreferences.Get("owner@example.test") is { Theme: "light", Revision: 0 } emptyLayout && LayoutJson(emptyLayout) == "{}" &&
          emptyLayout == new UserPreferences("light", 0), "missing preferences read an empty layout");
    var invalidLayouts = new (string? Section, string? Panel, string? View)[] { (null, "hidden", null), ("", "hidden", null), ("Clients", "hidden", null),
        ("clients ", "hidden", null), ("a_b", "hidden", null), ("clientes/1", "hidden", null), (new string('a', 65), "hidden", null), ("clients", "open", null),
        ("clients", "HIDDEN", null), ("clients", null, "grid"), ("clients", "", null), ("clients", null, null) };
    foreach (var (section, panel, view) in invalidLayouts)
        Check(Rejected<DomainValidationException>(() => roundPreferences.SaveLayout("owner@example.test", section, panel, view), $"layout {section}/{panel}/{view}")
              .Message == layoutError, $"layout message for {section}/{panel}/{view}");
    Check(LayoutState() == "", "rejected layouts created a row");
    var hiddenPanel = roundPreferences.SaveLayout(" Owner@Example.TEST ", "clients", "hidden", null);
    Check(hiddenPanel is { Theme: "light", Revision: 1 } && LayoutJson(hiddenPanel) == "{\"panels\":{\"clients\":\"hidden\"}}" &&
          roundPreferences.Get("owner@example.test") == hiddenPanel, "a layout write creates the row with the default theme");
    var cardsView = roundPreferences.SaveLayout("owner@example.test", "clients", null, "cards");
    var otherSection = roundPreferences.SaveLayout("owner@example.test", "work-orders", "shown", "list");
    Check(LayoutJson(cardsView) == "{\"panels\":{\"clients\":\"hidden\"},\"views\":{\"clients\":\"cards\"}}" &&
          LayoutJson(otherSection) == "{\"panels\":{\"clients\":\"hidden\",\"work-orders\":\"shown\"},\"views\":{\"clients\":\"cards\",\"work-orders\":\"list\"}}" &&
          otherSection is { Theme: "light", Revision: 1 }, "layout writes merge only the given keys");
    var lastWrite = roundPreferences.SaveLayout("owner@example.test", "clients", "shown", null);
    Check(LayoutJson(lastWrite) == "{\"panels\":{\"clients\":\"shown\",\"work-orders\":\"shown\"},\"views\":{\"clients\":\"cards\",\"work-orders\":\"list\"}}",
          "the last layout write wins");
    var darkTheme = roundPreferences.Save("owner@example.test", 1, "dark");
    var afterTheme = roundPreferences.SaveLayout("owner@example.test", "providers", null, "cards");
    Check(darkTheme is { Theme: "dark", Revision: 2 } && LayoutJson(darkTheme) == LayoutJson(lastWrite) && afterTheme is { Theme: "dark", Revision: 2 } &&
          LayoutJson(afterTheme).Contains("\"providers\":\"cards\""), "theme and layout writes keep each other");
    var ownerState = LayoutState();
    foreach (var (section, panel, view) in invalidLayouts)
        Reject<DomainValidationException>(() => roundPreferences.SaveLayout("owner@example.test", section, panel, view), $"layout update {section}/{panel}/{view}");
    Check(LayoutState() == ownerState, "rejected layout writes changed the stored row");
    var otherLayout = roundPreferences.SaveLayout("Otra@Example.test", "clients", "hidden", null);
    Check(LayoutJson(otherLayout) == "{\"panels\":{\"clients\":\"hidden\"}}" && otherLayout is { Theme: "light", Revision: 1 } &&
          LayoutJson(roundPreferences.Get("owner@example.test")) == LayoutJson(afterTheme), "layouts are per identity");
    Check(Rejected<DomainConflictException>(() => roundPreferences.Save("otra@example.test", 0, "dark"), "theme create over a layout row").Message == "Stale revision" &&
          roundPreferences.Save("otra@example.test", 1, "dark") is { Theme: "dark", Revision: 2 } updatedOther && LayoutJson(updatedOther) == LayoutJson(otherLayout),
          "a layout row takes theme writes from revision 1");
    Check(Rejected<DomainValidationException>(() => roundPreferences.SaveLayout(" ", "clients", "hidden", null), "blank layout identity").Message ==
          "Identity email is required", "blank layout identity message");
    for (var index = 0; index < 100; index++) roundPreferences.SaveLayout("bulk@example.test", $"s{index}", "hidden", null);
    var fullState = LayoutState();
    Check(Rejected<DomainValidationException>(() => roundPreferences.SaveLayout("bulk@example.test", "s100", "hidden", null), "101st panel").Message == layoutError &&
          Rejected<DomainValidationException>(() => roundPreferences.SaveLayout("bulk@example.test", "s100", "shown", "cards"), "101st panel with a view").Message == layoutError &&
          LayoutState() == fullState, "the 101st panel section is rejected without changes");
    var withinBound = roundPreferences.SaveLayout("bulk@example.test", "s5", "shown", null);
    var firstView = roundPreferences.SaveLayout("bulk@example.test", "s100", null, "cards");
    Check(LayoutJson(withinBound).Contains("\"s5\":\"shown\"") && LayoutJson(firstView).Contains("\"views\":{\"s100\":\"cards\"}"),
          "an existing section changes at the bound and the other map has its own bound");
    using (var connection = new NpgsqlConnection(roundDb))
    {
        connection.Open();
        foreach (var layout in new[] { "[]", "\"x\"", "1", "null" })
        {
            using var invalid = new NpgsqlCommand($"UPDATE user_preferences SET layout = '{layout}'::jsonb", connection);
            try { invalid.ExecuteNonQuery(); throw new Exception($"Stored a non-object layout {layout}"); }
            catch (PostgresException error) when (error.SqlState is PostgresErrorCodes.CheckViolation or PostgresErrorCodes.NotNullViolation) { }
        }
    }

    // S20: engineer note answers, append-only, listed oldest first per question, authored by the session identity.
    var notes = new EngineerNoteService(new PostgresEngineerNoteRepository(roundDb));
    string NoteState() => Text(roundDb, "SELECT string_agg(to_jsonb(n)::text, ',' ORDER BY n.id) FROM engineer_note_answer n") ?? "";
    const string noteError = "Invalid note";
    Check(notes.List("contractor-labors").Count == 0, "a question without answers");
    foreach (var key in new[] { null, "", " ", "Contractor-labors", "a b", "a_b", "ñandu", new string('a', 65) })
    {
        Check(Rejected<DomainValidationException>(() => notes.List(key), $"note list key {key}").Message == noteError, $"note list message for {key}");
        Check(Rejected<DomainValidationException>(() => notes.Create("owner@example.test", key, "Respuesta"), $"note key {key}").Message == noteError,
              $"note key message for {key}");
    }
    foreach (var body in new[] { null, "", "   ", new string('x', 2001), " " + new string('x', 2001) })
        Check(Rejected<DomainValidationException>(() => notes.Create("owner@example.test", "contractor-labors", body), $"note body {body?.Length}").Message == noteError,
              $"note body message for {body?.Length}");
    Check(Rejected<DomainValidationException>(() => notes.Create(" ", "contractor-labors", "Respuesta"), "blank note identity").Message == "Identity email is required" &&
          NoteState() == "", "rejected notes stored rows");
    new StaffCatalog(new PostgresStaffRepository(roundDb)).Create(new StaffDraft("Ingeniera Notas Ejemplo", null, "ingeniero", null, "ingeniera.notas@example.test", null));
    new AccountService(roundDb).Create(new AccountDraft("Cuenta.Notas@Example.test", "Cuenta Notas", "ingeniero", null));
    var firstAnswer = notes.Create(" Owner@Example.test ", "contractor-labors", "  Una sola labor por contratista.  ");
    var secondAnswer = notes.Create("INGENIERA.NOTAS@example.test", "contractor-labors", new string('y', 2000));
    var thirdAnswer = notes.Create("cuenta.notas@example.test", "contractor-labors", "Varias labores.");
    var otherQuestion = notes.Create("owner@example.test", "recipes-fixed", "Cambia cada campaña.");
    Check(firstAnswer is { QuestionKey: "contractor-labors", Body: "Una sola labor por contratista.", AuthorName: "owner", AuthorInitials: "O" } &&
          secondAnswer is { AuthorName: "Ingeniera Notas Ejemplo", AuthorInitials: "IE" } && secondAnswer.Body.Length == 2000 &&
          thirdAnswer is { AuthorName: "Cuenta Notas", AuthorInitials: "CN" } && otherQuestion.QuestionKey == "recipes-fixed" &&
          firstAnswer.Id != Guid.Empty && firstAnswer.CreatedAt <= secondAnswer.CreatedAt && secondAnswer.CreatedAt <= thirdAnswer.CreatedAt,
          "answers keep the trimmed body and the author's account, staff or email name");
    Check(notes.List("contractor-labors").SequenceEqual([firstAnswer, secondAnswer, thirdAnswer]) && notes.List("recipes-fixed").SequenceEqual([otherQuestion]) &&
          notes.List("other-question").Count == 0, "answers listed oldest first per question");
    Check(Text(roundDb, "SELECT string_agg(author_email, ',' ORDER BY created_at, id) FROM engineer_note_answer WHERE question_key = 'contractor-labors'") ==
          "owner@example.test,ingeniera.notas@example.test,cuenta.notas@example.test", "answers store the lower-case author email");
    RejectSql("INSERT INTO engineer_note_answer(id,question_key,body,author_email,author_name) VALUES (gen_random_uuid(),'k',' ','a@example.test','A')", "blank note body");
    RejectSql($"INSERT INTO engineer_note_answer(id,question_key,body,author_email,author_name) VALUES (gen_random_uuid(),'k','{new string('x', 2001)}','a@example.test','A')",
        "long note body");
    RejectSql($"INSERT INTO engineer_note_answer(id,question_key,body,author_email,author_name) VALUES (gen_random_uuid(),'{new string('k', 65)}','b','a@example.test','A')",
        "long note key");
    RejectSql("INSERT INTO engineer_note_answer(id,question_key,body,author_email,author_name) VALUES (gen_random_uuid(),' ','b','a@example.test','A')", "blank note key");
    RejectSql("INSERT INTO engineer_note_answer(id,question_key,body,author_email,author_name) VALUES (gen_random_uuid(),'k','b','A@example.test','A')", "upper-case author");
    RejectSql("UPDATE user_preferences SET layout = '[]'", "preference layout object check");

    // S4d: one phone rule for every phone field: digits, spaces, +, -, ( and ) with at least 6 digits; blank stays absent.
    var phoneOperations = new OperationsService(new PostgresOperationsRepository(roundDb));
    var phoneContractors = new ContractorCatalog(new PostgresContractorRepository(roundDb));
    var phoneProviders = new ProviderService(new PostgresProviderRepository(roundDb));
    var phoneStaff = new StaffCatalog(new PostgresStaffRepository(roundDb));
    var phoneProvider = phoneProviders.Create(new ProviderDraft("Proveedor teléfono", "insumos", null, null, null, null, null));
    var phoneNumber = 0;
    var phoneWrites = new (string Entity, Func<string?, string?> Create, Func<string?, string?> Update)[]
    {
        ("client", phone => phoneOperations.CreateClient(new ClientDraft($"Cliente tel {++phoneNumber}", Phone: phone)).Phone,
            phone => { var row = phoneOperations.CreateClient(new ClientDraft($"Cliente tel {++phoneNumber}")); return phoneOperations.UpdateClient(row.Id, row.Revision, new ClientDraft(row.Name, Phone: phone)).Phone; }),
        ("contractor", phone => phoneContractors.Create(new ContractorDraft($"Contratista tel {++phoneNumber}", null, phone, null, null, false)).Phone,
            phone => { var row = phoneContractors.Create(new ContractorDraft($"Contratista tel {++phoneNumber}", null, null, null, null, false)); return phoneContractors.Update(row.Id, row.Revision, new ContractorDraft(row.Name, null, phone, null, null, false)).Phone; }),
        ("provider", phone => phoneProviders.Create(new ProviderDraft($"Proveedor tel {++phoneNumber}", "insumos", null, null, phone, null, null)).Phone,
            phone => { var row = phoneProviders.Create(new ProviderDraft($"Proveedor tel {++phoneNumber}", "insumos", null, null, null, null, null)); return phoneProviders.Update(row.Id, row.Revision, new ProviderDraft(row.Name, "insumos", null, null, phone, null, null)).Phone; }),
        ("contact", phone => phoneProviders.CreateContact(phoneProvider.Id, new ProviderContactDraft($"Contacto tel {++phoneNumber}", "ventas", phone, null, null)).Phone,
            phone => { var row = phoneProviders.CreateContact(phoneProvider.Id, new ProviderContactDraft($"Contacto tel {++phoneNumber}", "ventas", null, null, null)); return phoneProviders.UpdateContact(row.Id, row.Revision, new ProviderContactDraft(row.Name, "ventas", phone, null, null)).Phone; }),
        ("staff", phone => phoneStaff.Create(new StaffDraft($"Persona tel {++phoneNumber}", null, "otro", null, null, phone)).Phone,
            phone => { var row = phoneStaff.Create(new StaffDraft($"Persona tel {++phoneNumber}", null, "otro", null, null, null)); return phoneStaff.Update(row.Id, row.Revision, new StaffDraft(row.FullName, null, "otro", null, null, phone)).Phone; }),
    };
    string PhoneState() => Text(roundDb, "SELECT concat_ws('|', (SELECT string_agg(coalesce(phone, '-'), ',' ORDER BY id) FROM clients), " +
        "(SELECT string_agg(coalesce(phone, '-'), ',' ORDER BY id) FROM contractors), (SELECT string_agg(coalesce(phone, '-'), ',' ORDER BY id) FROM providers), " +
        "(SELECT string_agg(coalesce(phone, '-'), ',' ORDER BY id) FROM provider_contacts), (SELECT string_agg(coalesce(phone, '-'), ',' ORDER BY id) FROM staff))") ?? "";
    foreach (var (entity, create, update) in phoneWrites)
    {
        foreach (var phone in new[] { "12345", "abc123456", "0341.4000000", "+54 11 4000-0000 int 2", "0000 000000#", "(+)-- --", "tel 000000" })
        {
            var phoneBefore = PhoneState();
            Check(Rejected<DomainValidationException>(() => create(phone), $"{entity} accepted {phone}").Message == "Invalid phone" && PhoneState() == phoneBefore,
                  $"{entity} phone message for {phone}");
            Check(Rejected<DomainValidationException>(() => update(phone), $"{entity} update accepted {phone}").Message == "Invalid phone", $"{entity} update phone message for {phone}");
        }
        Check(create(" +54 (341) 400-0000 ") == "+54 (341) 400-0000" && create("000000") == "000000" && create("  ") is null && create(null) is null &&
              update("0000 000000") == "0000 000000" && update(" ") is null, $"{entity} accepts phone characters with at least 6 digits and blank");
    }
    using (var connection = new NpgsqlConnection(roundDb))
    {
        connection.Open();
        using var legacy = new NpgsqlCommand("INSERT INTO clients(id,name,phone) VALUES (gen_random_uuid(),'Cliente teléfono antiguo','tel. 4000 / int 2')", connection);
        legacy.ExecuteNonQuery();
    }
    Check(phoneOperations.ListClients().Single(item => item.Name == "Cliente teléfono antiguo").Phone == "tel. 4000 / int 2", "stored phones are not rewritten");

    // S4c: a provider tax id is unique by its digits among providers, on create and update; blank stays allowed and the provider itself is excluded.
    var taxProviders = new ProviderService(new PostgresProviderRepository(roundDb));
    const string taxIdError = "Provider tax id already exists";
    var taxA = taxProviders.Create(new ProviderDraft("Proveedor CUIT A", "insumos", "30-11111111-1", null, null, null, null));
    var taxB = taxProviders.Create(new ProviderDraft("Proveedor CUIT B", "insumos", "30-22222222-2", null, null, null, null));
    var noTaxA = taxProviders.Create(new ProviderDraft("Proveedor sin CUIT A", "insumos", null, null, null, null, null));
    var noTaxB = taxProviders.Create(new ProviderDraft("Proveedor sin CUIT B", "insumos", " ", null, null, null, null));
    Check(noTaxA.TaxId is null && noTaxB.TaxId is null, "providers without a tax id");
    var taxState = ProviderStateOf(roundDb);
    foreach (var taxId in new[] { "30111111111", "30-11111111-1", " 30 11111111 1 " })
        Check(Rejected<DomainDuplicateException>(() => taxProviders.Create(new ProviderDraft("Proveedor CUIT C", "insumos", taxId, null, null, null, null)),
              $"duplicate tax id {taxId}").Message == taxIdError, $"duplicate tax id message for {taxId}");
    Check(Rejected<DomainDuplicateException>(() => taxProviders.Update(taxB.Id, taxB.Revision, new ProviderDraft(taxB.Name, "insumos", "30111111111", null, null, null, null)),
              "duplicate tax id update").Message == taxIdError &&
          Rejected<DomainDuplicateException>(() => taxProviders.Update(noTaxA.Id, noTaxA.Revision, new ProviderDraft(noTaxA.Name, "insumos", "30-22222222-2", null, null, null, null)),
              "duplicate tax id on a provider without one").Message == taxIdError &&
          Rejected<DomainConflictException>(() => taxProviders.Update(taxB.Id, taxB.Revision + 1, new ProviderDraft(taxB.Name, "insumos", "30111111111", null, null, null, null)),
              "stale update with a duplicate tax id").Message == "Stale revision" &&
          Rejected<DomainNotFoundException>(() => taxProviders.Update(Guid.NewGuid(), 1, new ProviderDraft("Ausente", "insumos", "30111111111", null, null, null, null)),
              "missing provider with a duplicate tax id").Message == "Record not found" &&
          Rejected<DomainDuplicateException>(() => taxProviders.Create(new ProviderDraft("proveedor cuit a", "insumos", "30111111111", null, null, null, null)),
              "duplicate name and tax id").Message == "Duplicate name" &&
          ProviderStateOf(roundDb) == taxState, "rejected tax ids changed stored rows");
    var selfUpdate = taxProviders.Update(taxA.Id, taxA.Revision, new ProviderDraft(taxA.Name, "insumos", "30 11111111 1", null, null, null, "Notas"));
    var clearedTax = taxProviders.Update(taxB.Id, taxB.Revision, new ProviderDraft(taxB.Name, "insumos", null, null, null, null, null));
    var movedTax = taxProviders.Update(noTaxA.Id, noTaxA.Revision, new ProviderDraft(noTaxA.Name, "insumos", "30-22222222-2", null, null, null, null));
    Check(selfUpdate is { TaxId: "30111111111", Notes: "Notas", Revision: 2 } && clearedTax is { TaxId: null, Revision: 2 } && movedTax is { TaxId: "30222222222", Revision: 2 },
          "a provider keeps its own tax id, clears it, or takes a freed one");
    using (var connection = new NpgsqlConnection(roundDb))
    {
        connection.Open();
        using var legacy = new NpgsqlCommand("INSERT INTO providers(id,name,kind,tax_id) VALUES (gen_random_uuid(),'Proveedor duplicado antiguo','insumos','30111111111')", connection);
        legacy.ExecuteNonQuery();
    }
    Check(taxProviders.List().Count(item => item.TaxId == "30111111111") == 2, "existing duplicates stay untouched");

    // S17: the work order list sorts by a whitelisted column, asc or desc, by value, with a stable tie-break; paging keeps the order.
    var sortOperations = new OperationsService(new PostgresOperationsRepository(roundDb));
    var sortClient = sortOperations.CreateClient(new ClientDraft("Cliente orden"));
    var sortField = sortOperations.CreateField(sortClient.Id, new FieldDraft("Campo orden"));
    var sortPlot = sortOperations.CreatePlot(sortField.Id, new PlotDraft("Lote orden", 500m));
    var sortFirms = new CommercialFirmCatalog(new PostgresCommercialFirmRepository(roundDb));
    var sortFirm = sortFirms.List(sortClient.Id).Single();
    var sortLabor = new LaborTypeCatalog(new PostgresLaborTypeRepository(roundDb)).List().First();
    var sortContractors = new ContractorCatalog(new PostgresContractorRepository(roundDb));
    Guid SortContractor(string name) => sortContractors.Create(new ContractorDraft(name, null, null, null, null, false)).Id;
    var (alfa, beta, gamma, delta) = (SortContractor("alfa orden"), SortContractor("Beta orden"), SortContractor("Gamma orden"), SortContractor("delta orden"));
    var sortOrders = new WorkOrderService(new PostgresWorkOrderRepository(roundDb));
    WorkOrder SortOrder(string date, Guid contractorId, decimal area) => sortOrders.Create(sortFirm.Id, new WorkOrderDraft(DateOnly.Parse(date),
        sortLabor.Id, null, contractorId, null, null, null, null, null, [new WorkOrderPlotDraft(sortPlot.Id, area)], []));
    var o1 = SortOrder("2026-03-01", beta, 10m);
    var o2 = SortOrder("2026-01-15", alfa, 2.5m);
    var o3 = SortOrder("2026-03-01", gamma, 100m);
    sortFirms.Update(sortFirm.Id, sortFirm.Revision, sortFirm.Name, null, 10);
    var o4 = SortOrder("2025-12-31", beta, 7m);
    var o5 = SortOrder("2026-02-10", delta, 2.5m);
    Check(new[] { o1, o2, o3, o4, o5 }.Select(item => item.Number).SequenceEqual([1, 2, 3, 10, 11]), "sort fixture numbers");
    Guid[] Sorted(string? sort, string? dir, string? status = null) => sortOrders.Page(sortFirm.Id, status, null, null, 500, 0, sort, dir).Items.Select(item => item.Id).ToArray();
    Guid[] Ids(params WorkOrder[] orders) => [.. orders.Select(item => item.Id)];
    Check(Sorted(null, null).SequenceEqual(Ids(o3, o1, o5, o2, o4)), "default order stays newest first");
    Check(Sorted("number", "asc").SequenceEqual(Ids(o1, o2, o3, o4, o5)) && Sorted("number", "desc").SequenceEqual(Ids(o5, o4, o3, o2, o1)) &&
          Sorted("NUMBER", null).SequenceEqual(Ids(o1, o2, o3, o4, o5)), "numbers sort by value");
    Check(Sorted("date", "asc").SequenceEqual(Ids(o4, o2, o5, o1, o3)) && Sorted("date", "desc").SequenceEqual(Ids(o3, o1, o5, o2, o4)) &&
          Sorted(null, "asc").SequenceEqual(Ids(o4, o2, o5, o1, o3)), "dates sort by value with the number as tie-break");
    Check(Sorted("area", "asc").SequenceEqual(Ids(o5, o2, o4, o1, o3)) && Sorted("area", "desc").SequenceEqual(Ids(o3, o1, o4, o5, o2)), "areas sort by value");
    Check(Sorted("contractor", "asc").SequenceEqual(Ids(o2, o1, o4, o5, o3)) && Sorted("contractor", "desc").SequenceEqual(Ids(o3, o5, o1, o4, o2)),
          "names sort without regard to case, newest first among equals");
    var cancelledSort = sortOrders.Cancel(o3.Id, o3.Revision, "Motivo ficticio");
    Check(Sorted("number", "desc", "emitida").SequenceEqual(Ids(o5, o4, o2, o1)) && Sorted("status", "asc")[0] == cancelledSort.Id &&
          Sorted("status", "desc")[^1] == cancelledSort.Id, "sorting combines with the filters");
    foreach (var sort in new[] { "number", "date", "firm", "client", "labor", "stage", "contractor", "field", "plot", "area", "status" })
        foreach (var dir in new[] { "asc", "desc" })
        {
            var all = Sorted(sort, dir);
            var paged = Enumerable.Range(0, 3).SelectMany(index => sortOrders.Page(sortFirm.Id, null, null, null, 2, index * 2, sort, dir) is var chunk &&
                chunk.Total == 5 ? chunk.Items.Select(item => item.Id) : throw new Exception($"total of {sort} {dir}")).ToArray();
            Check(all.Length == 5 && all.Order().SequenceEqual(Ids(o1, o2, o3, o4, o5).Order()) && paged.SequenceEqual(all) && Sorted(sort, dir).SequenceEqual(all),
                  $"sort {sort} {dir} pages in a stable order");
        }
    foreach (var (sort, dir) in new (string?, string?)[] { ("price", null), ("id", "asc"), ("number;", "asc"), ("number", "up"), (null, "descending"), ("date", "asc desc") })
        Check(Rejected<DomainValidationException>(() => sortOrders.Page(sort: sort, dir: dir), $"sort {sort} {dir}").Message == "Invalid sort", $"invalid sort message {sort} {dir}");

    // round-polish S8 (018) on a database with rows in every table it changes: each existing record reads as active, every other
    // value and constraint stays, and a rerun over deactivated records changes nothing.
    var life18 = new NpgsqlConnectionStringBuilder(baseConnection) { SearchPath = lifeSeedSchema }.ConnectionString;
    Migrate(life18, currentMigrations[..^1]);
    using (var connection = new NpgsqlConnection(life18))
    {
        connection.Open();
        var (c18, f18, p18, pr18, l18, ca18) = (Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid());
        using var rows = new NpgsqlCommand($$"""
            INSERT INTO clients(id,name,tax_id) VALUES ('{{c18}}','Cliente 018','20123456789');
            INSERT INTO commercial_firms(id,client_id,name) VALUES ('{{Guid.NewGuid()}}','{{c18}}','Firma 018');
            INSERT INTO fields(id,client_id,name,tenure) VALUES ('{{f18}}','{{c18}}','Campo 018','propio');
            INSERT INTO plots(id,field_id,name,area_hectares,code) VALUES ('{{p18}}','{{f18}}','Lote 018',3.5,'L-018');
            INSERT INTO inputs(id,commercial_name,unit) VALUES ('{{Guid.NewGuid()}}','Insumo 018','l');
            INSERT INTO contractors(id,name) VALUES ('{{Guid.NewGuid()}}','Contratista 018');
            INSERT INTO labor_types(id,name) VALUES ('{{l18}}','Labor 018');
            INSERT INTO stages(id,name,sort_order) VALUES ('{{Guid.NewGuid()}}','Etapa 018',90);
            INSERT INTO crops(id,name) VALUES ('{{Guid.NewGuid()}}','Cultivo 018');
            INSERT INTO campaigns(id,name) VALUES ('{{ca18}}','2030-31');
            INSERT INTO providers(id,name,kind) VALUES ('{{pr18}}','Proveedor 018','insumos');
            INSERT INTO provider_contacts(id,provider_id,name,role) VALUES ('{{Guid.NewGuid()}}','{{pr18}}','Contacto 018','ventas');
            INSERT INTO recipes(id,plot_id,campaign_id,labor_type_id,stage,target_use,responsible_engineer)
              VALUES ('{{Guid.NewGuid()}}','{{p18}}','{{ca18}}','{{l18}}','presiembra','Uso','Responsable');
            INSERT INTO staff(id,full_name,role,active) VALUES ('{{Guid.NewGuid()}}','Persona 018','otro',false);
            INSERT INTO import_records(id,entity_type,entity_id,source_reference,raw_payload) VALUES ('{{Guid.NewGuid()}}','plot','{{p18}}','Registros!9','{}');
            """, connection);
        rows.ExecuteNonQuery();
    }
    string RowsOf018(string connectionString, bool withNew) => string.Join("|", activeTables.Append("staff").Append("import_records").Select(table =>
        Text(connectionString, $"SELECT coalesce(string_agg((to_jsonb(t){(withNew || table == "staff" ? "" : " - '{active,created_at}'::text[]")})::text, ',' ORDER BY t.id), '') FROM {table} t")));
    // PostgreSQL 18 lists NOT NULL as constraints; those of the new columns are not constraints of existing columns.
    string Constraints018(string connectionString) => Text(connectionString, """
        SELECT string_agg(conrelid::regclass::text || ':' || conname || ':' || pg_get_constraintdef(oid), ',' ORDER BY conrelid::regclass::text, conname)
        FROM pg_constraint WHERE connamespace = current_schema()::regnamespace
          AND NOT (conname LIKE '%\_active\_not\_null' AND conrelid::regclass::text <> 'staff') AND conname NOT LIKE 'import\_records\_created\_at\_not\_null'
        """) ?? "";
    string ActiveColumns(string connectionString) => Text(connectionString, """
        SELECT string_agg(table_name || ':' || data_type || ':' || is_nullable || ':' || column_default, ',' ORDER BY table_name COLLATE "C")
        FROM information_schema.columns WHERE table_schema = current_schema() AND column_name = 'active'
        """) ?? "";
    var rowsBefore018 = RowsOf018(life18, withNew: false);
    var constraintsBefore018 = Constraints018(life18);
    Check(ActiveColumns(life18) == "identity_accounts:boolean:NO:false,staff:boolean:NO:true", "017 schema has no active flag on catalogs");
    Migrate(life18, "018_deactivate.sql");
    Check(RowsOf018(life18, withNew: false) == rowsBefore018 && Constraints018(life18) == constraintsBefore018, "018 changed rows or constraints");
    Check(ActiveColumns(life18) == string.Join(",", activeTables.Append("identity_accounts").Append("staff").Order(StringComparer.Ordinal)
              .Select(table => $"{table}:boolean:NO:{(table == "identity_accounts" ? "false" : "true")}")), "018 adds a not-null active flag, default true");
    Check(activeTables.All(table => Text(life18, $"SELECT bool_and(active) FROM {table}") == "True") &&
          Text(life18, "SELECT count(*) FROM staff WHERE active") == "0" &&
          Text(life18, "SELECT count(*) FROM import_records WHERE created_at IS NOT NULL") == "1", "018 reads existing records as active and keeps staff");
    using (var connection = new NpgsqlConnection(life18))
    {
        connection.Open();
        using var deactivate = new NpgsqlCommand("UPDATE clients SET active = false; UPDATE inputs SET active = false; UPDATE recipes SET active = false", connection);
        deactivate.ExecuteNonQuery();
    }
    var rerun018 = RowsOf018(life18, withNew: true) + "|" + ConstraintsOf(life18);
    Migrate(life18, "018_deactivate.sql");
    Check(RowsOf018(life18, withNew: true) + "|" + ConstraintsOf(life18) == rerun018 && rerun018.Contains("\"active\": false"), "rerunning 018 changed stored rows");

    // round-polish S12: provenance pages newest first (ties by id) with the filtered total; q is contained, without regard to case,
    // in the source, the entity type or the row; limit is 1 to 500 (default 100) and offset not negative, else "Invalid page".
    var lifeDb = new NpgsqlConnectionStringBuilder(baseConnection) { SearchPath = lifeSchema }.ConnectionString;
    Migrate(lifeDb, currentMigrations);
    var lifeProvenance = new ImportProvenanceService(new PostgresImportRecordRepository(lifeDb));
    var importedIds = Enumerable.Range(1, 7).Select(index => lifeProvenance.RecordOnce(index % 2 == 0 ? "plot" : "client", Guid.NewGuid(),
        $"Registros!{index}", $"{{\"celda\":\"Fila {index}\"}}").Id).ToArray();
    Guid[] tiedIds = [Guid.Parse("00000000-0000-0000-0000-000000000001"), Guid.Parse("00000000-0000-0000-0000-000000000002")];
    using (var connection = new NpgsqlConnection(lifeDb))
    {
        connection.Open();
        using var tiedRows = new NpgsqlCommand($$"""
            INSERT INTO import_records(id,entity_type,entity_id,source_reference,raw_payload,created_at) VALUES
              ('{{tiedIds[1]}}','field','{{Guid.NewGuid()}}','Lotes!2','{}','2020-01-01'), ('{{tiedIds[0]}}','field','{{Guid.NewGuid()}}','Lotes!1','{}','2020-01-01')
            """, connection);
        tiedRows.ExecuteNonQuery();
    }
    Guid[] newestIds = [.. importedIds.Reverse(), .. tiedIds];
    var firstPage = lifeProvenance.Page();
    Check(firstPage.Total == 9 && firstPage.Items.Select(item => item.Id).SequenceEqual(newestIds), "provenance pages newest first, ties by id");
    var lifePaged = Enumerable.Range(0, 3).SelectMany(index => lifeProvenance.Page(null, 4, index * 4) is var chunk && chunk.Total == 9 ? chunk.Items : throw new Exception("paged total"));
    Check(lifePaged.Select(item => item.Id).SequenceEqual(newestIds) && lifeProvenance.Page(null, 500, 9) is { Total: 9, Items.Count: 0 } &&
          lifeProvenance.Page(null, 1, 0).Items.Single().Id == newestIds[0], "provenance pages cover every record once");
    Check(lifeProvenance.Page(" registros!3 ") is { Total: 1 } bySource && bySource.Items.Single().Id == importedIds[2] &&
          lifeProvenance.Page("PLOT").Items.Select(item => item.Id).SequenceEqual([importedIds[5], importedIds[3], importedIds[1]]) &&
          lifeProvenance.Page("fila 5").Items.Single().Id == importedIds[4] && lifeProvenance.Page("LOTES!", 1, 1) is { Total: 2 } byLot &&
          byLot.Items.Single().Id == tiedIds[1] && lifeProvenance.Page("%").Total == 0 && lifeProvenance.Page("  ").Total == 9, "provenance text search");
    Check(lifeProvenance.Page(entityType: "plot").Total == 3 && lifeProvenance.Page(entityType: "plot", entityId: lifeProvenance.Page().Items[1].EntityId).Total == 1 &&
          lifeProvenance.Page("registros!2", entityType: "plot").Total == 1 && lifeProvenance.Page(entityType: "client", entityId: Guid.NewGuid()).Total == 0,
          "provenance entity filters combine with the search");
    foreach (var (limit, offset) in new (int?, int?)[] { (0, null), (501, null), (-1, 0), (null, -1), (100, -5) })
        Check(Rejected<DomainValidationException>(() => lifeProvenance.Page(null, limit, offset), $"page {limit}/{offset}").Message == "Invalid page",
              $"invalid page message {limit}/{offset}");
    Check(Rejected<DomainValidationException>(() => lifeProvenance.Page(entityType: "recipe"), "unknown provenance entity").Message ==
          "Entity type must be client, field, plot, contractor, input or work_order", "unknown provenance entity message");
    Check(lifeProvenance.List().Count == 9, "the full provenance list stays for the importers");

    // round-polish S8: master and catalog records are deactivated and reactivated under their revision and stay listed with their flag.
    var lifeOps = new OperationsService(new PostgresOperationsRepository(lifeDb));
    var lifeFirms = new CommercialFirmCatalog(new PostgresCommercialFirmRepository(lifeDb));
    var lifeCrops = new CropCatalog(new PostgresCropRepository(lifeDb));
    var lifeCampaigns = new CampaignCatalog(new PostgresCampaignRepository(lifeDb));
    var lifeLabors = new LaborTypeCatalog(new PostgresLaborTypeRepository(lifeDb));
    var lifeStages = new StageCatalog(new PostgresStageRepository(lifeDb));
    var lifeContractors = new ContractorCatalog(new PostgresContractorRepository(lifeDb));
    var lifeInputs = new InputCatalog(new PostgresInputRepository(lifeDb));
    var lifeProviders = new ProviderService(new PostgresProviderRepository(lifeDb));
    var lifeRecipes = new RecipeService(new PostgresRecipeRepository(lifeDb));
    var lifeStaff = new StaffCatalog(new PostgresStaffRepository(lifeDb));
    var lifePlotCrops = new PlotCropService(new PostgresPlotCropRepository(lifeDb));
    var lifeAreas = new PlotCampaignAreaService(new PostgresPlotCampaignAreaRepository(lifeDb));
    var lifeSoil = new SoilAnalysisService(new PostgresSoilAnalysisRepository(lifeDb));
    var lifeSeeds = new SeedAnalysisService(new PostgresSeedAnalysisRepository(lifeDb));
    var lifeComparisons = new QuoteComparisonService(new PostgresQuoteComparisonRepository(lifeDb));
    var lifeOrders = new WorkOrderService(new PostgresWorkOrderRepository(lifeDb));
    var lClient = lifeOps.CreateClient(new ClientDraft("Cliente baja"));
    var lFirm = lifeFirms.List(lClient.Id).Single();
    var lField = lifeOps.CreateField(lClient.Id, new FieldDraft("Campo baja"));
    var lPlot = lifeOps.CreatePlot(lField.Id, new PlotDraft("Lote baja", 10m));
    var lCrop = lifeCrops.Create("Cultivo baja");
    var lCampaign = lifeCampaigns.Create("Campaña baja");
    var lLabor = lifeLabors.Create("Labor baja", null);
    var lStage = lifeStages.Create("Etapa baja", 99);
    var lContractor = lifeContractors.Create(new ContractorDraft("Contratista baja", null, null, null, null, false));
    var lInput = lifeInputs.Create(new InputDraft("Insumo baja", null, null, null, null, null, "l", null, null, null, false));
    var lProvider = lifeProviders.Create(new ProviderDraft("Laboratorio baja", "laboratorio_suelos", null, null, null, null, null));
    var lContact = lifeProviders.CreateContact(lProvider.Id, new ProviderContactDraft("Contacto baja", "ventas", null, null, null));
    var lRecipe = lifeRecipes.Create(lPlot.Id, lCampaign.Id, lLabor.Id, "presiembra", "Uso", "Responsable");
    var lEngineer = lifeStaff.Create(new StaffDraft("Ingeniero baja", null, "ingeniero", null, null, null));
    Check(new object[] { lClient, lFirm, lField, lPlot, lCrop, lCampaign, lLabor, lStage, lContractor, lInput, lProvider, lContact, lRecipe, lEngineer }
              .All(item => (bool)item.GetType().GetProperty("Active")!.GetValue(item)!), "new records are active");
    static (bool Active, long Revision) Flag(object record) =>
        ((bool)record.GetType().GetProperty("Active")!.GetValue(record)!, (long)record.GetType().GetProperty("Revision")!.GetValue(record)!);
    var toggles = new Dictionary<string, (Guid Id, Func<Guid, long, bool, object> Set, Func<Guid, object?> Listed)>
    {
        ["client"] = (lClient.Id, (id, revision, active) => lifeOps.SetClientActive(id, revision, active), id => lifeOps.ListClients().SingleOrDefault(item => item.Id == id)),
        ["firm"] = (lFirm.Id, (id, revision, active) => lifeFirms.SetActive(id, revision, active), id => lifeFirms.List().SingleOrDefault(item => item.Id == id)),
        ["field"] = (lField.Id, (id, revision, active) => lifeOps.SetFieldActive(id, revision, active), id => lifeOps.ListFields().SingleOrDefault(item => item.Id == id)),
        ["plot"] = (lPlot.Id, (id, revision, active) => lifeOps.SetPlotActive(id, revision, active), id => lifeOps.ListPlots().SingleOrDefault(item => item.Id == id)),
        ["crop"] = (lCrop.Id, (id, revision, active) => lifeCrops.SetActive(id, revision, active), id => lifeCrops.List().SingleOrDefault(item => item.Id == id)),
        ["campaign"] = (lCampaign.Id, (id, revision, active) => lifeCampaigns.SetActive(id, revision, active), id => lifeCampaigns.List().SingleOrDefault(item => item.Id == id)),
        ["labor"] = (lLabor.Id, (id, revision, active) => lifeLabors.SetActive(id, revision, active), id => lifeLabors.List().SingleOrDefault(item => item.Id == id)),
        ["stage"] = (lStage.Id, (id, revision, active) => lifeStages.SetActive(id, revision, active), id => lifeStages.List().SingleOrDefault(item => item.Id == id)),
        ["contractor"] = (lContractor.Id, (id, revision, active) => lifeContractors.SetActive(id, revision, active),
            id => lifeContractors.List().SingleOrDefault(item => item.Id == id)),
        ["input"] = (lInput.Id, (id, revision, active) => lifeInputs.SetActive(id, revision, active), id => lifeInputs.List().SingleOrDefault(item => item.Id == id)),
        ["provider"] = (lProvider.Id, (id, revision, active) => lifeProviders.SetActive(id, revision, active),
            id => lifeProviders.List().SingleOrDefault(item => item.Id == id)),
        ["contact"] = (lContact.Id, (id, revision, active) => lifeProviders.SetContactActive(id, revision, active),
            id => lifeProviders.ListContacts().SingleOrDefault(item => item.Id == id)),
        ["recipe"] = (lRecipe.Id, (id, revision, active) => lifeRecipes.SetActive(id, revision, active), id => lifeRecipes.List().SingleOrDefault(item => item.Id == id)),
        ["staff"] = (lEngineer.Id, (id, revision, active) => lifeStaff.SetActive(id, revision, active), id => lifeStaff.List().SingleOrDefault(item => item.Id == id)),
    };
    var revisions = toggles.ToDictionary(pair => pair.Key, pair => Flag(pair.Value.Listed(pair.Value.Id)!).Revision);
    foreach (var (entity, (id, set, listed)) in toggles)
    {
        var revision = revisions[entity];
        var off = set(id, revision, false);
        Check(Flag(off) == (false, revision + 1) && listed(id) is { } offRow && offRow.Equals(off), $"{entity} deactivates and lists its flag");
        Check(Rejected<DomainConflictException>(() => set(id, revision, true), $"stale {entity}").Message == "Stale revision" && listed(id)!.Equals(off),
              $"stale {entity} activation changed it");
        Check(Rejected<DomainNotFoundException>(() => set(Guid.NewGuid(), 1, true), $"missing {entity}").Message == "Record not found", $"missing {entity} message");
        var on = set(id, revision + 1, true);
        Check(Flag(on) == (true, revision + 2) && listed(id)!.Equals(on) && Flag(set(id, revision + 2, true)) == (true, revision + 3), $"{entity} reactivates");
        revisions[entity] = revision + 3;
    }
    Check(lifeOps.GetClient(lClient.Id)!.Active && lifeOps.GetField(lField.Id)!.Active && lifeOps.GetPlot(lPlot.Id)!.Active && lifeStaff.Get(lEngineer.Id)!.Active,
          "single reads carry the flag");
    void SetFlag(string entity, bool active)
    {
        var (id, set, _) = toggles[entity];
        set(id, revisions[entity], active);
        revisions[entity]++;
    }

    // A new reference to an inactive record is rejected and stores nothing; an unchanged reference on update stays allowed.
    string LifeState() => Text(lifeDb, """
        SELECT concat_ws('|', (SELECT string_agg(to_jsonb(w)::text, ',' ORDER BY id) FROM work_orders w), (SELECT count(*) FROM work_order_plots),
          (SELECT count(*) FROM work_order_lines), (SELECT string_agg(to_jsonb(f)::text, ',' ORDER BY id) FROM commercial_firms f),
          (SELECT string_agg(to_jsonb(f)::text, ',' ORDER BY id) FROM fields f), (SELECT string_agg(to_jsonb(p)::text, ',' ORDER BY id) FROM plots p),
          (SELECT string_agg(to_jsonb(c)::text, ',' ORDER BY id) FROM plot_crops c), (SELECT count(*) FROM plot_campaign_areas),
          (SELECT string_agg(to_jsonb(r)::text, ',' ORDER BY id) FROM recipes r), (SELECT count(*) FROM recipe_lines), (SELECT count(*) FROM provider_contacts),
          (SELECT string_agg(to_jsonb(p)::text, ',' ORDER BY id) FROM provider_prices p), (SELECT count(*) FROM client_providers),
          (SELECT count(*) FROM quote_comparisons), (SELECT string_agg(to_jsonb(q)::text, ',' ORDER BY id) FROM quotes q), (SELECT count(*) FROM quote_lines),
          (SELECT string_agg(to_jsonb(s)::text, ',' ORDER BY id) FROM soil_analyses s), (SELECT string_agg(to_jsonb(s)::text, ',' ORDER BY id) FROM seed_analyses s))
        """) ?? "";
    void Inactive(Action action, string label)
    {
        var before = LifeState();
        Check(Rejected<DomainValidationException>(action, label).Message == "Inactive reference" && LifeState() == before, $"{label}: inactive reference stored something");
    }
    var lOrderDraft = new WorkOrderDraft(new DateOnly(2026, 12, 1), lLabor.Id, lStage.Id, lContractor.Id, lCampaign.Id, lCrop.Id, null, null, null,
        [new WorkOrderPlotDraft(lPlot.Id, 5m)], [new WorkOrderLineDraft(lInput.Id, 1m)], lEngineer.Id);
    var lOrder = lifeOrders.Create(lFirm.Id, lOrderDraft);
    var lPrice = lifeProviders.CreatePrice(new ProviderPriceDraft(lProvider.Id, lInput.Id, 1m, "ARS", null, new DateOnly(2026, 12, 1), null));
    var lComparison = lifeComparisons.Create(lClient.Id, "Comparación baja", new DateOnly(2026, 12, 1));
    var lQuote = lifeComparisons.AddQuote(lComparison.Id, new QuoteDraft(lProvider.Id, new DateOnly(2026, 12, 2), "ARS", null, [new QuoteLineDraft(lInput.Id, null, 1m, null, 2m)]));
    var lSoilDraft = new SoilAnalysisDraft(lCampaign.Id, new DateOnly(2026, 12, 1), null, lProvider.Id, "promedio", null, null, null, [new SoilResultDraft("pH", 6m, null, null, null)]);
    var lSoil = lifeSoil.Create(lPlot.Id, lSoilDraft);
    var lSeedDraft = new SeedAnalysisDraft(lClient.Id, lCrop.Id, null, lCampaign.Id, new DateOnly(2026, 12, 1), null, null, null, null, null, null, null, null, null, null, null, null);
    var lSeed = lifeSeeds.Create(lSeedDraft);
    var lPlotCrop = lifePlotCrops.Create(lPlot.Id, lCampaign.Id, lCrop.Id, 1, "renta", null);
    var otherClient = lifeOps.CreateClient(new ClientDraft("Cliente activo"));
    var otherField = lifeOps.CreateField(otherClient.Id, new FieldDraft("Campo activo"));
    var otherPlot = lifeOps.CreatePlot(otherField.Id, new PlotDraft("Lote activo", 1m));
    var otherContractor = lifeContractors.Create(new ContractorDraft("Contratista activo", null, null, null, null, false));
    var otherCrop = lifeCrops.Create("Cultivo activo");
    var activeProvider = lifeProviders.Create(new ProviderDraft("Proveedor activo", "insumos", null, null, null, null, null));
    var otherInput = lifeInputs.Create(new InputDraft("Insumo activo", null, null, null, null, null, "l", null, null, null, false));
    var otherPrice = lifeProviders.CreatePrice(new ProviderPriceDraft(activeProvider.Id, otherInput.Id, 1m, "USD", null, new DateOnly(2026, 12, 1), null));
    var switchOrder = lifeOrders.Create(lFirm.Id, lOrderDraft with { ContractorId = otherContractor.Id });
    foreach (var (entity, label, action) in new (string, string, Action)[]
    {
        ("contractor", "order with inactive contractor", () => lifeOrders.Create(lFirm.Id, lOrderDraft)),
        ("plot", "order with inactive plot", () => lifeOrders.Create(lFirm.Id, lOrderDraft)),
        ("input", "order with inactive input", () => lifeOrders.Create(lFirm.Id, lOrderDraft)),
        ("labor", "order with inactive labor", () => lifeOrders.Create(lFirm.Id, lOrderDraft)),
        ("stage", "order with inactive stage", () => lifeOrders.Create(lFirm.Id, lOrderDraft)),
        ("campaign", "order with inactive campaign", () => lifeOrders.Create(lFirm.Id, lOrderDraft)),
        ("crop", "order with inactive crop", () => lifeOrders.Create(lFirm.Id, lOrderDraft)),
        ("firm", "order of an inactive firm", () => lifeOrders.Create(lFirm.Id, lOrderDraft)),
        ("contractor", "order changed to an inactive contractor", () => lifeOrders.Update(switchOrder.Id, switchOrder.Revision, lOrderDraft)),
        ("client", "field of an inactive client", () => lifeOps.CreateField(lClient.Id, new FieldDraft("Campo nuevo"))),
        ("client", "firm of an inactive client", () => lifeFirms.Create(lClient.Id, "Firma nueva", null)),
        ("client", "field moved to an inactive client", () => lifeOps.UpdateField(otherField.Id, otherField.Revision, new FieldDraft("Campo activo", ClientId: lClient.Id))),
        ("field", "plot of an inactive field", () => lifeOps.CreatePlot(lField.Id, new PlotDraft("Lote nuevo", 1m))),
        ("plot", "plot crop of an inactive plot", () => lifePlotCrops.Create(lPlot.Id, lCampaign.Id, lCrop.Id, 2, "renta", null)),
        ("crop", "plot crop of an inactive crop", () => lifePlotCrops.Create(lPlot.Id, lCampaign.Id, lCrop.Id, 2, "renta", null)),
        ("campaign", "plot area of an inactive campaign", () => lifeAreas.Create(lPlot.Id, lCampaign.Id, 1m)),
        ("labor", "recipe of an inactive labor", () => lifeRecipes.Create(lPlot.Id, lCampaign.Id, lLabor.Id, "presiembra", "Uso", "Responsable")),
        ("recipe", "line of an inactive recipe", () => lifeRecipes.CreateLine(lRecipe.Id, "Producto", 1m, "l/ha")),
        ("provider", "contact of an inactive provider", () => lifeProviders.CreateContact(lProvider.Id, new ProviderContactDraft("Contacto nuevo", "ventas", null, null, null))),
        ("provider", "link to an inactive provider", () => lifeProviders.Link(otherClient.Id, lProvider.Id)),
        ("client", "link of an inactive client", () => lifeProviders.Link(lClient.Id, activeProvider.Id)),
        ("input", "price of an inactive input", () => lifeProviders.CreatePrice(new ProviderPriceDraft(activeProvider.Id, lInput.Id, 1m, "ARS", null, new DateOnly(2026, 12, 1), null))),
        ("client", "comparison of an inactive client", () => lifeComparisons.Create(lClient.Id, "Comparación nueva", new DateOnly(2026, 12, 1))),
        ("provider", "quote of an inactive provider", () => lifeComparisons.AddQuote(lComparison.Id, new QuoteDraft(lProvider.Id, new DateOnly(2026, 12, 2), "ARS", null, []))),
        ("input", "quote line of an inactive input", () => lifeComparisons.AddQuote(lComparison.Id, new QuoteDraft(activeProvider.Id, new DateOnly(2026, 12, 2), "ARS", null,
            [new QuoteLineDraft(lInput.Id, null, 1m, null, 2m)]))),
        ("plot", "soil analysis of an inactive plot", () => lifeSoil.Create(lPlot.Id, lSoilDraft)),
        ("campaign", "soil analysis of an inactive campaign", () => lifeSoil.Create(lPlot.Id, lSoilDraft)),
        ("provider", "soil analysis of an inactive laboratory", () => lifeSoil.Create(lPlot.Id, lSoilDraft)),
        ("client", "seed analysis of an inactive client", () => lifeSeeds.Create(lSeedDraft)),
        ("crop", "seed analysis of an inactive crop", () => lifeSeeds.Create(lSeedDraft)),
    })
    {
        SetFlag(entity, false);
        Inactive(action, label);
        SetFlag(entity, true);
    }
    var activePlotCrop = lifePlotCrops.Create(lPlot.Id, lCampaign.Id, otherCrop.Id, 2, "renta", null);
    var otherSeed = lifeSeeds.Create(lSeedDraft with { ClientId = otherClient.Id, CropId = otherCrop.Id, CampaignId = null });
    // A new responsible keeps its own rule; an unchanged one is allowed after its deactivation.
    SetFlag("staff", false);
    Check(Rejected<DomainValidationException>(() => lifeOrders.Create(lFirm.Id, lOrderDraft), "inactive responsible").Message == "Responsible must be an active engineer",
          "a new inactive responsible keeps its message");
    foreach (var entity in new[] { "contractor", "plot", "input", "labor", "stage", "campaign", "crop", "firm", "client", "field", "provider", "recipe" }) SetFlag(entity, false);
    var keptOrder = lifeOrders.Update(lOrder.Id, lOrder.Revision, lOrderDraft with { Observations = "Sin cambios de referencias" });
    Check(keptOrder is { Observations: "Sin cambios de referencias", Revision: 2, ResponsibleEngineer: "Ingeniero baja" } && keptOrder.ContractorId == lContractor.Id &&
          keptOrder.ResponsibleStaffId == lEngineer.Id, "an order keeps its inactive references on update");
    var lifeKeptField = lifeOps.UpdateField(lField.Id, revisions["field"], new FieldDraft("Campo baja editado", ClientId: lClient.Id));
    var keptPlot = lifeOps.UpdatePlot(lPlot.Id, revisions["plot"], new PlotDraft("Lote baja editado", 10m));
    (revisions["field"], revisions["plot"]) = (lifeKeptField.Revision, keptPlot.Revision);
    var keptPlotCrop = lifePlotCrops.Update(lPlotCrop.Id, lPlotCrop.Revision, lCrop.Id, "servicio", null);
    var lifeKeptPrice = lifeProviders.UpdatePrice(lPrice.Id, lPrice.Revision, new ProviderPriceDraft(null, null, 2m, "ARS", null, new DateOnly(2026, 12, 2), null));
    var keptQuote = lifeComparisons.UpdateQuote(lQuote.Id, lQuote.Revision, new QuoteDraft(null, new DateOnly(2026, 12, 3), "ARS", "Notas", [new QuoteLineDraft(lInput.Id, null, 2m, null, 2m)]));
    var keptSoil = lifeSoil.Update(lSoil.Id, lSoil.Revision, lSoilDraft with { Notes = "Sin cambios" });
    var keptSeed = lifeSeeds.Update(lSeed.Id, lSeed.Revision, lSeedDraft with { Notes = "Sin cambios" });
    Check(lifeKeptField is { Name: "Campo baja editado", Active: false } && keptPlot is { Name: "Lote baja editado", Active: false } && keptPlotCrop.Role == "servicio" && lifeKeptPrice.Price == 2m &&
          keptQuote.Notes == "Notas" && keptSoil.Notes == "Sin cambios" && keptSeed.Notes == "Sin cambios", "unchanged inactive references are allowed on update");
    Inactive(() => lifeOps.UpdatePlot(otherPlot.Id, otherPlot.Revision, new PlotDraft("Lote activo", 1m, FieldId: lField.Id)), "plot moved to an inactive field");
    Inactive(() => lifePlotCrops.Update(activePlotCrop.Id, activePlotCrop.Revision, lCrop.Id, "renta", null), "plot crop changed to an inactive crop");
    Inactive(() => lifeProviders.UpdatePrice(otherPrice.Id, otherPrice.Revision, new ProviderPriceDraft(lProvider.Id, null, 2m, "USD", null, new DateOnly(2026, 12, 2), null)),
          "price moved to an inactive provider");
    Inactive(() => lifeSeeds.Update(otherSeed.Id, otherSeed.Revision, lSeedDraft with { ClientId = otherClient.Id, CropId = otherCrop.Id }), "seed analysis moved to an inactive campaign");
    foreach (var entity in new[] { "contractor", "plot", "input", "labor", "stage", "campaign", "crop", "firm", "client", "field", "provider", "recipe", "staff" }) SetFlag(entity, true);

    // round-polish S8: an unreferenced record is deleted with its dependent rows in one transaction; a referenced one is "In use" and
    // nothing changes; a stale revision is a conflict and a missing record not found.
    string Counts() => Text(lifeDb, $"SELECT concat_ws(',', {string.Join(",", activeTables.Concat(["staff", "work_orders", "work_order_plots", "work_order_lines",
        "plot_crops", "plot_campaign_areas", "recipe_lines", "soil_analyses", "soil_analysis_results", "seed_analyses", "quote_comparisons", "quotes", "quote_lines",
        "provider_prices", "client_providers", "import_records"]).Select(table => $"(SELECT count(*) FROM {table})"))})") ?? "";
    void Deleted(string label, Guid id, long revision, Action<Guid, long> delete, Func<bool> exists, string? gone = null)
    {
        var before = Counts();
        Check(Rejected<DomainConflictException>(() => delete(id, revision + 1), $"stale {label}").Message == "Stale revision" && Counts() == before && exists(),
              $"stale {label} delete changed rows");
        Check(Rejected<DomainNotFoundException>(() => delete(Guid.NewGuid(), revision), $"missing {label}").Message == "Record not found", $"missing {label} message");
        delete(id, revision);
        Check(!exists() && Counts() != before && (gone is null || Text(lifeDb, gone) == "0"), $"{label} deleted");
        Check(Rejected<DomainNotFoundException>(() => delete(id, revision), $"deleted {label}").Message == "Record not found", $"{label} deleted twice");
    }
    void InUse(string label, Guid id, long revision, Action<Guid, long> delete)
    {
        var before = Counts();
        Check(Rejected<DomainStateException>(() => delete(id, revision), label).Message == "In use" && Counts() == before, $"{label} changed rows");
    }
    var freeClient = lifeOps.CreateClient(new ClientDraft("Cliente libre"));
    var freeFirm = lifeFirms.List(freeClient.Id).Single();
    InUse("client with its firm", freeClient.Id, freeClient.Revision, lifeOps.DeleteClient);
    Deleted("firm", freeFirm.Id, freeFirm.Revision, lifeFirms.Delete, () => lifeFirms.List().Any(item => item.Id == freeFirm.Id));
    Deleted("client", freeClient.Id, freeClient.Revision, lifeOps.DeleteClient, () => lifeOps.GetClient(freeClient.Id) is not null);
    var freeField = lifeOps.CreateField(lClient.Id, new FieldDraft("Campo libre"));
    var freePlot = lifeOps.CreatePlot(freeField.Id, new PlotDraft("Lote libre", 1m));
    InUse("field with a plot", freeField.Id, freeField.Revision, lifeOps.DeleteField);
    Deleted("plot", freePlot.Id, freePlot.Revision, lifeOps.DeletePlot, () => lifeOps.GetPlot(freePlot.Id) is not null);
    Deleted("field", freeField.Id, freeField.Revision, lifeOps.DeleteField, () => lifeOps.GetField(freeField.Id) is not null);
    var freeCrop = lifeCrops.Create("Cultivo libre");
    Deleted("crop", freeCrop.Id, freeCrop.Revision, lifeCrops.Delete, () => lifeCrops.List().Any(item => item.Id == freeCrop.Id));
    var freeCampaign = lifeCampaigns.Create("Campaña libre");
    Deleted("campaign", freeCampaign.Id, freeCampaign.Revision, lifeCampaigns.Delete, () => lifeCampaigns.List().Any(item => item.Id == freeCampaign.Id));
    var freeLabor = lifeLabors.Create("Labor libre", null);
    Deleted("labor", freeLabor.Id, freeLabor.Revision, lifeLabors.Delete, () => lifeLabors.List().Any(item => item.Id == freeLabor.Id));
    var freeStage = lifeStages.Create("Etapa libre", 98);
    Deleted("stage", freeStage.Id, freeStage.Revision, lifeStages.Delete, () => lifeStages.List().Any(item => item.Id == freeStage.Id));
    var freeContractor = lifeContractors.Create(new ContractorDraft("Contratista libre", null, null, null, null, false));
    Deleted("contractor", freeContractor.Id, freeContractor.Revision, lifeContractors.Delete, () => lifeContractors.List().Any(item => item.Id == freeContractor.Id));
    var freeInput = lifeInputs.Create(new InputDraft("Insumo libre", null, null, null, null, null, "l", null, null, null, false));
    Deleted("input", freeInput.Id, freeInput.Revision, lifeInputs.Delete, () => lifeInputs.List().Any(item => item.Id == freeInput.Id));
    var freeProvider = lifeProviders.Create(new ProviderDraft("Proveedor libre", "insumos", null, null, null, null, null));
    var freeContact = lifeProviders.CreateContact(freeProvider.Id, new ProviderContactDraft("Contacto libre", "ventas", null, null, null));
    InUse("provider with a contact", freeProvider.Id, freeProvider.Revision, lifeProviders.Delete);
    Deleted("contact", freeContact.Id, freeContact.Revision, lifeProviders.DeleteContact, () => lifeProviders.ListContacts().Any(item => item.Id == freeContact.Id));
    Deleted("provider", freeProvider.Id, freeProvider.Revision, lifeProviders.Delete, () => lifeProviders.List().Any(item => item.Id == freeProvider.Id));
    var freeStaff = lifeStaff.Create(new StaffDraft("Persona libre", null, "otro", null, null, null));
    Deleted("staff", freeStaff.Id, freeStaff.Revision, lifeStaff.Delete, () => lifeStaff.Get(freeStaff.Id) is not null);
    var freeRecipe = lifeRecipes.Create(lPlot.Id, lCampaign.Id, lLabor.Id, "presiembra", "Uso libre", "Responsable");
    var freeLine = lifeRecipes.CreateLine(freeRecipe.Id, "Producto libre", 1m, "l/ha");
    var keptLine = lifeRecipes.CreateLine(freeRecipe.Id, "Producto que se va con la receta", 1m, "l/ha");
    Deleted("recipe line", freeLine.Id, freeLine.Revision, lifeRecipes.DeleteLine, () => lifeRecipes.ListLines().Any(item => item.Id == freeLine.Id));
    Deleted("recipe with its lines", freeRecipe.Id, freeRecipe.Revision, lifeRecipes.Delete, () => lifeRecipes.List().Any(item => item.Id == freeRecipe.Id),
        $"SELECT count(*) FROM recipe_lines WHERE id = '{keptLine.Id}'");
    var freeArea = lifeAreas.Create(lPlot.Id, lCampaign.Id, 4m);
    Deleted("plot area", freeArea.Id, freeArea.Revision, lifeAreas.Delete, () => lifeAreas.List().Any(item => item.Id == freeArea.Id));
    Deleted("plot crop", lPlotCrop.Id, keptPlotCrop.Revision, lifePlotCrops.Delete, () => lifePlotCrops.List().Any(item => item.Id == lPlotCrop.Id));
    Deleted("soil analysis with its results", lSoil.Id, keptSoil.Revision, lifeSoil.Delete, () => lifeSoil.Get(lSoil.Id) is not null,
        $"SELECT count(*) FROM soil_analysis_results WHERE analysis_id = '{lSoil.Id}'");
    Deleted("seed analysis", lSeed.Id, keptSeed.Revision, lifeSeeds.Delete, () => lifeSeeds.Get(lSeed.Id) is not null);
    // A quote is deleted with its lines while its comparison is open; the chosen quote is in use, and the rollback keeps its lines.
    var secondQuote = lifeComparisons.AddQuote(lComparison.Id, new QuoteDraft(activeProvider.Id, new DateOnly(2026, 12, 4), "ARS", null,
        [new QuoteLineDraft(null, "Producto libre", 1m, "kg", 1m), new QuoteLineDraft(otherInput.Id, null, 1m, null, 1m)]));
    var lifeDecided = lifeComparisons.Decide(lComparison.Id, lComparison.Revision, keptQuote.Id, "Motivo");
    Check(Rejected<DomainStateException>(() => lifeComparisons.DeleteQuote(secondQuote.Id, secondQuote.Revision), "quote of a decided comparison").Message ==
          "Comparison is not open", "a decided comparison keeps its quotes");
    var lifeReopened = lifeComparisons.Reopen(lComparison.Id, lifeDecided.Revision);
    InUse("chosen quote", keptQuote.Id, keptQuote.Revision, lifeComparisons.DeleteQuote);
    Deleted("quote with its lines", secondQuote.Id, secondQuote.Revision, lifeComparisons.DeleteQuote, () => lifeComparisons.Detail(lComparison.Id)!.Quotes.Any(item => item.Id == secondQuote.Id),
        $"SELECT count(*) FROM quote_lines WHERE quote_id = '{secondQuote.Id}'");
    var decidedAgain = lifeComparisons.Decide(lComparison.Id, lifeReopened.Revision, keptQuote.Id, "Motivo final");
    Deleted("decided comparison with its quotes", lComparison.Id, decidedAgain.Revision, lifeComparisons.Delete, () => lifeComparisons.Detail(lComparison.Id) is not null,
        $"SELECT count(*) FROM quotes WHERE comparison_id = '{lComparison.Id}'");
    // Anything with history is in use: orders (imported ones too), analyses, crops, prices, provenance, accounts.
    var importedContractor = lifeContractors.Create(new ContractorDraft("Contratista importado", null, null, null, null, false));
    var importedInput = lifeInputs.Create(new InputDraft("Insumo importado", null, null, null, null, null, "l", null, null, null, false));
    var importedOrder = lifeOrders.Create(lFirm.Id, lOrderDraft with { ContractorId = importedContractor.Id, Lines = [new WorkOrderLineDraft(importedInput.Id, 1m)] });
    using (var connection = new NpgsqlConnection(lifeDb))
    {
        connection.Open();
        using var import = new NpgsqlCommand($"UPDATE work_orders SET status = 'importada' WHERE id = '{importedOrder.Id}'", connection);
        import.ExecuteNonQuery();
    }
    var provenanceContractor = lifeContractors.Create(new ContractorDraft("Contratista con procedencia", null, null, null, null, false));
    lifeProvenance.RecordOnce("contractor", provenanceContractor.Id, "Contratistas!2", "{}");
    var provenanceClient = lifeOps.CreateClient(new ClientDraft("Cliente con procedencia"));
    lifeFirms.Delete(lifeFirms.List(provenanceClient.Id).Single().Id, 1);
    lifeProvenance.RecordOnce("client", provenanceClient.Id, "Clientes!2", "{}");
    var analysedPlot = lifeOps.CreatePlot(lField.Id, new PlotDraft("Lote con análisis", 1m));
    lifeSoil.Create(analysedPlot.Id, lSoilDraft);
    var croppedPlot = lifeOps.CreatePlot(lField.Id, new PlotDraft("Lote con cultivo", 1m));
    lifePlotCrops.Create(croppedPlot.Id, lCampaign.Id, lCrop.Id, 1, "renta", null);
    var seedCrop = lifeCrops.Create("Cultivo con análisis");
    lifeSeeds.Create(lSeedDraft with { CropId = seedCrop.Id });
    var accountStaff = lifeStaff.Create(new StaffDraft("Persona con cuenta", null, "otro", null, null, null));
    using (var connection = new NpgsqlConnection(lifeDb))
    {
        connection.Open();
        using var account = new NpgsqlCommand($"""
            INSERT INTO identity_accounts(id,email,password_hash,active,security_stamp,staff_id) VALUES ('{Guid.NewGuid()}','persona@example.test','x',true,'s','{accountStaff.Id}')
            """, connection);
        account.ExecuteNonQuery();
    }
    var current = (Client: lifeOps.GetClient(lClient.Id)!, Field: lifeOps.GetField(lField.Id)!, Plot: lifeOps.GetPlot(lPlot.Id)!);
    foreach (var (label, id, revision, delete) in new (string, Guid, long, Action<Guid, long>)[]
    {
        ("client with fields", current.Client.Id, current.Client.Revision, lifeOps.DeleteClient),
        ("client with provenance", provenanceClient.Id, provenanceClient.Revision, lifeOps.DeleteClient),
        ("firm with orders", lFirm.Id, revisions["firm"], lifeFirms.Delete),
        ("field with plots", current.Field.Id, current.Field.Revision, lifeOps.DeleteField),
        ("plot with orders", current.Plot.Id, current.Plot.Revision, lifeOps.DeletePlot),
        ("plot with a soil analysis", analysedPlot.Id, analysedPlot.Revision, lifeOps.DeletePlot),
        ("plot with a crop", croppedPlot.Id, croppedPlot.Revision, lifeOps.DeletePlot),
        ("contractor of an order", lContractor.Id, revisions["contractor"], lifeContractors.Delete),
        ("contractor of an imported order", importedContractor.Id, importedContractor.Revision, lifeContractors.Delete),
        ("contractor with provenance", provenanceContractor.Id, provenanceContractor.Revision, lifeContractors.Delete),
        ("input of an imported order", importedInput.Id, importedInput.Revision, lifeInputs.Delete),
        ("input with a price", lInput.Id, revisions["input"], lifeInputs.Delete),
        ("labor of an order", lLabor.Id, revisions["labor"], lifeLabors.Delete),
        ("stage of an order", lStage.Id, revisions["stage"], lifeStages.Delete),
        ("crop of a seed analysis", seedCrop.Id, seedCrop.Revision, lifeCrops.Delete),
        ("campaign of an order", lCampaign.Id, revisions["campaign"], lifeCampaigns.Delete),
        ("laboratory of a soil analysis", lProvider.Id, revisions["provider"], lifeProviders.Delete),
        ("responsible of an order", lEngineer.Id, revisions["staff"], lifeStaff.Delete),
        ("staff with an account", accountStaff.Id, accountStaff.Revision, lifeStaff.Delete),
    })
        InUse(label, id, revision, delete);
    Check(lifeOrders.Get(importedOrder.Id) is { Status: "importada" } && lifeOrders.Get(lOrder.Id) is not null, "orders are never deleted");

    Console.WriteLine("PASS: isolated PostgreSQL service boundary, validation, hierarchy and its attributes, commercial firms, crops and their seed, plot crops, campaigns, labors, stages, contractors, inputs, plot campaign areas, recipes and work orders with concurrent revisions and numbering, across fields, search, print documents, default client firms, the 010 reference alignment, the 011 providers, contacts, client links, prices and quote comparisons, the 012 soil and seed analyses, the 013 staff and work order responsibles, the 014 user preferences, the 015 accounts, the 016 imported orders with list paging and the import-orders command, the migration runner with its baseline and bootstrap administrator, one email rule for catalogs and accounts, and the 018 deactivation, deletion and provenance paging");
    return 0;
}
finally
{
    using var drop = new NpgsqlCommand(
        $"DROP SCHEMA \"{schema}\" CASCADE; DROP SCHEMA \"{seedSchema}\" CASCADE; DROP SCHEMA \"{runSchema}\" CASCADE; DROP SCHEMA \"{baselineSchema}\" CASCADE; " +
        $"DROP SCHEMA \"{importSchema}\" CASCADE; DROP SCHEMA \"{emailSchema}\" CASCADE; DROP SCHEMA \"{roundSchema}\" CASCADE; " +
        $"DROP SCHEMA \"{lifeSchema}\" CASCADE; DROP SCHEMA \"{lifeSeedSchema}\" CASCADE", admin);
    drop.ExecuteNonQuery();
}
