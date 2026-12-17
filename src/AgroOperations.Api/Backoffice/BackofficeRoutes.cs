using AgroOperations.Api.Domain;
using AgroOperations.Api.Persistence;
using System.Security.Claims;
using Npgsql;

namespace AgroOperations.Api.Backoffice;

/// <summary>
/// Business routes behind a session: the Development local administrator (loopback database only) or personal accounts in a
/// deployed environment, whose database is private to it.
/// </summary>
public static class BackofficeRoutes
{
    /// <summary>Writes need the session's CSRF token in X-Agro-CSRF; reads do not.</summary>
    public static async ValueTask<object?> RequireCsrf(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        if (HttpMethods.IsGet(context.HttpContext.Request.Method)) return await next(context);
        var token = context.HttpContext.Request.Headers["X-Agro-CSRF"].ToString();
        var claim = context.HttpContext.User.FindFirstValue("csrf");
        return string.IsNullOrEmpty(token) || token != claim
            ? Results.StatusCode(403) : await next(context);
    }

    public static void Map(RouteGroupBuilder local, string connectionString, bool loopbackDatabase = true)
    {
        var database = new NpgsqlConnectionStringBuilder(connectionString);
        if (loopbackDatabase && database.Host is not ("127.0.0.1" or "localhost"))
            throw new InvalidOperationException("Local backoffice requires a loopback-only PostgreSQL host");
        // Refuse to advertise a healthy private API if the persisted database rejects these credentials.
        using (var probe = new NpgsqlConnection(connectionString)) probe.Open();
        var operations = new OperationsService(new PostgresOperationsRepository(connectionString));
        var crops = new CropCatalog(new PostgresCropRepository(connectionString));
        var campaigns = new CampaignCatalog(new PostgresCampaignRepository(connectionString));
        var laborTypes = new LaborTypeCatalog(new PostgresLaborTypeRepository(connectionString));
        var plotAreas = new PlotCampaignAreaService(new PostgresPlotCampaignAreaRepository(connectionString));
        var recipes = new RecipeService(new PostgresRecipeRepository(connectionString));
        var stages = new StageCatalog(new PostgresStageRepository(connectionString));
        var contractors = new ContractorCatalog(new PostgresContractorRepository(connectionString));
        var inputs = new InputCatalog(new PostgresInputRepository(connectionString));
        var firms = new CommercialFirmCatalog(new PostgresCommercialFirmRepository(connectionString));
        var plotCrops = new PlotCropService(new PostgresPlotCropRepository(connectionString));
        var provenance = new ImportProvenanceService(new PostgresImportRecordRepository(connectionString));
        var workOrders = new WorkOrderService(new PostgresWorkOrderRepository(connectionString));
        var providers = new ProviderService(new PostgresProviderRepository(connectionString));
        var comparisons = new QuoteComparisonService(new PostgresQuoteComparisonRepository(connectionString));
        var soilAnalyses = new SoilAnalysisService(new PostgresSoilAnalysisRepository(connectionString));
        var seedAnalyses = new SeedAnalysisService(new PostgresSeedAnalysisRepository(connectionString));
        var staff = new StaffCatalog(new PostgresStaffRepository(connectionString));
        var preferences = new UserPreferenceService(new PostgresUserPreferenceRepository(connectionString));
        var notes = new EngineerNoteService(new PostgresEngineerNoteRepository(connectionString));
        var protectedRoutes = local.MapGroup("").RequireAuthorization().AddEndpointFilter(RequireCsrf);
        protectedRoutes.MapGet("/clients", () => Results.Json(operations.ListClients()));
        // Optional parent filters navigate client -> fields -> plots; without one, every row.
        protectedRoutes.MapGet("/fields", (Guid? clientId) => Results.Json(operations.ListFields(clientId)));
        protectedRoutes.MapGet("/plots", (Guid? fieldId) => Results.Json(operations.ListPlots(fieldId)));
        protectedRoutes.MapGet("/commercial-firms", (Guid? clientId) => Results.Json(firms.List(clientId)));
        protectedRoutes.MapGet("/plot-crops", (Guid? plotId) => Results.Json(plotCrops.List(plotId)));
        protectedRoutes.MapGet("/crops", () => Results.Json(crops.List()));
        protectedRoutes.MapGet("/campaigns", () => Results.Json(campaigns.List()));
        protectedRoutes.MapGet("/labor-types", () => Results.Json(laborTypes.List()));
        protectedRoutes.MapGet("/stages", () => Results.Json(stages.List()));
        protectedRoutes.MapGet("/contractors", () => Results.Json(contractors.List()));
        protectedRoutes.MapGet("/inputs", () => Results.Json(inputs.List()));
        protectedRoutes.MapGet("/plot-campaign-areas", () => Results.Json(plotAreas.List()));
        protectedRoutes.MapGet("/recipes", () => Results.Json(recipes.List()));
        protectedRoutes.MapGet("/recipe-lines", () => Results.Json(recipes.ListLines()));
        // Provenance: one page (limit, default 100 and 1 to 500, after offset, not negative; else "Invalid page"), newest first, with the filtered
        // total in X-Total-Count. q is contained, without regard to case, in the source (sheet and row), the entity type or the row; entityType and
        // entityId narrow it to the records of one entity, such as the plot the field notebook shows.
        protectedRoutes.MapGet("/import-records", (HttpContext context, string? q, int? limit, int? offset, string? entityType, Guid? entityId) => Run(() =>
        {
            var page = provenance.Page(q, limit, offset, entityType, entityId);
            context.Response.Headers["X-Total-Count"] = page.Total.ToString(System.Globalization.CultureInfo.InvariantCulture);
            return Results.Json(page.Items);
        }));
        // Work orders: optional firm, status, search (q) and plot filters; an unknown status is rejected rather than matching nothing.
        // The body is one page (limit, default 100 and at most 500, after offset), newest first; X-Total-Count is the filtered total.
        // sort (number, date, firm, client, labor, stage, contractor, field, plot, area or status) and dir (asc or desc) order the whole
        // filtered list before paging; anything else is "Invalid sort".
        protectedRoutes.MapGet("/work-orders", (HttpContext context, Guid? firmId, string? status, string? q, Guid? plotId, int? limit, int? offset,
            string? sort, string? dir) => Run(() =>
        {
            var page = workOrders.Page(firmId, status, q, plotId, limit, offset, sort, dir);
            context.Response.Headers["X-Total-Count"] = page.Total.ToString(System.Globalization.CultureInfo.InvariantCulture);
            return Results.Json(page.Items);
        }));
        protectedRoutes.MapGet("/work-orders/{id:guid}", (Guid id) => Item(workOrders.Get(id)));
        // The print view of one order: display names resolved here and the default PDF file name.
        protectedRoutes.MapGet("/work-orders/{id:guid}/document", (Guid id) => Item(workOrders.Document(id)));
        // The server takes the number from the firm; a client-sent number or firm on update is ignored, and so is a fieldId
        // from bodies written before an order could cover several fields. With a responsibleStaffId the stored responsibleEngineer
        // is that staff member's name; without one, the free text sent.
        protectedRoutes.MapPost("/work-orders", (WorkOrderInput input) => Create(() => workOrders.Create(input.FirmId, input.Draft())));
        protectedRoutes.MapPut("/work-orders/{id:guid}", (Guid id, RevisionWorkOrderInput input) => Change(() => workOrders.Update(id, input.Revision, input.Draft())));
        protectedRoutes.MapPost("/work-orders/{id:guid}/cancel", (Guid id, CancelWorkOrderInput input) => Change(() => workOrders.Cancel(id, input.Revision, input.Reason)));
        protectedRoutes.MapPost("/work-orders/{id:guid}/complete", (Guid id, RevisionOnlyInput input) => Change(() => workOrders.Complete(id, input.Revision)));
        // Providers: input suppliers and service providers. Filters are optional and combine; an unknown kind or status is rejected.
        protectedRoutes.MapGet("/providers", (string? kind) => Change(() => providers.List(kind)));
        protectedRoutes.MapPost("/providers", (ProviderInput input) => Create(() => providers.Create(input.Draft())));
        protectedRoutes.MapPut("/providers/{id:guid}", (Guid id, RevisionProviderInput input) => Change(() => providers.Update(id, input.Revision, input.Draft())));
        protectedRoutes.MapGet("/provider-contacts", (Guid? providerId) => Results.Json(providers.ListContacts(providerId)));
        protectedRoutes.MapPost("/provider-contacts", (ProviderContactInput input) => Create(() => providers.CreateContact(input.ProviderId, input.Draft())));
        // A contact keeps its provider: a providerId sent on update is ignored.
        protectedRoutes.MapPut("/provider-contacts/{id:guid}", (Guid id, RevisionProviderContactInput input) =>
            Change(() => providers.UpdateContact(id, input.Revision, input.Draft())));
        protectedRoutes.MapGet("/client-providers", (Guid? clientId, Guid? providerId) => Results.Json(providers.ListLinks(clientId, providerId)));
        protectedRoutes.MapPost("/client-providers", (ClientProviderInput input) => Create(() => providers.Link(input.ClientId, input.ProviderId)));
        protectedRoutes.MapDelete("/client-providers/{id:guid}", (Guid id) => Remove(() => providers.Unlink(id)));
        protectedRoutes.MapGet("/provider-prices", (Guid? providerId, Guid? inputId) => Results.Json(providers.ListPrices(providerId, inputId)));
        // An omitted unit is the input's unit; on update an omitted providerId or inputId keeps the current one.
        protectedRoutes.MapPost("/provider-prices", (ProviderPriceInput input) => Create(() => providers.CreatePrice(input.Draft())));
        protectedRoutes.MapPut("/provider-prices/{id:guid}", (Guid id, RevisionProviderPriceInput input) => Change(() => providers.UpdatePrice(id, input.Revision, input.Draft())));
        // Quote comparisons: the detail groups every quoted line by product with the cheapest quote per currency.
        protectedRoutes.MapGet("/quote-comparisons", (Guid? clientId, string? status) => Change(() => comparisons.List(clientId, status)));
        protectedRoutes.MapGet("/quote-comparisons/{id:guid}", (Guid id) => Item(comparisons.Detail(id)));
        protectedRoutes.MapPost("/quote-comparisons", (QuoteComparisonInput input) => Create(() => comparisons.Create(input.ClientId, input.Title, input.RequestedOn)));
        protectedRoutes.MapPut("/quote-comparisons/{id:guid}", (Guid id, RevisionQuoteComparisonInput input) =>
            Change(() => comparisons.Update(id, input.Revision, input.Title, input.RequestedOn)));
        protectedRoutes.MapPost("/quote-comparisons/{id:guid}/decide", (Guid id, DecideInput input) =>
            Change(() => comparisons.Decide(id, input.Revision, input.QuoteId, input.Reason)));
        protectedRoutes.MapPost("/quote-comparisons/{id:guid}/reopen", (Guid id, RevisionOnlyInput input) => Change(() => comparisons.Reopen(id, input.Revision)));
        // Quotes replace their lines on update; an omitted providerId keeps the current provider.
        protectedRoutes.MapPost("/quote-comparisons/{id:guid}/quotes", (Guid id, QuoteInput input) => Create(() => comparisons.AddQuote(id, input.Draft())));
        protectedRoutes.MapPut("/quotes/{id:guid}", (Guid id, RevisionQuoteInput input) => Change(() => comparisons.UpdateQuote(id, input.Revision, input.Draft())));
        // Soil analyses: every campaign of the plot, newest sampling first, each with its results; without a plot, every analysis.
        protectedRoutes.MapGet("/soil-analyses", (Guid? plotId) => Results.Json(soilAnalyses.List(plotId)));
        protectedRoutes.MapGet("/soil-analyses/{id:guid}", (Guid id) => Item(soilAnalyses.Get(id)));
        protectedRoutes.MapPost("/soil-analyses", (SoilAnalysisInput input) => Create(() => soilAnalyses.Create(input.PlotId, input.Draft())));
        // Writes replace the results. An analysis never changes plot: a plotId sent on update is ignored.
        protectedRoutes.MapPut("/soil-analyses/{id:guid}", (Guid id, RevisionSoilAnalysisInput input) => Change(() => soilAnalyses.Update(id, input.Revision, input.Draft())));
        // Seed analyses: both filters are optional and combine; newest analysis first.
        protectedRoutes.MapGet("/seed-analyses", (Guid? clientId, Guid? cropId) => Results.Json(seedAnalyses.List(clientId, cropId)));
        protectedRoutes.MapGet("/seed-analyses/{id:guid}", (Guid id) => Item(seedAnalyses.Get(id)));
        protectedRoutes.MapPost("/seed-analyses", (SeedAnalysisInput input) => Create(() => seedAnalyses.Create(input.Draft())));
        protectedRoutes.MapPut("/seed-analyses/{id:guid}", (Guid id, RevisionSeedAnalysisInput input) => Change(() => seedAnalyses.Update(id, input.Revision, input.Draft())));
        // Staff: company personnel, deactivated when they leave (deleted only while no order or account references them). Filters are optional
        // and combine; an unknown role is rejected.
        protectedRoutes.MapGet("/staff", (string? role, bool? active) => Change(() => staff.List(role, active)));
        protectedRoutes.MapGet("/staff/{id:guid}", (Guid id) => Item(staff.Get(id)));
        protectedRoutes.MapPost("/staff", (StaffInput input) => Create(() => staff.Create(input.Draft())));
        protectedRoutes.MapPut("/staff/{id:guid}", (Guid id, RevisionStaffInput input) => Change(() => staff.Update(id, input.Revision, input.Draft())));
        // Preferences of the logged-in identity, keyed by the session's email: without stored ones, light at revision 0 with an
        // empty layout (nothing is written).
        // Revision 0 creates them; any other revision updates them.
        protectedRoutes.MapGet("/me/preferences", (ClaimsPrincipal principal) => Change(() => preferences.Get(principal.FindFirstValue(ClaimTypes.NameIdentifier))));
        protectedRoutes.MapPut("/me/preferences", (ClaimsPrincipal principal, PreferencesInput input) =>
            Change(() => preferences.Save(principal.FindFirstValue(ClaimTypes.NameIdentifier), input.Revision, input.Theme)));
        // Layout choices of one section, last write wins and outside the theme revision: a null panel or view keeps the stored one.
        // Returns the full preferences, creating them with the defaults when missing.
        protectedRoutes.MapPut("/me/preferences/layout", (ClaimsPrincipal principal, LayoutInput input) =>
            Change(() => preferences.SaveLayout(principal.FindFirstValue(ClaimTypes.NameIdentifier), input.Section, input.Panel, input.View)));
        // Engineer notes: answers to a question key, oldest first; any signed-in identity reads and adds them as itself.
        protectedRoutes.MapGet("/engineer-notes", (string? question) => Change(() => notes.List(question)));
        protectedRoutes.MapPost("/engineer-notes", (ClaimsPrincipal principal, EngineerNoteInput input) =>
            Create(() => notes.Create(principal.FindFirstValue(ClaimTypes.NameIdentifier), input.QuestionKey, input.Body)));
        protectedRoutes.MapGet("/clients/{id:guid}", (Guid id) => Item(operations.GetClient(id)));
        protectedRoutes.MapGet("/fields/{id:guid}", (Guid id) => Item(operations.GetField(id)));
        protectedRoutes.MapGet("/plots/{id:guid}", (Guid id) => Item(operations.GetPlot(id)));
        // Client, field and plot attributes are optional, so the older name-only payloads keep working.
        protectedRoutes.MapPost("/clients", (ClientInput input) => Create(() => operations.CreateClient(input.Draft())));
        protectedRoutes.MapPost("/fields", (FieldInput input) => Create(() => operations.CreateField(input.ClientId, input.Draft())));
        protectedRoutes.MapPost("/plots", (PlotInput input) => Create(() => operations.CreatePlot(input.FieldId, input.Draft())));
        protectedRoutes.MapPost("/commercial-firms", (FirmInput input) => Create(() => firms.Create(input.ClientId, input.Name, input.TaxId)));
        protectedRoutes.MapPost("/plot-crops", (PlotCropInput input) =>
            Create(() => plotCrops.Create(input.PlotId, input.CampaignId, input.CropId, input.Position, input.Role, input.Variety,
                input.GrainYieldKgHa, input.ForageBiomassKgHa)));
        protectedRoutes.MapPost("/crops", (NameInput input) => Create(() => crops.Create(input.Name)));
        protectedRoutes.MapPost("/campaigns", (NameInput input) => Create(() => campaigns.Create(input.Name)));
        protectedRoutes.MapPost("/labor-types", (LaborInput input) =>
            Create(() => laborTypes.Create(input.Name, input.Abbreviation, input.Category, input.Description)));
        protectedRoutes.MapPost("/stages", (StageInput input) => Create(() => stages.Create(input.Name, input.SortOrder)));
        protectedRoutes.MapPost("/contractors", (ContractorInput input) => Create(() => contractors.Create(input.Draft())));
        protectedRoutes.MapPost("/inputs", (InputInput input) => Create(() => inputs.Create(input.Draft())));
        protectedRoutes.MapPost("/plot-campaign-areas", (PlotCampaignAreaInput input) =>
            Create(() => plotAreas.Create(input.PlotId, input.CampaignId, input.AreaHectares)));
        protectedRoutes.MapPost("/recipes", (RecipeInput input) =>
            Create(() => recipes.Create(input.PlotId, input.CampaignId, input.LaborTypeId, input.Stage, input.TargetUse, input.ResponsibleEngineer)));
        protectedRoutes.MapPost("/recipe-lines", (RecipeLineInput input) =>
            Create(() => recipes.CreateLine(input.RecipeId, input.ProductName, input.DoseValue, input.DoseUnit)));
        // PUT is a full replace: an optional attribute omitted from the body is stored as absent (null). Exception: a field's
        // clientId and a plot's fieldId move it when sent and keep the current parent when omitted.
        protectedRoutes.MapPut("/clients/{id:guid}", (Guid id, RevisionClientInput input) => Change(() => operations.UpdateClient(id, input.Revision, input.Draft())));
        protectedRoutes.MapPut("/fields/{id:guid}", (Guid id, RevisionFieldInput input) => Change(() => operations.UpdateField(id, input.Revision, input.Draft())));
        protectedRoutes.MapPut("/plots/{id:guid}", (Guid id, RevisionPlotInput input) => Change(() => operations.UpdatePlot(id, input.Revision, input.Draft())));
        // A firm keeps its client, and a plot crop keeps its plot, campaign and position: the bodies carry none of them.
        // Exception to the full-replace rule: an omitted nextWorkOrderNumber keeps the stored one, so a rename never renumbers.
        protectedRoutes.MapPut("/commercial-firms/{id:guid}", (Guid id, RevisionFirmInput input) =>
            Change(() => firms.Update(id, input.Revision, input.Name, input.TaxId, input.NextWorkOrderNumber)));
        protectedRoutes.MapPut("/plot-crops/{id:guid}", (Guid id, RevisionPlotCropInput input) =>
            Change(() => plotCrops.Update(id, input.Revision, input.CropId, input.Role, input.Variety, input.GrainYieldKgHa, input.ForageBiomassKgHa)));
        protectedRoutes.MapPut("/crops/{id:guid}", (Guid id, RevisionNameInput input) => Change(() => crops.Update(id, input.Revision, input.Name)));
        protectedRoutes.MapPut("/campaigns/{id:guid}", (Guid id, RevisionNameInput input) => Change(() => campaigns.Update(id, input.Revision, input.Name)));
        protectedRoutes.MapPut("/labor-types/{id:guid}", (Guid id, RevisionLaborInput input) =>
            Change(() => laborTypes.Update(id, input.Revision, input.Name, input.Abbreviation, input.Category, input.Description)));
        protectedRoutes.MapPut("/stages/{id:guid}", (Guid id, RevisionStageInput input) => Change(() => stages.Update(id, input.Revision, input.Name, input.SortOrder)));
        protectedRoutes.MapPut("/contractors/{id:guid}", (Guid id, RevisionContractorInput input) => Change(() => contractors.Update(id, input.Revision, input.Draft())));
        protectedRoutes.MapPut("/inputs/{id:guid}", (Guid id, RevisionInputInput input) => Change(() => inputs.Update(id, input.Revision, input.Draft())));
        protectedRoutes.MapPut("/plot-campaign-areas/{id:guid}", (Guid id, RevisionAreaInput input) =>
            Change(() => plotAreas.Update(id, input.Revision, input.AreaHectares)));
        protectedRoutes.MapPut("/recipes/{id:guid}", (Guid id, RevisionRecipeInput input) =>
            Change(() => recipes.Update(id, input.Revision, input.Stage, input.TargetUse, input.ResponsibleEngineer)));
        protectedRoutes.MapPut("/recipe-lines/{id:guid}", (Guid id, RevisionRecipeLineInput input) =>
            Change(() => recipes.UpdateLine(id, input.Revision, input.ProductName, input.DoseValue, input.DoseUnit)));

        // Deactivation: PUT /<route>/{id}/active with { active, revision } returns the record. A deactivated record stays listed with its
        // flag; a create or update that names it as a new reference is 400 "Inactive reference", an unchanged reference is kept.
        // Deletion: DELETE /<route>/{id}?revision=<n> is 204, with the record's dependent rows (results, lines, quotes) in one transaction;
        // a record that anything else references, imported orders and import provenance included, is 409 "In use". Both are
        // revision-guarded ("Stale revision"). Work orders are never deleted; accounts keep their own deactivation.
        void Active<T>(string route, Func<Guid, long, bool, T> setActive) => protectedRoutes.MapPut($"/{route}/{{id:guid}}/active", (Guid id, ActiveInput input) =>
            Change(() => setActive(id, input.Revision, input.Active ?? throw new DomainValidationException("Active is required"))));
        void Deletable(string route, Action<Guid, long> delete) => protectedRoutes.MapDelete($"/{route}/{{id:guid}}", (Guid id, long? revision) =>
            Remove(() => delete(id, revision ?? throw new DomainValidationException("Revision is required"))));
        Active("clients", operations.SetClientActive);
        Active("commercial-firms", firms.SetActive);
        Active("fields", operations.SetFieldActive);
        Active("plots", operations.SetPlotActive);
        Active("inputs", inputs.SetActive);
        Active("contractors", contractors.SetActive);
        Active("labor-types", laborTypes.SetActive);
        Active("stages", stages.SetActive);
        Active("crops", crops.SetActive);
        Active("campaigns", campaigns.SetActive);
        Active("providers", providers.SetActive);
        Active("provider-contacts", providers.SetContactActive);
        Active("recipes", recipes.SetActive);
        Active("staff", staff.SetActive);
        Deletable("clients", operations.DeleteClient);
        Deletable("commercial-firms", firms.Delete);
        Deletable("fields", operations.DeleteField);
        Deletable("plots", operations.DeletePlot);
        Deletable("inputs", inputs.Delete);
        Deletable("contractors", contractors.Delete);
        Deletable("labor-types", laborTypes.Delete);
        Deletable("stages", stages.Delete);
        Deletable("crops", crops.Delete);
        Deletable("campaigns", campaigns.Delete);
        Deletable("providers", providers.Delete);
        Deletable("provider-contacts", providers.DeleteContact);
        Deletable("recipes", recipes.Delete);
        Deletable("staff", staff.Delete);
        Deletable("soil-analyses", soilAnalyses.Delete);
        Deletable("seed-analyses", seedAnalyses.Delete);
        Deletable("plot-crops", plotCrops.Delete);
        Deletable("plot-campaign-areas", plotAreas.Delete);
        Deletable("recipe-lines", recipes.DeleteLine);
        Deletable("quote-comparisons", comparisons.Delete);
        Deletable("quotes", comparisons.DeleteQuote);
    }

