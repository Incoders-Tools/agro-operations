using System.Text;
using System.Text.Json;
using AgroOperations.WorkbookImport;

/// <summary>The Registros order export: invented values only, no database.</summary>
static class OrderExportTests
{
    public static void Run(string directory, Action<string, Dictionary<string, Dictionary<(int Row, int Col), Cell>>> writeWorkbook)
    {
        // Only the Registros sheet exists: the export reads nothing else and needs no database.
        var workbook = Path.Combine(directory, "orders.xlsm");
        writeWorkbook(workbook, new() { ["Registros"] = Sheet("Nº ORDEN") });
        var degreeWorkbook = Path.Combine(directory, "orders-degree.xlsx");
        writeWorkbook(degreeWorkbook, new() { ["Registros"] = Sheet("N° ORDEN") });
        var withoutProducts = Sheet("Nº ORDEN");
        withoutProducts.Remove((1, 31));
        var brokenWorkbook = Path.Combine(directory, "orders-broken.xlsx");
        writeWorkbook(brokenWorkbook, new() { ["Registros"] = withoutProducts });
        var transcript = new StringBuilder();

        var target = Path.Combine(directory, "orders.jsonl");
        var missingValue = Export(null, "--workbook", workbook, "--export-orders");
        Check(missingValue.Code == 2 && missingValue.Err.Contains("Unknown argument"), "missing output file is a usage error");
        var withDryRun = Export(null, "--workbook", workbook, "--export-orders", target, "--dry-run");
        Check(withDryRun.Code == 2 && withDryRun.Err.Contains("--export-orders cannot be combined with --dry-run"), "export refuses --dry-run");
        var withoutWorkbook = Export(null, "--export-orders", target);
        Check(withoutWorkbook.Code == 2 && withoutWorkbook.Err.Contains("--workbook <path>"), "export needs --workbook");
        var missingDirectory = Export(null, "--workbook", workbook, "--export-orders", Path.Combine(directory, "absent", "orders.jsonl"));
        Check(missingDirectory.Code == 2 && missingDirectory.Err.Contains("Output directory not found."), "missing output directory");
        var broken = Export(null, "--workbook", brokenWorkbook, "--export-orders", target);
        Check(broken.Code == 2 && broken.Err.Contains("Expected six PRODUCTO columns in row 1 of Registros, found 5"), "missing product group: " + broken.Err);
        Check(!File.Exists(target), "rejected exports write no file");
        foreach (var rejected in new[] { missingValue, withDryRun, withoutWorkbook, missingDirectory, broken }) transcript.Append(rejected.Out).Append(rejected.Err);

        // A database setting is ignored: the export never connects, not even to a non-loopback host.
        var run = Export("Host=192.0.2.10;Database=none", "--workbook", workbook, "--export-orders", target);
        Check(run.Code == 0 && run.Err == "", "export: " + run.Err);
        var expectedOut = new StringWriter();
        expectedOut.WriteLine("Sheet Registros: 11 rows read, 5 orders written.");
        expectedOut.WriteLine("Rows skipped: non-numeric order number 2, empty firm 1.");
        expectedOut.WriteLine("Products skipped 5, orders without a date 1.");
        Check(run.Out == expectedOut.ToString(), "export counts: " + run.Out);
        transcript.Append(run.Out);
        Check(Directory.GetFiles(directory).Order().SequenceEqual(new[] { brokenWorkbook, degreeWorkbook, workbook, target }.Order()),
            "export writes only its file");

        var bytes = File.ReadAllBytes(target);
        Check(bytes.Length > 3 && !(bytes[0] == 0xEF && bytes[1] == 0xBB && bytes[2] == 0xBF), "UTF-8 without a byte order mark");
        var text = new UTF8Encoding(false, true).GetString(bytes);
        Check(text.EndsWith('\n') && !text.Contains('\r'), "lines end with a line feed");
        var lines = text.TrimEnd('\n').Split('\n');
        Check(lines.Length == 5, "one line per order, found " + lines.Length);
        var orders = lines.Select(line => JsonDocument.Parse(line).RootElement).ToList();
        string[] orderKeys = ["firm", "number", "date", "task", "moment", "contractor", "crop", "rows", "raw"];
        string[] rowKeys = ["row", "field", "plot", "area", "worked", "products"];
        string[] productKeys = ["name", "dose", "unit"];
        foreach (var order in orders)
        {
            Check(order.EnumerateObject().Select(p => p.Name).SequenceEqual(orderKeys), "order keys in the exchange format");
            foreach (var row in order.GetProperty("rows").EnumerateArray())
            {
                Check(row.EnumerateObject().Select(p => p.Name).SequenceEqual(rowKeys), "row keys in the exchange format");
                foreach (var product in row.GetProperty("products").EnumerateArray())
                    Check(product.EnumerateObject().Select(p => p.Name).SequenceEqual(productKeys), "product keys in the exchange format");
            }
        }
        static string Summary(JsonElement order) => $"{order.GetProperty("firm").GetString()}|{order.GetProperty("number").GetInt32()}|"
            + $"{order.GetProperty("date")}|{string.Join(",", order.GetProperty("rows").EnumerateArray().Select(r => r.GetProperty("row").GetInt32()))}";
        Check(orders.Select(Summary).SequenceEqual([
            "Firma Prueba Uno|1709|2025-01-01|2,3,10", "Firma Prueba Dos|7|2026-11-10|4", "Firma Prueba Dos|1709|1900-03-01|7,8",
            "Firma Prueba Uno|12|1900-02-28|9", "Firma Prueba Dos|20||12"]),
            "orders grouped by firm and number in sheet order: " + string.Join(" / ", orders.Select(Summary)));

        // The whole line of a single-row order, byte for byte.
        Check(lines[1] == """{"firm":"Firma Prueba Dos","number":7,"date":"2026-11-10","task":"TAREA PRUEBA DOS","moment":null,"contractor":"PROPIO","crop":null,"rows":[{"row":4,"field":"Campo Dos","plot":"Lote A","area":3,"worked":null,"products":[]}],"raw":{"FECHA":"2026-11-10T00:00:00","Nº ORDEN":"7","FIRMA COMERCIAL":"Firma Prueba Dos","TAREA":"TAREA PRUEBA DOS","CONTRATISTA":"PROPIO","Campo":"Campo Dos","LOTE":"Lote A","HAS":"3"}}""",
            "single-row order line: " + lines[1]);
        var first = orders[0];
        Check(first.GetProperty("task").GetString() == "TAREA PRUEBA UNO" && first.GetProperty("moment").ValueKind == JsonValueKind.Null
              && first.GetProperty("contractor").GetString() == "Contratista Prueba" && first.GetProperty("crop").GetString() == "Cultivo Prueba X1",
            "order fields come from its first row; an Excel error moment is null");
        var firstRows = first.GetProperty("rows").EnumerateArray().ToList();
        Check(firstRows[0].GetRawText() == """{"row":2,"field":"Campo Prueba","plot":"Lote 1","area":25,"worked":14.5,"products":[{"name":"Producto Alfa","dose":1.5,"unit":"Lt"}]}""",
            "zero, blank, error and non-numeric doses and nameless slots are skipped: " + firstRows[0].GetRawText());
        Check(firstRows[1].GetRawText() == """{"row":3,"field":"Campo Prueba","plot":"Lote 2","area":10,"worked":10,"products":[{"name":"Producto Alfa","dose":2,"unit":"Lt"}]}""",
            "second row of the order: " + firstRows[1].GetRawText());
        Check(firstRows[2].GetRawText() == """{"row":10,"field":"Campo Prueba","plot":"Lote 3","area":null,"worked":null,"products":[]}""",
            "a later row joins its order; an error area is null: " + firstRows[2].GetRawText());
        var raw = first.GetProperty("raw");
        Check(raw.GetProperty("FECHA").GetString() == "45658.5" && raw.GetProperty("Nº ORDEN").GetString() == "1709"
              && raw.GetProperty("FIRMA COMERCIAL").GetString() == " Firma Prueba Uno " && raw.GetProperty("Momento").ValueKind == JsonValueKind.Null
              && raw.GetProperty("DOSIS (U)").ValueKind == JsonValueKind.Null && raw.GetProperty("TOTAL").GetString() == "21.75"
              && raw.GetProperty("OBSERVACIONES").GetString() == "nota prueba" && raw.GetProperty("AL").GetString() == "celda sin encabezado",
            "raw keeps every cell of the first row by header text, Excel errors as null: " + raw.GetRawText());
        var third = orders[2];
        Check(third.GetProperty("task").GetString() == "TAREA PRUEBA TRES" && third.GetProperty("moment").GetString() == "MOMENTO PRUEBA"
              && third.GetProperty("contractor").ValueKind == JsonValueKind.Null, "first row of an order with a later date");
        Check(third.GetProperty("rows")[1].GetProperty("products").GetRawText() == """[{"name":"Producto Zeta","dose":0.3,"unit":null}]""",
            "dose rounded to four decimals, missing unit is null");
        Check(orders[3].GetProperty("task").ValueKind == JsonValueKind.Null, "empty task is null");
        Check(orders[4].GetProperty("date").ValueKind == JsonValueKind.Null && orders[4].GetProperty("rows")[0].GetProperty("field").ValueKind == JsonValueKind.Null,
            "an order without a usable date keeps a null date");

        // The degree sign spelling of the order number header reads the same orders.
        var degreeTarget = Path.Combine(directory, "orders-degree.jsonl");
        var degree = Export(null, "--workbook", degreeWorkbook, "--export-orders", degreeTarget);
        Check(degree.Code == 0 && degree.Out == run.Out, "N° ORDEN header: " + degree.Err);
        transcript.Append(degree.Out);
        Check(File.ReadAllText(degreeTarget).Replace("N° ORDEN", "Nº ORDEN") == text, "both header spellings export the same orders");

        // A rerun replaces the file instead of appending to it.
        Check(Export(null, "--workbook", workbook, "--export-orders", target).Code == 0 && File.ReadAllText(target) == text, "rerun replaces the file");

        var console = transcript.ToString();
        foreach (var value in new[] { "firma", "producto alfa", "producto zeta", "campo", "lote", "contratista", "propio", "tarea prueba", "cultivo", "nota", directory })
            Check(!console.Contains(value, StringComparison.OrdinalIgnoreCase), "console output contains no record values or paths");
    }

