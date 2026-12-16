using System.Globalization;
using System.Text;

namespace AgroOperations.Api.Domain;

/// <summary>
/// Matching and mapping rules for the workbook's historical work orders (the Registros sheet): workbook text is compared by its
/// normalised key, units become the catalog's spelling, and the campaign comes from the date.
/// </summary>
public static class WorkbookOrderRules
{
    private const string GroundSprayer = "PULV TERRESTRE";
    private static readonly string GroundSprayerLabor = Key("Pulverización terrestre");

    // The catalog import's spellings, plus the workbook's Lrt; a trailing "/ha" is dropped first, as doses are per hectare.
    private static readonly Dictionary<string, string> Units = new(StringComparer.OrdinalIgnoreCase)
    {
        ["l"] = "l", ["lt"] = "l", ["lrt"] = "l", ["kg"] = "kg", ["cm3"] = "cm3", ["cc"] = "cm3", ["g"] = "g", ["gr"] = "g",
        ["cc/qq"] = "cm3/qq", ["bolsa"] = "bolsa", ["bolsas"] = "bolsa", ["pack"] = "pack", ["unidad"] = "unidad", ["caja"] = "caja", ["cajas"] = "caja",
    };

    /// <summary>Trimmed, upper case, without accents, "_" as a space and runs of spaces collapsed; blank text is "".</summary>
    public static string Key(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return "";
        var plain = new StringBuilder(text.Length);
        foreach (var c in text.Normalize(NormalizationForm.FormD))
            if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark) plain.Append(c == '_' ? ' ' : c);
        return string.Join(' ', plain.ToString().ToUpperInvariant().Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
    }

    /// <summary>The catalog spelling of a workbook unit (Lt/ha is l, cc is cm3); an unknown unit is kept trimmed; blank is absent.</summary>
    public static string? Unit(string? raw)
    {
        if (CatalogText.Optional(raw) is not { } unit) return null;
        var perHectare = unit.EndsWith("/ha", StringComparison.OrdinalIgnoreCase) ? unit[..^3].TrimEnd() : unit;
        return Units.GetValueOrDefault(perHectare) ?? Units.GetValueOrDefault(unit) ?? unit;
    }

    /// <summary>Campaigns run from May 1 to April 30: 2026-11-10 is in "2026-27" and 2026-04-30 in "2025-26".</summary>
    public static string CampaignName(DateOnly date)
    {
        var start = date.Month >= 5 ? date.Year : date.Year - 1;
        return string.Create(CultureInfo.InvariantCulture, $"{start}-{(start + 1) % 100:00}");
    }

    /// <summary>
    /// The labor key and stage name of a TAREA and MOMENTO. "PULV TERRESTRE &lt;stage&gt;" is the labor Pulverización terrestre with that
    /// stage; any other TAREA is the labor of the same key. The stage comes from MOMENTO when it names a stage, else from the TAREA
    /// suffix, else none; "PRE-EMERGENCIA" is Preemergencia. A blank TAREA has no labor.
    /// </summary>
    public static (string? LaborKey, string? Stage) LaborAndStage(string? task, string? moment, IEnumerable<string> stageNames)
    {
        var key = Key(task);
        if (key.Length == 0) return (null, null);
        string? suffix = null;
        var labor = key;
        if (key == GroundSprayer || key.StartsWith(GroundSprayer + " ", StringComparison.Ordinal))
        {
            labor = GroundSprayerLabor;
            suffix = key[GroundSprayer.Length..].Trim();
        }
        var stages = stageNames.ToList();
        return (labor, Stage(moment, stages) ?? Stage(suffix, stages));
    }

    private static string? Stage(string? text, IReadOnlyList<string> stageNames)
    {
        var key = Key(text);
        if (key == "PRE-EMERGENCIA") key = "PREEMERGENCIA";
        return key.Length == 0 ? null : stageNames.FirstOrDefault(name => Key(name) == key);
    }

    /// <summary>
    /// The catalog crop whose key starts the CULTIVO text as whole words, the longest one winning, and the rest of the text as the
    /// variety ("MAIZ NK 855 VIP3" is Maíz and "NK 855 VIP3"). Without a match, no crop and the whole text as the variety.
    /// </summary>
    public static (string? Crop, string? Variety) Crop(string? text, IEnumerable<string> cropNames)
    {
        var key = Key(text);
        if (key.Length == 0) return (null, null);
        var crop = cropNames.Select(name => (Name: name, Key: Key(name)))
            .Where(item => item.Key.Length > 0 && (key == item.Key || key.StartsWith(item.Key + " ", StringComparison.Ordinal)))
            .OrderByDescending(item => item.Key.Length).FirstOrDefault();
        if (crop.Name is null) return (null, text!.Trim());
        var words = text!.Replace('_', ' ').Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
        var variety = string.Join(' ', words.Skip(crop.Key.Split(' ').Length));
        return (crop.Name, variety.Length == 0 ? null : variety);
    }
}
