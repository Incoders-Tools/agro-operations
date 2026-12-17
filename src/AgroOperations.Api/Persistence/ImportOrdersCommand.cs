using System.Globalization;
using System.Text.Json;
using AgroOperations.Api.Domain;
using Npgsql;
using NpgsqlTypes;

namespace AgroOperations.Api.Persistence;

/// <summary>
/// `dotnet AgroOperations.Api.dll import-orders [--dry-run]`: reads the workbook's historical work orders as JSON lines on stdin (one
/// order per line, as the WorkbookImport tool exports them) and stores each matched order as an importada order with its original
/// number and unverified provenance, one transaction per order. An order already imported is skipped, so a rerun imports nothing
/// twice; the firms' next numbers are never touched. Missing campaigns and inputs are created, inputs with unverified provenance.
/// --dry-run runs the same work inside one transaction that is rolled back. Reads AGRO_DATABASE; prints only counts, never workbook
/// values. Exits 0 after the summary, 2 on a usage error and 1 on an infrastructure error.
/// </summary>
public static class ImportOrdersCommand
{
    private const string OrderSavepoint = "import_order";

    public static int Run(string[] arguments, TextReader input, TextWriter output, TextWriter error)
    {
        var database = Environment.GetEnvironmentVariable("AGRO_DATABASE");
        if (string.IsNullOrWhiteSpace(database))
        {
            error.WriteLine("AGRO_DATABASE is required");
            return 2;
        }
        try { return Run(arguments, DatabaseConnection.Normalize(database), input, output, error); }
        catch (Exception failure) when (failure is ArgumentException or UriFormatException)
        {
            error.WriteLine($"Import failed: {failure.Message}");
            return 1;
        }
    }

    public static int Run(string[] arguments, string connectionString, TextReader input, TextWriter output, TextWriter error)
    {
        if (arguments is not ([] or ["--dry-run"]))
        {
            error.WriteLine("Usage: import-orders [--dry-run]");
            return 2;
        }
        var dryRun = arguments.Length == 1;
        try
        {
            var counts = Import(connectionString, dryRun, input);
            foreach (var line in counts.Lines()) output.WriteLine(line);
            output.WriteLine(dryRun ? "Dry run: nothing was written." : "Imported orders are marked unverified for human review.");
            return 0;
        }
        catch (Exception failure) when (failure is NpgsqlException or InvalidOperationException or IOException)
        {
            error.WriteLine($"Import failed: {failure.Message}");
            return 1;
        }
    }

    private sealed class Counts
    {
        public int Read, Imported, FirmNotFound, NoPlotMatched, LaborUnknown, ContractorUnknown, NumberCollision, AlreadyImported, Invalid;
        public int UnmatchedRows, DosesDiffer, CampaignsCreated, InputsCreated, LinesSkipped;

        public IEnumerable<string> Lines() =>
        [
            $"Orders read: {Read}", $"Imported: {Imported}", $"Skipped, firm not found: {FirmNotFound}", $"Skipped, no plot matched: {NoPlotMatched}",
            $"Skipped, labor unknown: {LaborUnknown}", $"Skipped, contractor unknown: {ContractorUnknown}", $"Skipped, number collision: {NumberCollision}",
            $"Skipped, already imported: {AlreadyImported}", $"Skipped, invalid: {Invalid}", $"Rows with unmatched plot: {UnmatchedRows}",
            $"Orders with differing doses: {DosesDiffer}", $"Campaigns created: {CampaignsCreated}", $"Inputs created: {InputsCreated}",
            $"Lines skipped: {LinesSkipped}",
        ];

        public void Skipped(Outcome outcome)
        {
            switch (outcome)
            {
                case Outcome.NoPlotMatched: NoPlotMatched++; break;
                case Outcome.LaborUnknown: LaborUnknown++; break;
                case Outcome.ContractorUnknown: ContractorUnknown++; break;
                case Outcome.NumberCollision: NumberCollision++; break;
                case Outcome.AlreadyImported: AlreadyImported++; break;
                default: Invalid++; break;
            }
        }
    }

    private enum Outcome { Imported, NoPlotMatched, LaborUnknown, ContractorUnknown, NumberCollision, AlreadyImported, Invalid }