    // Registros: columns are found by normalised header text, in an order unlike the real sheet; each PRODUCTO header
    // is followed by its DOSIS, UNIDAD and TOTAL columns.
    private static Dictionary<(int Row, int Col), Cell> Sheet(string numberHeader)
    {
        var sheet = new Dictionary<(int Row, int Col), Cell>
        {
            [(1, 0)] = new("FECHA"), [(1, 1)] = new(numberHeader), [(1, 2)] = new("FIRMA COMERCIAL"), [(1, 3)] = new("TAREA"),
            [(1, 4)] = new("Momento"), [(1, 5)] = new("CONTRATISTA"), [(1, 6)] = new(" Campo "), [(1, 7)] = new("LOTE"), [(1, 8)] = new("HAS"),
            [(1, 9)] = new("HAS TAREA"), [(1, 10)] = new("CULTIVO"), [(1, 35)] = new("OBSERVACIONES"),
        };
        for (var g = 0; g < 6; g++)
        {
            sheet[(1, 11 + 4 * g)] = new($"PRODUCTO {g + 1}");
            sheet[(1, 12 + 4 * g)] = new("DOSIS");
            sheet[(1, 13 + 4 * g)] = new("UNIDAD");
            sheet[(1, 14 + 4 * g)] = new("TOTAL");
        }
        void Row(int row, Cell? date, Cell? number, string? firm, string? task = null, Cell? moment = null, string? contractor = null,
            string? field = null, string? plot = null, Cell? area = null, Cell? worked = null, string? crop = null)
        {
            if (date is not null) sheet[(row, 0)] = date;
            if (number is not null) sheet[(row, 1)] = number;
            if (firm is not null) sheet[(row, 2)] = new(firm);
            if (task is not null) sheet[(row, 3)] = new(task);
            if (moment is not null) sheet[(row, 4)] = moment;
            if (contractor is not null) sheet[(row, 5)] = new(contractor, Kind.Inline);
            if (field is not null) sheet[(row, 6)] = new(field);
            if (plot is not null) sheet[(row, 7)] = new(plot);
            if (area is not null) sheet[(row, 8)] = area;
            if (worked is not null) sheet[(row, 9)] = worked;
            if (crop is not null) sheet[(row, 10)] = new(crop);
        }
        void Product(int row, int slot, string? name, Cell? dose, string? unit)
        {
            if (name is not null) sheet[(row, 11 + 4 * slot)] = new(name);
            if (dose is not null) sheet[(row, 12 + 4 * slot)] = dose;
            if (unit is not null) sheet[(row, 13 + 4 * slot)] = new(unit);
        }
        Row(2, Cell.Number("45658.5"), Cell.Number("1709"), " Firma Prueba Uno ", "TAREA PRUEBA UNO", new("#REF!", Kind.Error), "Contratista Prueba",
            "Campo Prueba", "Lote 1", Cell.Number("25"), Cell.Number("14.5"), "Cultivo Prueba X1");
        Product(2, 0, "Producto Alfa", Cell.Number("1.5"), "Lt");
        sheet[(2, 14)] = Cell.Number("21.75");
        Product(2, 1, "Producto Beta", Cell.Number("0"), "cc");
        Product(2, 2, "Producto Gama", new("#VALUE!", Kind.Error), "kg");
        Product(2, 3, "Producto Delta", null, "Lt");
        Product(2, 4, null, Cell.Number("2"), "Lt");
        Product(2, 5, "Producto Epsilon", new("abc"), "Lt");
        sheet[(2, 35)] = new("nota prueba");
        sheet[(2, 37)] = new("celda sin encabezado");
        Row(3, null, Cell.Number("1709"), "FIRMA PRUEBA UNO", "OTRA TAREA", new("OTRO MOMENTO"), field: "Campo Prueba", plot: "Lote 2",
            area: Cell.Number("10"), worked: Cell.Number("10"));
        Product(3, 0, "Producto Alfa", Cell.Number("2"), "Lt");
        Row(4, new("2026-11-10T00:00:00", Kind.Date), Cell.Number("7"), "Firma Prueba Dos", "TAREA PRUEBA DOS", contractor: "PROPIO",
            field: "Campo Dos", plot: "Lote A", area: Cell.Number("3"));
        Row(5, Cell.Number("45658"), new("abc"), "Firma Prueba Dos", "TAREA PRUEBA DOS");
        Row(6, Cell.Number("45658"), Cell.Number("8"), "  ", "TAREA PRUEBA DOS");
        Row(7, null, Cell.Number("1709"), "Firma Prueba Dos", "TAREA PRUEBA TRES", new("MOMENTO PRUEBA"), field: "Campo Dos", plot: "Lote B");
        Row(8, Cell.Number("61"), Cell.Number("1709"), "firma_prueba  dos", field: "Campo Dos", plot: "Lote C");
        Product(8, 2, "Producto Zeta", Cell.Number("0.30000000000000004"), null);
        Row(9, Cell.Number("59"), Cell.Number("12"), "Firma Prueba Uno", field: "Campo Prueba", plot: "Lote 1");
        Row(10, Cell.Number("45700"), Cell.Number("1709"), "Firma Prueba Uno", field: "Campo Prueba", plot: "Lote 3", area: new("#VALUE!", Kind.Error));
        Row(11, Cell.Number("45658"), Cell.Number("3.5"), "Firma Prueba Uno");
        Row(12, new("#VALUE!", Kind.Error), Cell.Number("20"), "Firma Prueba Dos");
        return sheet;
    }

    private static (int Code, string Out, string Err) Export(string? connection, params string[] args)
    {
        var output = new StringWriter();
        var error = new StringWriter();
        var code = WorkbookImporter.Run(args, connection, output, error);
        return (code, output.ToString(), error.ToString());
    }

    private static void Check(bool condition, string label)
    {
        if (!condition) throw new Exception("order export: " + label);
    }
}