    private static IResult Item<T>(T? item) where T : class => item is null ? Results.NotFound() : Results.Json(item);
    private static IResult Create<T>(Func<T> action) => Run(() => Results.Json(action(), statusCode: 201));
    private static IResult Change<T>(Func<T> action) => Run(() => Results.Json(action(), statusCode: 200));
    private static IResult Remove(Action action) => Run(() => { action(); return Results.NoContent(); });
    internal static IResult Run(Func<IResult> action)
    {
        try { return action(); }
        catch (DomainValidationException error) { return Results.BadRequest(new { error = error.Message }); }
        catch (DomainNotFoundException) { return Results.NotFound(new { error = "Record not found" }); }
        catch (DomainConflictException) { return Results.Conflict(new { error = "Stale revision" }); }
        catch (DomainDuplicateException error) { return Results.Conflict(new { error = error.Message }); }
        catch (DomainStateException error) { return Results.Conflict(new { error = error.Message }); }
    }
    public sealed record NameInput(string Name);
    public sealed record RevisionNameInput(string Name, long Revision);
    public sealed record ClientInput(string Name, string? TaxId, string? Producers, string? Email, string? Phone, string? Address)
    {
        public ClientDraft Draft() => new(Name, TaxId, Producers, Email, Phone, Address);
    }
    public sealed record RevisionClientInput(string Name, string? TaxId, string? Producers, string? Email, string? Phone, string? Address, long Revision)
    {
        public ClientDraft Draft() => new(Name, TaxId, Producers, Email, Phone, Address);
    }
    public sealed record FieldInput(Guid ClientId, string Name, string? Tenure, string? Locality)
    {
        public FieldDraft Draft() => new(Name, Tenure, Locality);
    }
    public sealed record RevisionFieldInput(string Name, string? Tenure, string? Locality, long Revision, Guid? ClientId)
    {
        public FieldDraft Draft() => new(Name, Tenure, Locality, ClientId);
    }
    public sealed record PlotInput(Guid FieldId, string Name, decimal AreaHectares, string? Code)
    {
        public PlotDraft Draft() => new(Name, AreaHectares, Code);
    }
    public sealed record RevisionPlotInput(string Name, decimal AreaHectares, string? Code, long Revision, Guid? FieldId)
    {
        public PlotDraft Draft() => new(Name, AreaHectares, Code, FieldId);
    }
    public sealed record FirmInput(Guid ClientId, string Name, string? TaxId);
    public sealed record RevisionFirmInput(string Name, string? TaxId, long Revision, int? NextWorkOrderNumber);
    public sealed record WorkOrderInput(Guid FirmId, DateOnly? IssuedOn, Guid LaborTypeId, Guid? StageId, Guid ContractorId,
        Guid? CampaignId, Guid? CropId, string? Variety, string? Observations, string? ResponsibleEngineer,
        WorkOrderPlotDraft[]? Plots, WorkOrderLineDraft[]? Lines, Guid? ResponsibleStaffId)
    {
        public WorkOrderDraft Draft() => new(IssuedOn, LaborTypeId, StageId, ContractorId, CampaignId, CropId, Variety, Observations,
            ResponsibleEngineer, Plots, Lines, ResponsibleStaffId);
    }
    public sealed record RevisionWorkOrderInput(DateOnly? IssuedOn, Guid LaborTypeId, Guid? StageId, Guid ContractorId,
        Guid? CampaignId, Guid? CropId, string? Variety, string? Observations, string? ResponsibleEngineer,
        WorkOrderPlotDraft[]? Plots, WorkOrderLineDraft[]? Lines, long Revision, Guid? ResponsibleStaffId)
    {
        public WorkOrderDraft Draft() => new(IssuedOn, LaborTypeId, StageId, ContractorId, CampaignId, CropId, Variety, Observations,
            ResponsibleEngineer, Plots, Lines, ResponsibleStaffId);
    }
    // An omitted active flag is true, so a new staff member is active unless the body says otherwise.
    public sealed record StaffInput(string? FullName, string? Title, string? Role, string? LicenseNumber, string? Email, string? Phone, bool? Active,
        string? Notes)
    {
        public StaffDraft Draft() => new(FullName, Title, Role, LicenseNumber, Email, Phone, Active ?? true, Notes);
    }
    public sealed record RevisionStaffInput(string? FullName, string? Title, string? Role, string? LicenseNumber, string? Email, string? Phone, bool? Active,
        string? Notes, long Revision)
    {
        public StaffDraft Draft() => new(FullName, Title, Role, LicenseNumber, Email, Phone, Active ?? true, Notes);
    }
    public sealed record PreferencesInput(string? Theme, long Revision);
    public sealed record LayoutInput(string? Section, string? Panel, string? View);
    public sealed record EngineerNoteInput(string? QuestionKey, string? Body);
    public sealed record CancelWorkOrderInput(long Revision, string? Reason);
    public sealed record RevisionOnlyInput(long Revision);
    public sealed record ActiveInput(bool? Active, long Revision);
    public sealed record PlotCropInput(Guid PlotId, Guid CampaignId, Guid CropId, short Position, string Role, string? Variety,
        decimal? GrainYieldKgHa, decimal? ForageBiomassKgHa);
    public sealed record RevisionPlotCropInput(Guid CropId, string Role, string? Variety, long Revision, decimal? GrainYieldKgHa, decimal? ForageBiomassKgHa);
    public sealed record PlotCampaignAreaInput(Guid PlotId, Guid CampaignId, decimal AreaHectares);
    public sealed record RevisionAreaInput(decimal AreaHectares, long Revision);
    public sealed record RecipeInput(Guid PlotId, Guid CampaignId, Guid LaborTypeId, string Stage, string TargetUse, string ResponsibleEngineer);
    public sealed record RevisionRecipeInput(string Stage, string TargetUse, string ResponsibleEngineer, long Revision);
    public sealed record RecipeLineInput(Guid RecipeId, string ProductName, decimal DoseValue, string DoseUnit);
    public sealed record RevisionRecipeLineInput(string ProductName, decimal DoseValue, string DoseUnit, long Revision);
    public sealed record LaborInput(string Name, string? Abbreviation, string? Category, string? Description);
    public sealed record RevisionLaborInput(string Name, string? Abbreviation, long Revision, string? Category, string? Description);
    public sealed record StageInput(string Name, int SortOrder);
    public sealed record RevisionStageInput(string Name, int SortOrder, long Revision);
    public sealed record ContractorInput(string Name, string? TaxId, string? Phone, string? Email, string? Notes, bool OwnEquipment, string? Website)
    {
        public ContractorDraft Draft() => new(Name, TaxId, Phone, Email, Notes, OwnEquipment, Website);
    }
    public sealed record RevisionContractorInput(string Name, string? TaxId, string? Phone, string? Email, string? Notes, bool OwnEquipment, long Revision, string? Website)
    {
        public ContractorDraft Draft() => new(Name, TaxId, Phone, Email, Notes, OwnEquipment, Website);
    }
    public sealed record ProviderInput(string Name, string? Kind, string? TaxId, string? Website, string? Phone, string? Email, string? Notes)
    {
        public ProviderDraft Draft() => new(Name, Kind, TaxId, Website, Phone, Email, Notes);
    }
    public sealed record RevisionProviderInput(string Name, string? Kind, string? TaxId, string? Website, string? Phone, string? Email, string? Notes, long Revision)
    {
        public ProviderDraft Draft() => new(Name, Kind, TaxId, Website, Phone, Email, Notes);
    }
    public sealed record ProviderContactInput(Guid ProviderId, string Name, string? Role, string? Phone, string? Email, string? Notes)
    {
        public ProviderContactDraft Draft() => new(Name, Role, Phone, Email, Notes);
    }
    public sealed record RevisionProviderContactInput(string Name, string? Role, string? Phone, string? Email, string? Notes, long Revision)
    {
        public ProviderContactDraft Draft() => new(Name, Role, Phone, Email, Notes);
    }
    public sealed record ClientProviderInput(Guid ClientId, Guid ProviderId);
    public sealed record ProviderPriceInput(Guid ProviderId, Guid InputId, decimal Price, string? Currency, string? Unit, DateOnly? ValidOn, string? Notes)
    {
        public ProviderPriceDraft Draft() => new(ProviderId, InputId, Price, Currency, Unit, ValidOn, Notes);
    }
    public sealed record RevisionProviderPriceInput(Guid? ProviderId, Guid? InputId, decimal Price, string? Currency, string? Unit, DateOnly? ValidOn, string? Notes,
        long Revision)
    {
        public ProviderPriceDraft Draft() => new(ProviderId, InputId, Price, Currency, Unit, ValidOn, Notes);
    }
    public sealed record QuoteComparisonInput(Guid ClientId, string? Title, DateOnly? RequestedOn);
    public sealed record RevisionQuoteComparisonInput(string? Title, DateOnly? RequestedOn, long Revision);
    public sealed record DecideInput(Guid QuoteId, string? Reason, long Revision);
    public sealed record QuoteInput(Guid ProviderId, DateOnly? ReceivedOn, string? Currency, string? Notes, QuoteLineDraft[]? Lines)
    {
        public QuoteDraft Draft() => new(ProviderId, ReceivedOn, Currency, Notes, Lines);
    }
    public sealed record RevisionQuoteInput(Guid? ProviderId, DateOnly? ReceivedOn, string? Currency, string? Notes, QuoteLineDraft[]? Lines, long Revision)
    {
        public QuoteDraft Draft() => new(ProviderId, ReceivedOn, Currency, Notes, Lines);
    }
    public sealed record SoilAnalysisInput(Guid PlotId, Guid? CampaignId, DateOnly? SampledOn, DateOnly? AnalyzedOn, Guid? LaboratoryId, string? SamplingMethod,
        string? SamplingDetail, string? MapLink, string? Notes, SoilResultDraft[]? Results)
    {
        public SoilAnalysisDraft Draft() => new(CampaignId, SampledOn, AnalyzedOn, LaboratoryId, SamplingMethod, SamplingDetail, MapLink, Notes, Results);
    }
    public sealed record RevisionSoilAnalysisInput(Guid? CampaignId, DateOnly? SampledOn, DateOnly? AnalyzedOn, Guid? LaboratoryId, string? SamplingMethod,
        string? SamplingDetail, string? MapLink, string? Notes, SoilResultDraft[]? Results, long Revision)
    {
        public SoilAnalysisDraft Draft() => new(CampaignId, SampledOn, AnalyzedOn, LaboratoryId, SamplingMethod, SamplingDetail, MapLink, Notes, Results);
    }
    public sealed record SeedAnalysisInput(Guid? ClientId, Guid? CropId, string? Variety, Guid? CampaignId, DateOnly? AnalyzedOn, Guid? LaboratoryId,
        decimal? ThousandSeedWeightG, decimal? GerminationTreatedPct, decimal? AbnormalTreatedPct, decimal? DeadTreatedPct, decimal? HardTreatedPct,
        decimal? GerminationUntreatedPct, decimal? AbnormalUntreatedPct, decimal? DeadUntreatedPct, decimal? HardUntreatedPct, decimal? VigorPct, string? Notes)
    {
        public SeedAnalysisDraft Draft() => new(ClientId, CropId, Variety, CampaignId, AnalyzedOn, LaboratoryId, ThousandSeedWeightG, GerminationTreatedPct,
            AbnormalTreatedPct, DeadTreatedPct, HardTreatedPct, GerminationUntreatedPct, AbnormalUntreatedPct, DeadUntreatedPct, HardUntreatedPct, VigorPct, Notes);
    }
    public sealed record RevisionSeedAnalysisInput(Guid? ClientId, Guid? CropId, string? Variety, Guid? CampaignId, DateOnly? AnalyzedOn, Guid? LaboratoryId,
        decimal? ThousandSeedWeightG, decimal? GerminationTreatedPct, decimal? AbnormalTreatedPct, decimal? DeadTreatedPct, decimal? HardTreatedPct,
        decimal? GerminationUntreatedPct, decimal? AbnormalUntreatedPct, decimal? DeadUntreatedPct, decimal? HardUntreatedPct, decimal? VigorPct, string? Notes,
        long Revision)
    {
        public SeedAnalysisDraft Draft() => new(ClientId, CropId, Variety, CampaignId, AnalyzedOn, LaboratoryId, ThousandSeedWeightG, GerminationTreatedPct,
            AbnormalTreatedPct, DeadTreatedPct, HardTreatedPct, GerminationUntreatedPct, AbnormalUntreatedPct, DeadUntreatedPct, HardUntreatedPct, VigorPct, Notes);
    }
    public sealed record InputInput(string CommercialName, string? ActiveIngredient, string? Concentration, string? Formulation, short? MixOrder,
        string? Category, string Unit, decimal? DoseMin, decimal? DoseMax, decimal? ReferenceCost, bool HollowCone)
    {
        public InputDraft Draft() => new(CommercialName, ActiveIngredient, Concentration, Formulation, MixOrder, Category, Unit, DoseMin, DoseMax, ReferenceCost, HollowCone);
    }
    public sealed record RevisionInputInput(string CommercialName, string? ActiveIngredient, string? Concentration, string? Formulation, short? MixOrder,
        string? Category, string Unit, decimal? DoseMin, decimal? DoseMax, decimal? ReferenceCost, bool HollowCone, long Revision)
    {
        public InputDraft Draft() => new(CommercialName, ActiveIngredient, Concentration, Formulation, MixOrder, Category, Unit, DoseMin, DoseMax, ReferenceCost, HollowCone);
    }
}
