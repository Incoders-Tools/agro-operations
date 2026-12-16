using System.Text.RegularExpressions;

namespace AgroOperations.Api.Domain;

/// <summary>One answer to an open question of the demo. The author's email is stored but not returned.</summary>
public sealed record EngineerNote(Guid Id, string QuestionKey, string Body, string AuthorName, string AuthorInitials, DateTimeOffset CreatedAt);

public interface IEngineerNoteRepository
{
    /// <summary>
    /// Stores the answer under the author's name: the account's display name, else the name of its staff member or of the staff
    /// member with that email, else the email's local part.
    /// </summary>
    EngineerNote Create(string questionKey, string body, string authorEmail);
    /// <summary>Oldest first.</summary>
    IReadOnlyList<EngineerNote> List(string questionKey);
}

/// <summary>
/// Engineer notes: answers that the engineers reviewing the demo leave on a question shown in a screen, such as whether a
/// contractor offers one or more labors. Answers are append-only; any signed-in identity can read and add them.
/// </summary>
public sealed class EngineerNoteService(IEngineerNoteRepository repository)
{
    public const string InvalidNote = "Invalid note";
    public const int MaxBodyLength = 2000;
    private static readonly Regex KeyPattern = new("^[a-z0-9-]{1,64}\\z", RegexOptions.CultureInvariant);

    private static string Key(string? questionKey) =>
        questionKey is not null && KeyPattern.IsMatch(questionKey) ? questionKey : throw new DomainValidationException(InvalidNote);

    /// <summary>Up to two upper-case letters: the first letters of the first and last words of the name.</summary>
    public static string Initials(string name)
    {
        var words = name.Split([' ', '.', '_', '-'], StringSplitOptions.RemoveEmptyEntries);
        var first = words.Length == 0 ? "" : words[0][..1];
        var last = words.Length < 2 ? "" : words[^1][..1];
        return (first + last).ToUpperInvariant();
    }

    public IReadOnlyList<EngineerNote> List(string? questionKey) => repository.List(Key(questionKey));

    /// <summary>The body is trimmed; blank or longer than 2000 characters is invalid, as is a key outside ^[a-z0-9-]{1,64}$.</summary>
    public EngineerNote Create(string? identityEmail, string? questionKey, string? body)
    {
        var author = CatalogText.Required(identityEmail, "Identity email").ToLowerInvariant();
        var key = Key(questionKey);
        var text = CatalogText.Optional(body);
        if (text is null || text.Length > MaxBodyLength) throw new DomainValidationException(InvalidNote);
        return repository.Create(key, text, author);
    }
}
