namespace AgroOperations.Api.Domain;

// Website and Active come last and are optional so callers written before them keep compiling.
public sealed record Contractor(Guid Id, string Name, string? TaxId, string? Phone, string? Email, string? Notes, bool OwnEquipment, long Revision,
    string? Website = null, bool Active = true);
public sealed record ContractorDraft(string Name, string? TaxId, string? Phone, string? Email, string? Notes, bool OwnEquipment, string? Website = null);

public interface IContractorRepository
{
    Contractor Create(ContractorDraft contractor);
    Contractor Update(Guid id, long revision, ContractorDraft contractor);
    IReadOnlyList<Contractor> List();
    Contractor SetActive(Guid id, long revision, bool active);
    void Delete(Guid id, long revision);
}

/// <summary>A contractor performs labors on a work order; "own equipment" marks the client's own machinery.</summary>
public sealed class ContractorCatalog(IContractorRepository repository)
{
    private static ContractorDraft Validated(ContractorDraft draft) => new(
        CatalogText.Required(draft.Name, "Name"), CatalogText.TaxId(draft.TaxId), CatalogText.Phone(draft.Phone),
        CatalogText.Email(draft.Email), CatalogText.Optional(draft.Notes), draft.OwnEquipment, CatalogText.Website(draft.Website));

    public Contractor Create(ContractorDraft contractor) => repository.Create(Validated(contractor));
    public Contractor Update(Guid id, long revision, ContractorDraft contractor) => repository.Update(id, revision, Validated(contractor));
    public IReadOnlyList<Contractor> List() => repository.List();
    public Contractor SetActive(Guid id, long revision, bool active) => repository.SetActive(id, revision, active);
    /// <summary>Only while no order, imported ones included, uses it and no import traces it.</summary>
    public void Delete(Guid id, long revision) => repository.Delete(id, revision);
}