    private sealed record ProductCells(string? Name, decimal? Dose, string? Unit);
    private sealed record RowCells(int Row, string? Field, string? Plot, decimal Area, decimal Worked, IReadOnlyList<ProductCells> Products);
    private sealed record OrderCells(string Firm, int Number, DateOnly Date, string? Task, string? Moment, string? Contractor, string? Crop,
        IReadOnlyList<RowCells> Rows, string RawJson);
    private sealed record Line(string Key, string Name, decimal Dose, string? RawUnit, int Row);

    /// <summary>The catalogs the orders are matched against, by normalised key; created campaigns and inputs join once their order is stored.</summary>
    private sealed class Catalogs
    {
        public readonly Dictionary<string, (Guid Id, Guid ClientId)> Firms = [];
        public readonly Dictionary<(Guid ClientId, string Field, string Plot), (Guid Id, decimal Area)> Plots = [];
        public readonly Dictionary<string, Guid> Labors = [];
        public readonly Dictionary<string, Guid> Stages = [];
        public readonly List<string> StageNames = [];
        public readonly Dictionary<string, Guid> Contractors = [];
        public readonly Dictionary<string, Guid> Crops = [];
        public readonly Dictionary<string, Guid> Campaigns = [];
        public readonly Dictionary<string, (Guid Id, string Unit)> Inputs = [];
    }

    /// <summary>What one order created or found, counted and cached only once the order is stored.</summary>
    private sealed class Pending
    {
        public readonly Dictionary<string, Guid> Campaigns = [];
        public readonly Dictionary<string, (Guid Id, string Unit)> Inputs = [];
        public bool DosesDiffer;
        public int LinesSkipped;

        public void Apply(Catalogs catalogs, Counts counts)
        {
            foreach (var (key, id) in Campaigns) catalogs.Campaigns[key] = id;
            foreach (var (key, input) in Inputs) catalogs.Inputs[key] = input;
            counts.Imported++;
            counts.CampaignsCreated += Campaigns.Count;
            counts.InputsCreated += Inputs.Count;
            counts.LinesSkipped += LinesSkipped;
            if (DosesDiffer) counts.DosesDiffer++;
        }
    }

    private static Counts Import(string connectionString, bool dryRun, TextReader input)
    {
        var counts = new Counts();
        using var db = new NpgsqlConnection(connectionString);
        db.Open();
        var catalogs = Load(db);
        // A dry run keeps every order in one transaction, each behind a savepoint, and rolls everything back at the end.
        using var dryRunTransaction = dryRun ? db.BeginTransaction() : null;
        while (input.ReadLine() is { } text)
        {
            if (string.IsNullOrWhiteSpace(text)) continue;
            counts.Read++;
            if (Parse(text) is not { } order) { counts.Invalid++; continue; }
            if (!catalogs.Firms.TryGetValue(WorkbookOrderRules.Key(order.Firm), out var firm)) { counts.FirmNotFound++; continue; }
            using var ownTransaction = dryRunTransaction is null ? db.BeginTransaction() : null;
            var transaction = ownTransaction ?? dryRunTransaction!;
            dryRunTransaction?.Save(OrderSavepoint);
            var pending = new Pending();
            Outcome outcome;
            try { outcome = ImportOne(db, transaction, catalogs, order, firm, counts, pending); }
            catch (PostgresException failure) when (failure.SqlState.StartsWith("23", StringComparison.Ordinal))
            {
                // An integrity rule the checks missed: this order is skipped and the import goes on.
                outcome = failure.SqlState == PostgresErrorCodes.UniqueViolation && failure.TableName == "work_orders" ? Outcome.NumberCollision : Outcome.Invalid;
            }
            catch (Exception failure) when (failure is DomainValidationException or DomainDuplicateException)
            {
                outcome = Outcome.Invalid;
            }
            if (outcome == Outcome.Imported)
            {
                ownTransaction?.Commit();
                dryRunTransaction?.Release(OrderSavepoint);
                pending.Apply(catalogs, counts);
            }
            else
            {
                ownTransaction?.Rollback();
                dryRunTransaction?.Rollback(OrderSavepoint);
                counts.Skipped(outcome);
            }
        }
        dryRunTransaction?.Rollback();
        return counts;
    }

