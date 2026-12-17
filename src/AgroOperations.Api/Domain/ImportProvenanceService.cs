namespace AgroOperations.Api.Domain;

public sealed record ImportRecord(Guid Id, string EntityType, Guid EntityId, string SourceReference, bool Verified, string RawPayloadJson);
/// <summary>One page of the filtered records; Total counts every record the filters match.</summary>
public sealed record ImportRecordPage(IReadOnlyList<ImportRecord> Items, int Total);

public interface IImportRecordRepository
{
    ImportRecord? Find(string entityType, Guid entityId);
    ImportRecord Create(string entityType, Guid entityId, string sourceReference, string rawPayloadJson);
    IReadOnlyList<ImportRecord> List();
    /// <summary>
    /// text is contained, without regard to case, in the source reference (sheet and row), the entity type or the row payload; the
    /// entity filters match exactly. Returns at most limit records after skipping offset, newest first, then by id.
    /// </summary>
    ImportRecordPage Page(string? text, string? entityType, Guid? entityId, int limit, int offset);
}

/// <summary>
/// Traces a client/field/plot/contractor/input/work order back to the exact bounded import rows that created it.
/// A record here never proves the underlying values are agronomically verified.
/// </summary>
public sealed class ImportProvenanceService(IImportRecordRepository repository)
{
    private static readonly string[] EntityTypes = ["client", "field", "plot", "contractor", "input", "work_order"];
    public const int DefaultPageSize = 100;
    public const int MaxPageSize = 500;

    private static string EntityType(string entityType) => Array.IndexOf(EntityTypes, entityType) >= 0
        ? entityType : throw new DomainValidationException("Entity type must be client, field, plot, contractor, input or work_order");

    public ImportRecord? Find(string entityType, Guid entityId) => repository.Find(entityType, entityId);

    public ImportRecord RecordOnce(string entityType, Guid entityId, string sourceReference, string rawPayloadJson)
    {
        EntityType(entityType);
        var existing = repository.Find(entityType, entityId);
        if (existing is not null) return existing;
        return repository.Create(entityType, entityId,
            string.IsNullOrWhiteSpace(sourceReference) ? throw new DomainValidationException("Source reference is required") : sourceReference.Trim(),
            rawPayloadJson);
    }

    /// <summary>Every record, for the importers; the API pages them with <see cref="Page"/>.</summary>
    public IReadOnlyList<ImportRecord> List() => repository.List();

    /// <summary>
    /// Pages of limit records (default 100, 1 to 500) after offset (not negative), newest first; anything else is "Invalid page". A blank
    /// q matches every record; an entity type must be one of the traced types and combines with the entity id and q.
    /// </summary>
    public ImportRecordPage Page(string? q = null, int? limit = null, int? offset = null, string? entityType = null, Guid? entityId = null)
    {
        if (limit is < 1 or > MaxPageSize || offset is < 0) throw new DomainValidationException("Invalid page");
        var type = CatalogText.Optional(entityType) is { } value ? EntityType(value) : null;
        return repository.Page(CatalogText.Optional(q), type, entityId, limit ?? DefaultPageSize, offset ?? 0);
    }
}
