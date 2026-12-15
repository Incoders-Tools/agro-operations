using System.Security.Claims;
using System.Security.Cryptography;
using System.Threading.RateLimiting;
using AgroOperations.Api.Backoffice;
using AgroOperations.Api.Domain;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;

namespace AgroOperations.Api.Identity;

/// <summary>
/// Session and administration routes of the accounts mode (any non-Development environment with a database). The API has no
/// public domain: the web reaches it over the private network and forwards the browser's cookie and client address.
/// </summary>
public static class AccountRoutes
{
    private const string Scheme = CookieAuthenticationDefaults.AuthenticationScheme;

    public sealed record LoginInput(string? Email, string? Password);
    public sealed record PasswordInput(string? CurrentPassword, string? NewPassword);
    public sealed record AccountInput(string? Email, string? DisplayName, string? Role, Guid? StaffId)
    {
        public AccountDraft Draft() => new(Email, DisplayName, Role, StaffId);
    }
    public sealed record RevisionAccountInput(string? DisplayName, string? Role, Guid? StaffId, bool Active, long Revision)
    {
        public AccountChange Change() => new(DisplayName, Role, StaffId, Active);
    }
    public sealed record RevisionInput(long Revision);

    /// <summary>The cookie carries the account id and stamp; the other claims are refreshed from the database on every request.</summary>
    private static ClaimsPrincipal Principal(SessionAccount account, string csrf) => new(new ClaimsIdentity(
    [
        new Claim(ClaimTypes.NameIdentifier, account.Email), new Claim("account_id", account.Id.ToString()),
        new Claim("stamp", account.SecurityStamp), new Claim("csrf", csrf), new Claim(ClaimTypes.Role, account.Role),
        new Claim("display_name", account.DisplayName), new Claim("must_change", account.MustChangePassword ? "true" : "false")
    ], Scheme));

    private static object SessionBody(ClaimsPrincipal principal) => new
    {
        email = principal.FindFirstValue(ClaimTypes.NameIdentifier),
        displayName = principal.FindFirstValue("display_name"),
        role = principal.FindFirstValue(ClaimTypes.Role),
        accountType = "account",
        mustChangePassword = principal.FindFirstValue("must_change") == "true",
        csrfToken = principal.FindFirstValue("csrf")
    };

    /// <summary>Rejects a cookie whose account is gone, deactivated, or whose stamp rotated (password change or reset).</summary>
    public static async Task ValidatePrincipal(CookieValidatePrincipalContext context, AccountService accounts)
    {
        var principal = context.Principal ?? new ClaimsPrincipal();
        var account = Guid.TryParse(principal.FindFirstValue("account_id"), out var id) ? accounts.FindActive(id) : null;
        if (account is null || account.SecurityStamp != principal.FindFirstValue("stamp"))
        {
            context.RejectPrincipal();
            await context.HttpContext.SignOutAsync(Scheme);
            return;
        }
        context.ReplacePrincipal(Principal(account, principal.FindFirstValue("csrf")!));
    }

