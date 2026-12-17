namespace AgroOperations.Api.Domain;

// Active comes last and defaults to true, as on every master and catalog record: a deactivated record keeps its history and stays
// listed, and a new reference to it is rejected (RecordRules.InactiveReference).
public sealed record Client(Guid Id, string Name, string? TaxId, string? Producers, string? Email, string? Phone, string? Address, long Revision,
    bool Active = true);
public sealed record Field(Guid Id, Guid ClientId, string Name, string? Tenure, string? Locality, long Revision, bool Active = true);
public sealed record Plot(Guid Id, Guid FieldId, string Name, decimal AreaHectares, string? Code, long Revision, bool Active = true);

/// <summary>
/// Writes replace every attribute: an omitted optional attribute is stored as absent. The parent is the exception:
/// on update, ClientId moves a field to another client and FieldId a plot to another field, and an absent parent keeps
/// the current one; create takes the parent from its own argument and ignores these.
/// </summary>
public sealed record ClientDraft(string Name, string? TaxId = null, string? Producers = null, string? Email = null, string? Phone = null, string? Address = null);
public sealed record FieldDraft(string Name, string? Tenure = null, string? Locality = null, Guid? ClientId = null);
public sealed record PlotDraft(string Name, decimal AreaHectares, string? Code = null, Guid? FieldId = null);

public sealed class DomainValidationException(string message) : Exception(message);
public sealed class DomainConflictException() : Exception("Stale revision");
public sealed class DomainNotFoundException() : Exception("Record not found");
/// <summary>A case-insensitive unique value is already taken; distinct from a stale revision.</summary>
public sealed class DomainDuplicateException(string message = "Duplicate name") : Exception(message);
/// <summary>The record exists and the revision matches, but its state forbids the change.</summary>
public sealed class DomainStateException(string message) : Exception(message);

/// <summary>The messages of the deactivation and deletion rules shared by every master, catalog and dependent record.</summary>
public static class RecordRules
{
    /// <summary>A create or update names a deactivated record it did not reference before (validation, 400).</summary>
    public const string InactiveReference = "Inactive reference";
    /// <summary>A delete of a record another record or an import provenance references (state, 409); deactivate it instead.</summary>
    public const string InUse = "In use";
}

/// <summary>Application boundary. The repository is supplied by the persistence adapter.</summary>
public sealed class OperationsService(IOperationsRepository repository)
{
    private static readonly string[] Tenures = ["propio", "alquiler_fijo", "alquiler_porcentaje"];

    private static string Name(string value) => !string.IsNullOrWhiteSpace(value)
        ? value.Trim() : throw new DomainValidationException("Name is required");

    private static ClientDraft Validated(ClientDraft draft) => new(
        Name(draft.Name), CatalogText.TaxId(draft.TaxId), CatalogText.Optional(draft.Producers),
        CatalogText.Email(draft.Email), CatalogText.Phone(draft.Phone), CatalogText.Optional(draft.Address));

    private static FieldDraft Validated(FieldDraft draft)
    {
        var name = Name(draft.Name);
        var tenure = CatalogText.Optional(draft.Tenure)?.ToLowerInvariant();
        if (tenure is not null && Array.IndexOf(Tenures, tenure) < 0)
            throw new DomainValidationException($"Tenure must be one of: {string.Join(", ", Tenures)}");
        return new(name, tenure, CatalogText.Optional(draft.Locality), draft.ClientId);
    }

    private static PlotDraft Validated(PlotDraft draft)
    {
        var name = Name(draft.Name);
        if (draft.AreaHectares <= 0 || decimal.Round(draft.AreaHectares, 4) != draft.AreaHectares || draft.AreaHectares > 99999999.9999m)
            throw new DomainValidationException("Area must be positive and fit numeric(12,4)");
        var code = CatalogText.Optional(draft.Code);
        if (code is { Length: > 40 }) throw new DomainValidationException("Code must be at most 40 characters");
        return new(name, draft.AreaHectares, code, draft.FieldId);
    }

    public Client CreateClient(ClientDraft client) => repository.CreateClient(Validated(client));
    public Field CreateField(Guid clientId, FieldDraft field) => repository.CreateField(clientId, Validated(field));
    public Plot CreatePlot(Guid fieldId, PlotDraft plot) => repository.CreatePlot(fieldId, Validated(plot));
    public Client UpdateClient(Guid id, long revision, ClientDraft client) => repository.UpdateClient(id, revision, Validated(client));
    public Field UpdateField(Guid id, long revision, FieldDraft field) => repository.UpdateField(id, revision, Validated(field));
    public Plot UpdatePlot(Guid id, long revision, PlotDraft plot) => repository.UpdatePlot(id, revision, Validated(plot));
    public Client? GetClient(Guid id) => repository.GetClient(id);
    public Field? GetField(Guid id) => repository.GetField(id);
    public Plot? GetPlot(Guid id) => repository.GetPlot(id);
    public IReadOnlyList<Client> ListClients() => repository.ListClients();
    /// <summary>Without a client, every field.</summary>
    public IReadOnlyList<Field> ListFields(Guid? clientId = null) => repository.ListFields(clientId);
    /// <summary>Without a field, every plot.</summary>
    public IReadOnlyList<Plot> ListPlots(Guid? fieldId = null) => repository.ListPlots(fieldId);

    public Client SetClientActive(Guid id, long revision, bool active) => repository.SetClientActive(id, revision, active);
    public Field SetFieldActive(Guid id, long revision, bool active) => repository.SetFieldActive(id, revision, active);
    public Plot SetPlotActive(Guid id, long revision, bool active) => repository.SetPlotActive(id, revision, active);
    /// <summary>
    /// Only a record nothing references and no import traces: a client without firms, fields, analyses, comparisons or provider
    /// links, a field without plots, a plot without orders, analyses, crops, areas or recipes.
    /// </summary>
    public void DeleteClient(Guid id, long revision) => repository.DeleteClient(id, revision);
    public void DeleteField(Guid id, long revision) => repository.DeleteField(id, revision);
    public void DeletePlot(Guid id, long revision) => repository.DeletePlot(id, revision);
}

public interface IOperationsRepository
{
    Client CreateClient(ClientDraft client);
    Field CreateField(Guid clientId, FieldDraft field);
    Plot CreatePlot(Guid fieldId, PlotDraft plot);
    Client UpdateClient(Guid id, long revision, ClientDraft client);
    Field UpdateField(Guid id, long revision, FieldDraft field);
    Plot UpdatePlot(Guid id, long revision, PlotDraft plot);
    Client? GetClient(Guid id);
    Field? GetField(Guid id);
    Plot? GetPlot(Guid id);
    IReadOnlyList<Client> ListClients();
    IReadOnlyList<Field> ListFields(Guid? clientId);
    IReadOnlyList<Plot> ListPlots(Guid? fieldId);
    Client SetClientActive(Guid id, long revision, bool active);
    Field SetFieldActive(Guid id, long revision, bool active);
    Plot SetPlotActive(Guid id, long revision, bool active);
    void DeleteClient(Guid id, long revision);
    void DeleteField(Guid id, long revision);
    void DeletePlot(Guid id, long revision);
}