    private static Outcome ImportOne(NpgsqlConnection db, NpgsqlTransaction tx, Catalogs catalogs, OrderCells order, (Guid Id, Guid ClientId) firm,
        Counts counts, Pending pending)
    {
        using (var existing = new NpgsqlCommand("""
            SELECT EXISTS(SELECT 1 FROM import_records r WHERE r.entity_type='work_order' AND r.entity_id=w.id)
            FROM work_orders w WHERE w.firm_id=@firm AND w.number=@number
            """, db, tx))
        {
            existing.Parameters.AddWithValue("firm", firm.Id);
            existing.Parameters.AddWithValue("number", order.Number);
            if (existing.ExecuteScalar() is bool imported) return imported ? Outcome.AlreadyImported : Outcome.NumberCollision;
        }
        // Imported numbers stay below the firm's next number, so the numbering of new orders is unchanged. New orders only take
        // numbers from the next one up, so no lock is needed; the unique (firm, number) is the last guard.
        using (var next = new NpgsqlCommand("SELECT next_work_order_number FROM commercial_firms WHERE id=@firm", db, tx))
        {
            next.Parameters.AddWithValue("firm", firm.Id);
            if (order.Number >= (int)next.ExecuteScalar()!) return Outcome.NumberCollision;
        }
        var (laborKey, stageName) = WorkbookOrderRules.LaborAndStage(order.Task, order.Moment, catalogs.StageNames);
        if (laborKey is null || !catalogs.Labors.TryGetValue(laborKey, out var laborId)) return Outcome.LaborUnknown;
        if (!catalogs.Contractors.TryGetValue(WorkbookOrderRules.Key(order.Contractor), out var contractorId)) return Outcome.ContractorUnknown;

        // One plot per matched row (a plot repeated in later rows keeps its first areas); the lines come from the matched rows only.
        var plots = new List<(Guid Id, decimal Area, decimal Worked)>();
        var matchedRows = new List<RowCells>();
        foreach (var row in order.Rows)
        {
            if (!catalogs.Plots.TryGetValue((firm.ClientId, WorkbookOrderRules.Key(row.Field), WorkbookOrderRules.Key(row.Plot)), out var plot))
            {
                counts.UnmatchedRows++;
                continue;
            }
            matchedRows.Add(row);
            if (plots.Any(item => item.Id == plot.Id)) continue;
            var area = row.Area > 0 ? Round(row.Area) : plot.Area;
            var worked = row.Worked > 0 ? Round(row.Worked) : area;
            if (!FitsArea(area) || !FitsArea(worked)) return Outcome.Invalid;
            plots.Add((plot.Id, area, worked));
        }
        if (plots.Count == 0) return Outcome.NoPlotMatched;

        // Distinct products in first-seen order; a product dosed differently on another plot keeps its first dose (engineer question Q2).
        var lines = new List<Line>();
        foreach (var row in matchedRows)
            foreach (var product in row.Products)
            {
                var key = WorkbookOrderRules.Key(product.Name);
                var dose = product.Dose is { } value ? Round(value) : 0m;
                if (key.Length == 0 || !FitsArea(dose))
                {
                    pending.LinesSkipped++;
                    continue;
                }
                if (lines.FirstOrDefault(line => line.Key == key) is { } first)
                {
                    if (first.Dose != dose) pending.DosesDiffer = true;
                    continue;
                }
                lines.Add(new(key, product.Name!.Trim(), dose, product.Unit, row.Row));
            }

        var campaignName = WorkbookOrderRules.CampaignName(order.Date);
        var campaignKey = WorkbookOrderRules.Key(campaignName);
        if (!catalogs.Campaigns.TryGetValue(campaignKey, out var campaignId))
        {
            campaignId = new CampaignCatalog(new TransactionCampaigns(db, tx)).Create(campaignName).Id;
            pending.Campaigns[campaignKey] = campaignId;
        }
        var (cropName, variety) = WorkbookOrderRules.Crop(order.Crop, catalogs.Crops.Keys);
        Guid? cropId = cropName is null ? null : catalogs.Crops[cropName];
        Guid? stageId = stageName is null ? null : catalogs.Stages[stageName];

        var provenance = new ImportProvenanceService(new TransactionImportRecords(db, tx));
        var workedArea = plots.Sum(plot => plot.Worked);
        var stored = new List<(Guid InputId, decimal Dose, string Unit, decimal Total)>();
        foreach (var line in lines)
        {
            var unit = WorkbookOrderRules.Unit(line.RawUnit);
            if (!catalogs.Inputs.TryGetValue(line.Key, out var input) && !pending.Inputs.TryGetValue(line.Key, out input))
            {
                // A product missing from the catalog is created with the row's unit; without a unit it cannot be, so the line is skipped.
                if (unit is null) { pending.LinesSkipped++; continue; }
                var created = new InputCatalog(new TransactionInputs(db, tx)).Create(
                    new InputDraft(line.Name, null, null, null, null, null, unit, null, null, null, false));
                provenance.RecordOnce("input", created.Id, $"Registros!{line.Row}",
                    JsonSerializer.Serialize(new Dictionary<string, string?> { ["PRODUCTO"] = line.Name, ["UNIDAD"] = line.RawUnit }));
                input = (created.Id, created.Unit);
                pending.Inputs[line.Key] = input;
            }
            var total = WorkOrderService.LineTotal(line.Dose, workedArea);
            if (!CatalogText.FitsAmount(total)) { pending.LinesSkipped++; continue; }
            stored.Add((input.Id, line.Dose, unit ?? input.Unit, total));
        }

        var id = Guid.NewGuid();
        using (var insert = new NpgsqlCommand("""
            INSERT INTO work_orders(id,firm_id,number,issued_on,labor_type_id,stage_id,contractor_id,campaign_id,crop_id,variety,status)
            VALUES (@id,@firm,@number,@issuedOn,@labor,@stage,@contractor,@campaign,@crop,@variety,'importada')
            """, db, tx))
        {
            insert.Parameters.AddWithValue("id", id);
            insert.Parameters.AddWithValue("firm", firm.Id);
            insert.Parameters.AddWithValue("number", order.Number);
            insert.Parameters.AddWithValue("issuedOn", order.Date);
            insert.Parameters.AddWithValue("labor", laborId);
            insert.Parameters.Add(Nullable("stage", NpgsqlDbType.Uuid, stageId));
            insert.Parameters.AddWithValue("contractor", contractorId);
            insert.Parameters.AddWithValue("campaign", campaignId);
            insert.Parameters.Add(Nullable("crop", NpgsqlDbType.Uuid, cropId));
            insert.Parameters.Add(Nullable("variety", NpgsqlDbType.Text, variety));
            insert.ExecuteNonQuery();
        }
        foreach (var plot in plots)
        {
            using var insert = new NpgsqlCommand(
                "INSERT INTO work_order_plots(work_order_id,plot_id,area_hectares,worked_area_hectares) VALUES (@order,@plot,@area,@worked)", db, tx);
            insert.Parameters.AddWithValue("order", id);
            insert.Parameters.AddWithValue("plot", plot.Id);
            insert.Parameters.AddWithValue("area", plot.Area);
            insert.Parameters.AddWithValue("worked", plot.Worked);
            insert.ExecuteNonQuery();
        }
        for (var i = 0; i < stored.Count; i++)
        {
            using var insert = new NpgsqlCommand("""
                INSERT INTO work_order_lines(id,work_order_id,position,input_id,dose_per_hectare,unit,total)
                VALUES (@id,@order,@position,@input,@dose,@unit,@total)
                """, db, tx);
            insert.Parameters.AddWithValue("id", Guid.NewGuid());
            insert.Parameters.AddWithValue("order", id);
            insert.Parameters.AddWithValue("position", (short)(i + 1));
            insert.Parameters.AddWithValue("input", stored[i].InputId);
            insert.Parameters.AddWithValue("dose", stored[i].Dose);
            insert.Parameters.AddWithValue("unit", stored[i].Unit);
            insert.Parameters.AddWithValue("total", stored[i].Total);
            insert.ExecuteNonQuery();
        }
        provenance.RecordOnce("work_order", id, $"Registros!{order.Rows.Min(row => row.Row)}-{order.Rows.Max(row => row.Row)}", order.RawJson);
        return Outcome.Imported;
    }

