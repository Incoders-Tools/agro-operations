using AgroOperations.Api.Backoffice;
using AgroOperations.Api.Identity;
using AgroOperations.Api.Persistence;
using System.Net;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.DataProtection.KeyManagement;
using Microsoft.AspNetCore.RateLimiting;

// Pre-deploy step: `dotnet AgroOperations.Api.dll migrate [--baseline <file>]` migrates and exits without serving.
if (args is ["migrate", .. var migrateArguments]) return MigrateCommand.Run(migrateArguments, Console.Out, Console.Error);
// `dotnet AgroOperations.Api.dll import-orders [--dry-run]` reads the workbook's historical orders as UTF-8 JSON lines on stdin and exits.
if (args is ["import-orders", .. var importArguments])
{
    using var stdin = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
    return ImportOrdersCommand.Run(importArguments, stdin, Console.Out, Console.Error);
}

var builder = WebApplication.CreateBuilder(args);
// Railway assigns the port in PORT; an explicit --urls (tests, local launcher) wins, and the image defaults to 8080.
var port = Environment.GetEnvironmentVariable("PORT");
if (!string.IsNullOrWhiteSpace(port) && string.IsNullOrWhiteSpace(builder.Configuration["urls"]))
    builder.WebHost.UseUrls($"http://*:{(int.TryParse(port, out var number) && number is > 0 and < 65536 ? number : throw new InvalidOperationException("PORT must be a TCP port"))}");
var localPassword = Environment.GetEnvironmentVariable("AGRO_LOCAL_ADMIN_PASSWORD");
var localEmail = Environment.GetEnvironmentVariable("AGRO_LOCAL_ADMIN_EMAIL");
var localAccess = builder.Environment.IsDevelopment() &&
    !string.IsNullOrWhiteSpace(localEmail) && !string.IsNullOrWhiteSpace(localPassword) &&
    localPassword.Length >= 24;
// Personal accounts: any deployed (non-Development) environment with a database. Without one nothing private is mapped.
var database = Environment.GetEnvironmentVariable("AGRO_DATABASE");
var accountsDatabase = !builder.Environment.IsDevelopment() && !string.IsNullOrWhiteSpace(database)
    ? DatabaseConnection.Normalize(database) : null;
var accounts = accountsDatabase is null ? null : new AccountService(accountsDatabase);

void SessionCookie(CookieAuthenticationOptions options, string name, CookieSecurePolicy secure)
{
    options.Cookie.Name = name;
    options.Cookie.HttpOnly = true;
    options.Cookie.SameSite = SameSiteMode.Strict;
    options.Cookie.SecurePolicy = secure;
    options.Cookie.Path = "/api/v1";
    options.ExpireTimeSpan = TimeSpan.FromHours(8);
    options.SlidingExpiration = false;
    options.Events.OnRedirectToLogin = ctx => { ctx.Response.StatusCode = 401; return Task.CompletedTask; };
    options.Events.OnRedirectToAccessDenied = ctx => { ctx.Response.StatusCode = 403; return Task.CompletedTask; };
}

if (localAccess)
{
    // Persistent local keys keep sessions working across restarts; this directory is Git-ignored.
    var keyDirectory = Path.Combine(builder.Environment.ContentRootPath, ".local", "keys");
    Directory.CreateDirectory(keyDirectory);
    builder.Services.AddDataProtection().PersistKeysToFileSystem(new DirectoryInfo(keyDirectory));
    builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
        .AddCookie(options => SessionCookie(options, "agro_local_session", CookieSecurePolicy.SameAsRequest));
    builder.Services.AddAuthorization();
    builder.Services.AddRateLimiter(options => options.AddPolicy("local-login", context =>
        RateLimitPartition.GetFixedWindowLimiter("local-login", _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 5, Window = TimeSpan.FromMinutes(1), QueueLimit = 0
        })));
}
else if (accounts is not null)
{
    // Keys in PostgreSQL keep sessions across restarts and redeploys. The browser reaches the API only through the HTTPS web
    // proxy, so the cookie is always Secure even though the private hop is plain HTTP.
    builder.Services.AddDataProtection().SetApplicationName("AgroOperations");
    builder.Services.Configure<KeyManagementOptions>(options => options.XmlRepository = new PostgresXmlRepository(accountsDatabase!));
    builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme).AddCookie(options =>
    {
        SessionCookie(options, "agro_session", CookieSecurePolicy.Always);
        options.Events.OnValidatePrincipal = context => AccountRoutes.ValidatePrincipal(context, accounts);
    });
    builder.Services.AddAuthorization();
}

var app = builder.Build();
app.MapGet("/api/v1/health", () => Results.Json(new { status = "healthy" }));

if (localAccess)
{
    app.UseRateLimiter();
    app.UseAuthentication();
    app.UseAuthorization();

    var local = app.MapGroup("/api/v1").AddEndpointFilter(async (context, next) =>
    {
        var address = context.HttpContext.Connection.RemoteIpAddress;
        return address is null || !IPAddress.IsLoopback(address)
            ? Results.NotFound() : await next(context);
    });
    // Same session body as the accounts mode; the local administrator has no account, so no password change or administration.
    object LocalSession(string? csrf) => new
    {
        email = localEmail, displayName = "Administrador local", role = AccountService.Administrator, accountType = "local-admin",
        mustChangePassword = false, csrfToken = csrf
    };
    local.MapGet("/session/options", () => Results.Json(new { mode = "local-admin" }));
    local.MapPost("/session", async (HttpContext context, LoginRequest request) =>
    {
        var supplied = SHA256.HashData(Encoding.UTF8.GetBytes(request.Password ?? ""));
        var expected = SHA256.HashData(Encoding.UTF8.GetBytes(localPassword!));
        if (!CryptographicOperations.FixedTimeEquals(supplied, expected)) return Results.Unauthorized();
        var csrf = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        var principal = new ClaimsPrincipal(new ClaimsIdentity(
            [new Claim(ClaimTypes.NameIdentifier, localEmail!), new Claim("csrf", csrf)],
            CookieAuthenticationDefaults.AuthenticationScheme));
        await context.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme, principal);
        return Results.Json(LocalSession(csrf));
    }).RequireRateLimiting("local-login");
    local.MapGet("/session", (ClaimsPrincipal principal) => Results.Json(LocalSession(principal.FindFirstValue("csrf"))))
        .RequireAuthorization();
    local.MapPost("/session/logout", async (HttpContext context, ClaimsPrincipal principal) =>
    {
        var token = context.Request.Headers["X-Agro-CSRF"].ToString();
        if (string.IsNullOrEmpty(token) || token != principal.FindFirstValue("csrf"))
            return Results.StatusCode(403);
        await context.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        return Results.NoContent();
    }).RequireAuthorization();

    var localDatabase = Environment.GetEnvironmentVariable("AGRO_LOCAL_DATABASE");
    if (!string.IsNullOrWhiteSpace(localDatabase)) BackofficeRoutes.Map(local, localDatabase);
}
else if (accounts is not null)
{
    app.UseAuthentication();
    app.UseAuthorization();
    var business = AccountRoutes.Map(app.MapGroup("/api/v1"), accounts, new LoginThrottle());
    BackofficeRoutes.Map(business, accountsDatabase!, loopbackDatabase: false);
}

app.Run();
return 0;

internal sealed record LoginRequest(string? Password);
