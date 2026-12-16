using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

namespace AgroOperations.Api.Domain;

/// <summary>Revision 0 means nothing is stored yet. The layout is outside the revision: layout writes never change it.</summary>
public sealed record UserPreferences(string Theme, long Revision)
{
    public PreferenceLayout Layout { get; init; } = PreferenceLayout.Empty;
}

/// <summary>
/// Layout choices per section: whether its create panel is shown or hidden and whether its list shows as a list or as cards.
/// Serialized as {"panels": {section: value}, "views": {section: value}}, each map present only when it has a section, so no
/// choice is {}. Two layouts are equal when they hold the same choices.
/// </summary>
[JsonConverter(typeof(PreferenceLayoutConverter))]
public sealed class PreferenceLayout : IEquatable<PreferenceLayout>
{
    public const int MaxSections = 100;
    public static readonly PreferenceLayout Empty = new(new Dictionary<string, string>(), new Dictionary<string, string>());

    public IReadOnlyDictionary<string, string> Panels { get; }
    public IReadOnlyDictionary<string, string> Views { get; }

    public PreferenceLayout(IReadOnlyDictionary<string, string> panels, IReadOnlyDictionary<string, string> views)
    {
        Panels = new SortedDictionary<string, string>(panels.ToDictionary(), StringComparer.Ordinal);
        Views = new SortedDictionary<string, string>(views.ToDictionary(), StringComparer.Ordinal);
    }

    /// <summary>Reads the stored object; entries that are not string choices are ignored.</summary>
    public static PreferenceLayout Parse(string json)
    {
        using var document = JsonDocument.Parse(json);
        Dictionary<string, string> Map(string name)
        {
            var map = new Dictionary<string, string>();
            if (document.RootElement.ValueKind == JsonValueKind.Object && document.RootElement.TryGetProperty(name, out var entries) &&
                entries.ValueKind == JsonValueKind.Object)
                foreach (var entry in entries.EnumerateObject())
                    if (entry.Value.ValueKind == JsonValueKind.String) map[entry.Name] = entry.Value.GetString()!;
            return map;
        }
        return new(Map("panels"), Map("views"));
    }

    /// <summary>Sets the given choices of one section, keeping every other one; a new section beyond the bound of its map is invalid.</summary>
    public PreferenceLayout With(string section, string? panel, string? view)
    {
        static Dictionary<string, string> Set(IReadOnlyDictionary<string, string> current, string section, string? value)
        {
            var map = current.ToDictionary();
            if (value is null) return map;
            if (!map.ContainsKey(section) && map.Count >= MaxSections) throw new DomainValidationException(UserPreferenceService.InvalidLayout);
            map[section] = value;
            return map;
        }
        return new(Set(Panels, section, panel), Set(Views, section, view));
    }

    public string ToJson() => JsonSerializer.Serialize(this);

    public bool Equals(PreferenceLayout? other) =>
        other is not null && Panels.SequenceEqual(other.Panels) && Views.SequenceEqual(other.Views);
    public override bool Equals(object? obj) => Equals(obj as PreferenceLayout);
    public override int GetHashCode() => HashCode.Combine(Panels.Count, Views.Count);
}

internal sealed class PreferenceLayoutConverter : JsonConverter<PreferenceLayout>
{
    public override PreferenceLayout Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
    {
        using var document = JsonDocument.ParseValue(ref reader);
        return PreferenceLayout.Parse(document.RootElement.GetRawText());
    }

    public override void Write(Utf8JsonWriter writer, PreferenceLayout value, JsonSerializerOptions options)
    {
        writer.WriteStartObject();
        foreach (var (name, map) in new[] { ("panels", value.Panels), ("views", value.Views) })
        {
            if (map.Count == 0) continue;
            writer.WriteStartObject(name);
            foreach (var (section, choice) in map) writer.WriteString(section, choice);
            writer.WriteEndObject();
        }
        writer.WriteEndObject();
    }
}

public interface IUserPreferenceRepository
{
    UserPreferences? Get(string identityEmail);
    /// <summary>Fails with a stale revision when the identity already has preferences.</summary>
    UserPreferences Create(string identityEmail, string theme);
    /// <summary>Fails with a stale revision when the revision differs or the identity has no preferences.</summary>
    UserPreferences Update(string identityEmail, long revision, string theme);
    /// <summary>
    /// Applies change to the stored layout, creating the preferences with the default theme when missing, and keeps the theme and
    /// revision. A change that throws stores nothing.
    /// </summary>
    UserPreferences UpdateLayout(string identityEmail, Func<PreferenceLayout, PreferenceLayout> change);
}

/// <summary>
/// Preferences of the logged-in identity, keyed by its email compared case-insensitively. Light is the default theme and is
/// returned without writing when the identity has stored nothing.
/// </summary>
public sealed class UserPreferenceService(IUserPreferenceRepository repository)
{
    public const string Light = "light";
    public const string InvalidLayout = "Invalid layout";
    private static readonly UserPreferences Defaults = new(Light, 0);
    private static readonly Regex SectionPattern = new("^[a-z0-9-]{1,64}\\z", RegexOptions.CultureInvariant);

    private static string Identity(string? email) => CatalogText.Required(email, "Identity email").ToLowerInvariant();

    private static string Theme(string? value)
    {
        var theme = CatalogText.Optional(value)?.ToLowerInvariant();
        return theme is Light or "dark" ? theme : throw new DomainValidationException("Theme must be light or dark");
    }

    public UserPreferences Get(string? identityEmail) => repository.Get(Identity(identityEmail)) ?? Defaults;

    /// <summary>Revision 0 creates the preferences; any other revision updates them.</summary>
    public UserPreferences Save(string? identityEmail, long revision, string? theme)
    {
        var identity = Identity(identityEmail);
        var validTheme = Theme(theme);
        return revision == 0 ? repository.Create(identity, validTheme) : repository.Update(identity, revision, validTheme);
    }

    /// <summary>
    /// Merges the given choices of one section into the layout, last write wins: panel is shown or hidden, view is list or cards,
    /// and an absent one keeps the stored choice. The section is 1-64 lower-case letters, digits or hyphens and at least one
    /// choice is required; each map holds at most 100 sections. Creates the preferences when missing; never changes the theme
    /// or the revision.
    /// </summary>
    public UserPreferences SaveLayout(string? identityEmail, string? section, string? panel, string? view)
    {
        var identity = Identity(identityEmail);
        if (section is null || !SectionPattern.IsMatch(section) || (panel is null && view is null) ||
            panel is not (null or "shown" or "hidden") || view is not (null or "list" or "cards"))
            throw new DomainValidationException(InvalidLayout);
        return repository.UpdateLayout(identity, layout => layout.With(section, panel, view));
    }
}