    private static decimal Round(decimal value) => decimal.Round(value, 4, MidpointRounding.AwayFromZero);
    private static bool FitsArea(decimal value) => value > 0 && value <= 99999999.9999m;
    private static NpgsqlParameter Nullable(string name, NpgsqlDbType type, object? value) => new(name, type) { Value = value ?? DBNull.Value };

    private static Catalogs Load(NpgsqlConnection db)
    {
        var catalogs = new Catalogs();
        void Read(string sql, Action<NpgsqlDataReader> read)
        {
            using var command = new NpgsqlCommand(sql, db);
            using var row = command.ExecuteReader();
            while (row.Read()) read(row);
        }
        static string Key(NpgsqlDataReader row, int column) => WorkbookOrderRules.Key(row.GetString(column));
        // Ordered reads, so when two names share a key the first one in name order wins.
        Read("SELECT id,client_id,name FROM commercial_firms ORDER BY name,id", r => catalogs.Firms.TryAdd(Key(r, 2), (r.GetGuid(0), r.GetGuid(1))));
        Read("SELECT f.client_id,f.name,p.name,p.id,p.area_hectares FROM plots p JOIN fields f ON f.id=p.field_id ORDER BY f.name,f.id,p.name,p.id",
            r => catalogs.Plots.TryAdd((r.GetGuid(0), Key(r, 1), Key(r, 2)), (r.GetGuid(3), r.GetDecimal(4))));
        Read("SELECT id,name FROM labor_types ORDER BY name,id", r => catalogs.Labors.TryAdd(Key(r, 1), r.GetGuid(0)));
        Read("SELECT id,name FROM stages ORDER BY sort_order,name,id", r =>
        {
            if (catalogs.Stages.TryAdd(r.GetString(1), r.GetGuid(0))) catalogs.StageNames.Add(r.GetString(1));
        });
        Read("SELECT id,name FROM contractors ORDER BY name,id", r => catalogs.Contractors.TryAdd(Key(r, 1), r.GetGuid(0)));
        Read("SELECT id,name FROM crops ORDER BY name,id", r => catalogs.Crops.TryAdd(r.GetString(1), r.GetGuid(0)));
        Read("SELECT id,name FROM campaigns ORDER BY name,id", r => catalogs.Campaigns.TryAdd(Key(r, 1), r.GetGuid(0)));
        Read("SELECT id,commercial_name,unit FROM inputs ORDER BY commercial_name,id", r => catalogs.Inputs.TryAdd(Key(r, 1), (r.GetGuid(0), r.GetString(2))));
        return catalogs;
    }