    /// <summary>Maps the session and account routes and returns the group for business routes, closed until the password changes.</summary>
    public static RouteGroupBuilder Map(RouteGroupBuilder api, AccountService accounts, LoginThrottle throttle)
    {
        api.MapGet("/session/options", () => Results.Json(new { mode = "accounts" }));
        api.MapPost("/session", async (HttpContext context, LoginInput input) =>
        {
            if (!throttle.Allow(context, input.Email)) return Results.Json(new { error = "Too many login attempts" }, statusCode: 429);
            if (string.IsNullOrWhiteSpace(input.Email) || string.IsNullOrEmpty(input.Password))
                return Results.BadRequest(new { error = "Email and password are required" });
            if (accounts.Login(input.Email, input.Password) is not { } account)
                return Results.Json(new { error = "Invalid credentials" }, statusCode: 401);
            var principal = Principal(account, Convert.ToHexString(RandomNumberGenerator.GetBytes(32)));
            await context.SignInAsync(Scheme, principal);
            return Results.Json(SessionBody(principal));
        });
        api.MapGet("/session", (ClaimsPrincipal principal) => Results.Json(SessionBody(principal))).RequireAuthorization();
        api.MapPost("/session/logout", async (HttpContext context) =>
        {
            await context.SignOutAsync(Scheme);
            return Results.NoContent();
        }).RequireAuthorization().AddEndpointFilter(BackofficeRoutes.RequireCsrf);
        // The cookie is re-issued with the new stamp, so this session continues and every other one ends. Wrong current passwords
        // count per account, so a stolen session cannot guess the password without limit.
        api.MapPost("/session/password", async (HttpContext context, ClaimsPrincipal principal, PasswordInput input) =>
        {
            var id = Guid.Parse(principal.FindFirstValue("account_id")!);
            if (!throttle.PasswordChangeAllowed(id)) return Results.Json(new { error = "Too many login attempts" }, statusCode: 429);
            SessionAccount account;
            try { account = accounts.ChangePassword(id, input.CurrentPassword, input.NewPassword); }
            catch (DomainValidationException error)
            {
                if (error.Message == AccountService.IncorrectPasswordMessage) throttle.PasswordChangeFailed(id);
                return Results.BadRequest(new { error = error.Message });
            }
            await context.SignInAsync(Scheme, Principal(account, principal.FindFirstValue("csrf")!));
            return Results.NoContent();
        }).RequireAuthorization().AddEndpointFilter(BackofficeRoutes.RequireCsrf);

        var business = api.MapGroup("").AddEndpointFilter(async (context, next) =>
            context.HttpContext.User.FindFirstValue("must_change") == "true"
                ? Results.Json(new { error = "Password change required" }, statusCode: 403) : await next(context));
        var administration = business.MapGroup("/accounts").RequireAuthorization().AddEndpointFilter(async (context, next) =>
            context.HttpContext.User.IsInRole(AccountService.Administrator)
                ? await next(context) : Results.Json(new { error = "Administrator role required" }, statusCode: 403))
            .AddEndpointFilter(BackofficeRoutes.RequireCsrf);
        administration.MapGet("", () => Results.Json(accounts.List()));
        // The temporary password appears only in this response; it is never logged or stored in plain text.
        administration.MapPost("", (AccountInput input) => BackofficeRoutes.Run(() => Results.Json(accounts.Create(input.Draft()), statusCode: 201)));
        administration.MapPut("/{id:guid}", (Guid id, RevisionAccountInput input) =>
            BackofficeRoutes.Run(() => Results.Json(accounts.Update(id, input.Revision, input.Change()))));
        administration.MapPost("/{id:guid}/reset-password", (Guid id, RevisionInput input) =>
            BackofficeRoutes.Run(() => Results.Json(new { temporaryPassword = accounts.ResetPassword(id, input.Revision) })));
        return business;
    }
}

/// <summary>
/// Login attempts per client address and per email, and wrong current passwords per account, in fixed windows. The address is
/// the first X-Forwarded-For value (set by the web proxy) or the connection address.
/// </summary>
public sealed class LoginThrottle
{
    private readonly PartitionedRateLimiter<string> addresses = PartitionedRateLimiter.Create<string, string>(address =>
        RateLimitPartition.GetFixedWindowLimiter(address, _ => new FixedWindowRateLimiterOptions
            { PermitLimit = 10, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
    private readonly PartitionedRateLimiter<string> emails = PartitionedRateLimiter.Create<string, string>(email =>
        RateLimitPartition.GetFixedWindowLimiter(email, _ => new FixedWindowRateLimiterOptions
            { PermitLimit = 10, Window = TimeSpan.FromMinutes(15), QueueLimit = 0 }));
    private readonly PartitionedRateLimiter<Guid> passwords = PartitionedRateLimiter.Create<Guid, Guid>(account =>
        RateLimitPartition.GetFixedWindowLimiter(account, _ => new FixedWindowRateLimiterOptions
            { PermitLimit = 5, Window = TimeSpan.FromMinutes(15), QueueLimit = 0 }));

    public static string ClientAddress(HttpContext context)
    {
        var forwarded = context.Request.Headers["X-Forwarded-For"].ToString().Split(',')[0].Trim();
        return forwarded.Length > 0 ? forwarded : context.Connection.RemoteIpAddress?.ToString() ?? "unknown";
    }

    public bool Allow(HttpContext context, string? email)
    {
        using var address = addresses.AttemptAcquire(ClientAddress(context));
        if (!address.IsAcquired) return false;
        using var account = emails.AttemptAcquire(email?.Trim().ToLowerInvariant() ?? "");
        return account.IsAcquired;
    }

    /// <summary>Only wrong current passwords spend a permit, so successful and policy-rejected changes are never refused.</summary>
    public bool PasswordChangeAllowed(Guid account) => passwords.GetStatistics(account)?.CurrentAvailablePermits > 0;

    public void PasswordChangeFailed(Guid account)
    {
        using var _ = passwords.AttemptAcquire(account);
    }
}
