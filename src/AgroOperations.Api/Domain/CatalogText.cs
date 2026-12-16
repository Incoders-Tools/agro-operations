using System.Text.RegularExpressions;

namespace AgroOperations.Api.Domain;

/// <summary>Shared text rules for catalog fields: required values are trimmed, blank optional values are absent.</summary>
internal static class CatalogText
{
    public static string Required(string? value, string field) => !string.IsNullOrWhiteSpace(value)
        ? value.Trim() : throw new DomainValidationException($"{field} is required");

    public static string? Optional(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    public static string? Limited(string? value, int length, string field)
    {
        var text = Optional(value);
        return text is null || text.Length <= length ? text : throw new DomainValidationException($"{field} must be at most {length} characters");
    }

    // The CUIT is stored as its 11 digits; hyphens and spaces are the only accepted separators.
    public static string? TaxId(string? value)
    {
        if (Optional(value) is not { } taxId) return null;
        var digits = taxId.Replace("-", "").Replace(" ", "");
        return digits.Length == 11 && digits.All(char.IsAsciiDigit)
            ? digits : throw new DomainValidationException("CUIT must have 11 digits");
    }

    // One email rule for every form (clients, contractors, providers, contacts, staff and accounts): a local part, one @
    // and a domain with a dot and a top-level part of two or more letters, no spaces. The web form checks the same pattern.
    private static readonly Regex EmailPattern = new(@"^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}\z", RegexOptions.CultureInvariant);

    public static string? Email(string? value)
    {
        if (Optional(value) is not { } email) return null;
        return EmailPattern.IsMatch(email) ? email : throw new DomainValidationException("Invalid email");
    }

    // One phone rule for every form (clients, contractors, providers, contacts and staff): digits, spaces, "+", "-", "(" and ")"
    // with at least 6 digits. The web form types only these characters. Stored values written before the rule are not rewritten.
    public static string? Phone(string? value)
    {
        if (Optional(value) is not { } phone) return null;
        return phone.All(c => char.IsAsciiDigit(c) || c is ' ' or '+' or '-' or '(' or ')') && phone.Count(char.IsAsciiDigit) >= 6
            ? phone : throw new DomainValidationException("Invalid phone");
    }

    public static string? Website(string? value)
    {
        var website = Optional(value);
        return website is null || (website.Length <= 200 && !website.Any(char.IsWhiteSpace))
            ? website : throw new DomainValidationException("Website must be a single address without spaces");
    }

    /// <summary>Money amounts and quantities are stored as numeric(14,4).</summary>
    public static bool FitsAmount(decimal value) => decimal.Round(value, 4) == value && value <= 9999999999.9999m;

    // Prices and quotes are in pesos or dollars, stored upper case.
    public static string Currency(string? value)
    {
        var currency = Optional(value)?.ToUpperInvariant();
        return currency is "ARS" or "USD" ? currency : throw new DomainValidationException("Currency must be ARS or USD");
    }
}