    /// <summary>One exchange-format line; null when it is not an object with a firm, a positive number, an ISO date and rows.</summary>
    private static OrderCells? Parse(string line)
    {
        try
        {
            using var document = JsonDocument.Parse(line);
            var root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object || CatalogText.Optional(Text(root, "firm")) is not { } firm) return null;
            if (!root.TryGetProperty("number", out var number) || number.ValueKind != JsonValueKind.Number || !number.TryGetInt32(out var orderNumber) ||
                orderNumber <= 0) return null;
            if (!DateOnly.TryParseExact(Text(root, "date")?.Trim(), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date)) return null;
            if (!root.TryGetProperty("rows", out var rowItems) || rowItems.ValueKind != JsonValueKind.Array) return null;
            var rows = new List<RowCells>();
            foreach (var row in rowItems.EnumerateArray())
            {
                if (row.ValueKind != JsonValueKind.Object || !row.TryGetProperty("row", out var source) || source.ValueKind != JsonValueKind.Number ||
                    !source.TryGetInt32(out var rowNumber)) return null;
                var products = new List<ProductCells>();
                if (row.TryGetProperty("products", out var productItems) && productItems.ValueKind == JsonValueKind.Array)
                    foreach (var product in productItems.EnumerateArray())
                        if (product.ValueKind == JsonValueKind.Object)
                            products.Add(new(Text(product, "name"), Number(product, "dose"), Text(product, "unit")));
                rows.Add(new(rowNumber, Text(row, "field"), Text(row, "plot"), Number(row, "area") ?? 0, Number(row, "worked") ?? 0, products));
            }
            if (rows.Count == 0) return null;
            var raw = root.TryGetProperty("raw", out var cells) && cells.ValueKind is JsonValueKind.Object or JsonValueKind.Array ? cells.GetRawText() : root.GetRawText();
            return new(firm, orderNumber, date, Text(root, "task"), Text(root, "moment"), Text(root, "contractor"), Text(root, "crop"), rows, raw);
        }
        catch (JsonException) { return null; }
    }

    private static string? Text(JsonElement item, string name) => item.TryGetProperty(name, out var value) ? value.ValueKind switch
    {
        JsonValueKind.String => value.GetString(),
        JsonValueKind.Number => value.GetRawText(),
        _ => null,
    } : null;

    // Workbook error cells such as "#VALUE!" are not numbers.
    private static decimal? Number(JsonElement item, string name)
    {
        if (!item.TryGetProperty(name, out var value)) return null;
        if (value.ValueKind == JsonValueKind.Number) return value.TryGetDecimal(out var number) ? number : null;
        return value.ValueKind == JsonValueKind.String &&
            decimal.TryParse(value.GetString(), NumberStyles.Float, CultureInfo.InvariantCulture, out var parsed) ? parsed : null;
    }

    // The catalogs' own validation over writes that share the order's transaction, so a skipped order or a dry run leaves nothing behind.
    private sealed class TransactionCampaigns(NpgsqlConnection db, NpgsqlTransaction tx) : ICampaignRepository
    {
        public Campaign Create(string name)
        {
            using var command = new NpgsqlCommand("INSERT INTO campaigns(id,name) VALUES (@id,@name) RETURNING id,name,revision", db, tx);
            command.Parameters.AddWithValue("id", Guid.NewGuid());
            command.Parameters.AddWithValue("name", name);
            using var row = command.ExecuteReader();
            row.Read();
            return new(row.GetGuid(0), row.GetString(1), row.GetInt64(2));
        }
        public Campaign Update(Guid id, long revision, string name) => throw new NotSupportedException();
        public IReadOnlyList<Campaign> List() => throw new NotSupportedException();
        public Campaign SetActive(Guid id, long revision, bool active) => throw new NotSupportedException();
        public void Delete(Guid id, long revision) => throw new NotSupportedException();
    }

    private sealed class TransactionInputs(NpgsqlConnection db, NpgsqlTransaction tx) : IInputRepository
    {
        public InputProduct Create(InputDraft input)
        {
            using var command = new NpgsqlCommand("INSERT INTO inputs(id,commercial_name,unit) VALUES (@id,@name,@unit) RETURNING id,revision", db, tx);
            command.Parameters.AddWithValue("id", Guid.NewGuid());
            command.Parameters.AddWithValue("name", input.CommercialName);
            command.Parameters.AddWithValue("unit", input.Unit);
            using var row = command.ExecuteReader();
            row.Read();
            return new(row.GetGuid(0), input.CommercialName, null, null, null, null, null, input.Unit, null, null, null, false, row.GetInt64(1));
        }
        public InputProduct Update(Guid id, long revision, InputDraft input) => throw new NotSupportedException();
        public IReadOnlyList<InputProduct> List() => throw new NotSupportedException();
        public InputProduct SetActive(Guid id, long revision, bool active) => throw new NotSupportedException();
        public void Delete(Guid id, long revision) => throw new NotSupportedException();
    }

    private sealed class TransactionImportRecords(NpgsqlConnection db, NpgsqlTransaction tx) : IImportRecordRepository
    {
        public ImportRecord? Find(string entityType, Guid entityId)
        {
            using var command = new NpgsqlCommand(
                "SELECT id,source_reference,verified,raw_payload::text FROM import_records WHERE entity_type=@type AND entity_id=@id", db, tx);
            command.Parameters.AddWithValue("type", entityType);
            command.Parameters.AddWithValue("id", entityId);
            using var row = command.ExecuteReader();
            return row.Read() ? new(row.GetGuid(0), entityType, entityId, row.GetString(1), row.GetBoolean(2), row.GetString(3)) : null;
        }

        public ImportRecord Create(string entityType, Guid entityId, string sourceReference, string rawPayloadJson)
        {
            using var command = new NpgsqlCommand(
                "INSERT INTO import_records(id,entity_type,entity_id,source_reference,raw_payload) VALUES (@id,@type,@entity,@source,@payload) RETURNING id", db, tx);
            command.Parameters.AddWithValue("id", Guid.NewGuid());
            command.Parameters.AddWithValue("type", entityType);
            command.Parameters.AddWithValue("entity", entityId);
            command.Parameters.AddWithValue("source", sourceReference);
            command.Parameters.Add(new NpgsqlParameter("payload", NpgsqlDbType.Jsonb) { Value = rawPayloadJson });
            return new((Guid)command.ExecuteScalar()!, entityType, entityId, sourceReference, false, rawPayloadJson);
        }

        public IReadOnlyList<ImportRecord> List() => throw new NotSupportedException();
        public ImportRecordPage Page(string? text, string? entityType, Guid? entityId, int limit, int offset) => throw new NotSupportedException();
    }
}
