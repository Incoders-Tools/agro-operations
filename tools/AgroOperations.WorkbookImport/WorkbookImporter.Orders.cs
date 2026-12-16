using System.Globalization;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Xml;

namespace AgroOperations.WorkbookImport;

/// <summary>
/// Exports the historical work orders of Registros as JSON lines for the API importer, one object per (firm, order number)
/// in sheet order. Reads no other sheet and opens no database; the console shows counts only.
/// </summary>
public static partial class WorkbookImporter
{
    private const int ProductSlots = 6;

    private sealed record RegistrosColumns(int Number, int Date, int Firm, int Task, int Contractor, int Field, int Moment, int Crop,
        int Plot, int Area, int Worked, IReadOnlyList<(int Name, int Dose, int Unit)> Products, Dictionary<int, string> Header);

    private sealed record ExportProduct(string Name, decimal Dose, string? Unit);
    private sealed record ExportRow(int Row, string? Field, string? Plot, decimal? Area, decimal? Worked, List<ExportProduct> Products);
    private sealed record ExportOrder(string Firm, int Number, string? Date, string? Task, string? Moment, string? Contractor, string? Crop,
        List<ExportRow> Rows, Dictionary<string, string?> Raw);

    private static readonly JsonSerializerOptions ExportJson = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };

    private static readonly HashSet<string> ExcelErrors =
        ["#NULL!", "#DIV/0!", "#VALUE!", "#REF!", "#NAME?", "#NUM!", "#N/A", "#GETTING_DATA", "#SPILL!", "#CALC!"];

    private static int ExportOrders(string workbook, string target, TextWriter output, TextWriter error)
    {
        string fullTarget;
        try { fullTarget = Path.GetFullPath(target); }
        catch (Exception e) when (e is ArgumentException or NotSupportedException or PathTooLongException) { return Fail(error, 2, "Output file path is not valid."); }
        if (!Directory.Exists(Path.GetDirectoryName(fullTarget))) return Fail(error, 2, "Output directory not found.");

        SortedDictionary<int, Dictionary<int, string>> sheet;
        RegistrosColumns columns;
        try
        {
            sheet = XlsxSheetReader.Read(workbook, OrderSheetName, keepErrors: true);
            columns = LocateRegistrosColumns(sheet);
        }
        catch (WorkbookFormatException e) { return Fail(error, 2, e.Message); }
        catch (Exception e) when (e is InvalidDataException or IOException or XmlException)
        {
            return Fail(error, 2, "Workbook could not be read as an .xlsx/.xlsm package.");
        }

        string? Cell(Dictionary<int, string> row, int column) =>
            row.TryGetValue(column, out var value) && !IsExcelError(value) && value.Trim() is { Length: > 0 } text ? text : null;
        decimal? Amount(Dictionary<int, string> row, int column) => Number(Cell(row, column)) is { } value ? Plain(value) : null;

        int rowsRead = 0, nonNumeric = 0, emptyFirm = 0, productsSkipped = 0;
        var orders = new List<ExportOrder>();
        var byKey = new Dictionary<(string Firm, int Number), int>();
        foreach (var (row, cells) in sheet.Where(r => r.Key > 1))
        {
            rowsRead++;
            if (Number(Cell(cells, columns.Number)) is not { } value || value != decimal.Truncate(value) || value is < 1m or >= int.MaxValue)
            {
                nonNumeric++;
                continue;
            }
            if (Cell(cells, columns.Firm) is not { } firm)
            {
                emptyFirm++;
                continue;
            }
            var products = new List<ExportProduct>();
            foreach (var slot in columns.Products)
            {
                string? name = Cell(cells, slot.Name), rawDose = Cell(cells, slot.Dose);
                if (Number(rawDose) is > 0m and var dose && name is not null) products.Add(new(name, Plain(dose), Cell(cells, slot.Unit)));
                // A slot with any content that is not exported is counted; a wholly empty slot is not.
                else if (cells.ContainsKey(slot.Name) || cells.ContainsKey(slot.Dose)) productsSkipped++;
            }
            var exportRow = new ExportRow(row, Cell(cells, columns.Field), Cell(cells, columns.Plot), Amount(cells, columns.Area),
                Amount(cells, columns.Worked), products);
            var key = (NameKey(firm), (int)value);
            if (byKey.TryGetValue(key, out var index))
            {
                var order = orders[index];
                order.Rows.Add(exportRow);
                if (order.Date is null && ExcelDate(Cell(cells, columns.Date)) is { } later) orders[index] = order with { Date = later };
                continue;
            }
            // The order's text fields and raw cells come from its first row.
            var raw = RowCells(columns.Header, cells);
            foreach (var cell in raw.Where(c => c.Value is { } text && IsExcelError(text)).ToList()) raw[cell.Key] = null;
            byKey[key] = orders.Count;
            orders.Add(new(firm, (int)value, ExcelDate(Cell(cells, columns.Date)), Cell(cells, columns.Task), Cell(cells, columns.Moment),
                Cell(cells, columns.Contractor), Cell(cells, columns.Crop), [exportRow], raw));
        }

        var lines = new StringBuilder();
        foreach (var order in orders) lines.Append(JsonSerializer.Serialize(order, ExportJson)).Append('\n');
        try { File.WriteAllText(fullTarget, lines.ToString(), new UTF8Encoding(false)); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return Fail(error, 1, "Output file could not be written."); }

        output.WriteLine($"Sheet {OrderSheetName}: {rowsRead} rows read, {orders.Count} orders written.");
        output.WriteLine($"Rows skipped: non-numeric order number {nonNumeric}, empty firm {emptyFirm}.");
        output.WriteLine($"Products skipped {productsSkipped}, orders without a date {orders.Count(o => o.Date is null)}.");
        return 0;
    }

    [GeneratedRegex(@"^PRODUCTO( \d+)?$")]
    private static partial Regex ProductHeader();

    private static RegistrosColumns LocateRegistrosColumns(SortedDictionary<int, Dictionary<int, string>> sheet)
    {
        var header = sheet.TryGetValue(1, out var first) ? first : throw new WorkbookFormatException($"Header row 1 of {OrderSheetName} is empty");
        int Find(string name) => header.Where(h => HeaderKey(h.Value) == HeaderKey(name)).Select(h => h.Key).ToList() switch
        {
            [var column] => column,
            var found => throw new WorkbookFormatException($"Expected one {name} column in row 1 of {OrderSheetName}, found {found.Count}"),
        };
        string Text(int column) => header.TryGetValue(column, out var text) ? HeaderKey(text) : "";
        // Each PRODUCTO header is followed by its DOSIS and UNIDAD columns (then TOTAL, which is not exported).
        var productColumns = header.Where(h => ProductHeader().IsMatch(HeaderKey(h.Value))).Select(h => h.Key).Order().ToList();
        if (productColumns.Count != ProductSlots)
            throw new WorkbookFormatException($"Expected six PRODUCTO columns in row 1 of {OrderSheetName}, found {productColumns.Count}");
        if (productColumns.Any(c => !Text(c + 1).StartsWith("DOSIS", StringComparison.Ordinal) || !Text(c + 2).StartsWith("UNIDAD", StringComparison.Ordinal)))
            throw new WorkbookFormatException($"Each PRODUCTO column in row 1 of {OrderSheetName} must be followed by DOSIS and UNIDAD columns");
        return new(Find("N° ORDEN"), Find("FECHA"), Find("FIRMA COMERCIAL"), Find("TAREA"), Find("CONTRATISTA"), Find("CAMPO"), Find("MOMENTO"),
            Find("CULTIVO"), Find("LOTE"), Find("HAS"), Find("HAS TAREA"), productColumns.Select(c => (c, c + 1, c + 2)).ToList(), header);
    }

    private static bool IsExcelError(string text) => ExcelErrors.Contains(text.Trim().ToUpperInvariant());

    // 1.5000 and 0.30000000000000004 rounded to 1.5 and 0.3: no trailing zeros in the JSON numbers.
    private static decimal Plain(decimal value) => value / 1.0000000000000000000000000000m;

    /// <summary>An ISO date cell or an Excel serial number (fraction = time of day) as yyyy-MM-dd; null otherwise.</summary>
    private static string? ExcelDate(string? text)
    {
        if (text is null) return null;
        if (decimal.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out var serial))
        {
            var day = (int)decimal.Floor(Math.Min(Math.Max(serial, 0m), int.MaxValue));
            // Excel counts a 29 February 1900 that never existed: serials up to 59 start a day later, 60 is no date.
            DateTime? date = day switch
            {
                >= 1 and < 60 => new DateTime(1899, 12, 31).AddDays(day),
                >= 61 and <= 2958465 => new DateTime(1899, 12, 30).AddDays(day),
                _ => null,
            };
            return date?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        }
        string[] formats = ["yyyy-MM-dd", "yyyy-MM-ddTHH:mm", "yyyy-MM-ddTHH:mm:ss", "yyyy-MM-ddTHH:mm:ss.FFFFFFF"];
        return DateTime.TryParseExact(text, formats, CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsed)
            ? parsed.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) : null;
    }
}
