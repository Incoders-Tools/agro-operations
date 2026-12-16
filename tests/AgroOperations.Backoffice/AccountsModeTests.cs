using System.Diagnostics;
using System.Net;
using System.Net.Http.Json;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text.Json;
using Npgsql;

/// <summary>
/// S2/S4: personal accounts outside Development on a schema created by the migration runner, over real Kestrel. The session
/// cookie is Secure, so this client carries it by hand over plain HTTP, as the same-origin web proxy does on Railway.
/// </summary>
internal static class AccountsModeTests
{
    private const string Policy = "Password must have at least 12 characters, with upper and lower case letters and a digit";
    private static int nextAddress;

    private sealed class Session
    {
        public string Cookie = "";
        public string Csrf = "";
    }

    // Each login comes from its own forwarded address unless a test pins one, so only the rate limit checks share a partition.
    private static string NextAddress() => $"198.51.100.{Interlocked.Increment(ref nextAddress) % 250 + 1}";

    public static async Task Run(string root, string baseDatabase)
    {
        var schema = "test_" + Guid.NewGuid().ToString("N");
        var scoped = new NpgsqlConnectionStringBuilder(baseDatabase) { SearchPath = schema }.ConnectionString;
        var project = Path.Combine(root, "src", "AgroOperations.Api", "AgroOperations.Api.csproj");
        using var admin = new NpgsqlConnection(baseDatabase);
        admin.Open();
        using (var create = new NpgsqlCommand($"CREATE SCHEMA \"{schema}\"", admin)) create.ExecuteNonQuery();
        try
        {
            var bootstrapPassword = "Bootstrap-" + Convert.ToHexString(RandomNumberGenerator.GetBytes(8));
            var migrate = new ProcessStartInfo("dotnet")
            {
                ArgumentList = { "run", "--no-build", "--project", project, "--no-launch-profile", "--", "migrate" },
                UseShellExecute = false, RedirectStandardOutput = true, RedirectStandardError = true
            };
            migrate.Environment["AGRO_DATABASE"] = scoped;
            migrate.Environment["AGRO_BOOTSTRAP_ADMIN_EMAIL"] = "Admin@Example.test";
            migrate.Environment["AGRO_BOOTSTRAP_ADMIN_PASSWORD"] = bootstrapPassword;
            using (var runner = Process.Start(migrate) ?? throw new Exception("Unable to start the migration runner"))
            {
                var output = runner.StandardOutput.ReadToEndAsync();
                var error = runner.StandardError.ReadToEndAsync();
                await runner.WaitForExitAsync();
                if (runner.ExitCode != 0 || (await output + await error).Contains(bootstrapPassword))
                    throw new Exception($"Migration runner: {runner.ExitCode} {await output} {await error}");
            }

            var port = FreePort();
            var server = Start(project, scoped, port);
            try
            {
                using var http = new HttpClient(new HttpClientHandler { UseCookies = false })
                    { BaseAddress = new Uri($"http://127.0.0.1:{port}"), Timeout = TimeSpan.FromSeconds(10) };
                await WaitHealthy(http, server);
                await Exercise(http, scoped, bootstrapPassword, async () =>
                {
                    // Restart with the same database: the data protection keys live in PostgreSQL, so sessions survive.
                    await Stop(server.Process);
                    server = Start(project, scoped, port);
                    await WaitHealthy(http, server);
                });
                // Outside Development the framework logs at Warning, so request paths stay out of the logs; the host still reports at Information.
                if (server.Log.Any(line => line.Contains("/api/v1/")) || !server.Log.Any(line => line.Contains("Application started")))
                    throw new Exception($"Accounts API log levels: {string.Join(Environment.NewLine, server.Log)}");
                Console.WriteLine("PASS: accounts mode sessions, password change, administration, revocation, last administrator, CSRF, " +
                    "per-account preferences, restart-safe sessions, reactivation, password change and login rate limits and log levels");
            }
            finally { await Stop(server.Process); }
        }
        finally
        {
            using var drop = new NpgsqlCommand($"DROP SCHEMA \"{schema}\" CASCADE", admin);
            drop.ExecuteNonQuery();
        }
    }

    private static async Task Exercise(HttpClient http, string database, string bootstrapPassword, Func<Task> restart)
    {
        // Without `forwarded` the request carries no X-Forwarded-For, so the API sees only the connection address.
        async Task<HttpResponseMessage> Call(HttpMethod method, string path, Session? session = null, object? body = null, bool csrf = true,
            string? address = null, bool forwarded = true)
        {
            using var request = new HttpRequestMessage(method, "/api/v1" + path);
            if (body is not null) request.Content = JsonContent.Create(body);
            if (session is not null)
            {
                request.Headers.Add("Cookie", session.Cookie);
                if (csrf) request.Headers.Add("X-Agro-CSRF", session.Csrf);
            }
            if (forwarded) request.Headers.Add("X-Forwarded-For", address ?? NextAddress());
            return await http.SendAsync(request);
        }
        static async Task<JsonElement> Body(HttpResponseMessage response) =>
            JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement.Clone();
        static async Task<bool> IsError(HttpResponseMessage response, HttpStatusCode status, string error) =>
            response.StatusCode == status && await response.Content.ReadAsStringAsync() == JsonSerializer.Serialize(new { error });
        static string[] SessionCookies(HttpResponseMessage response) =>
            response.Headers.TryGetValues("Set-Cookie", out var values) ? [.. values.Where(value => value.StartsWith("agro_session"))] : [];
        static string CookieHeader(string[] setCookies) => string.Join("; ", setCookies.Select(value => value.Split(';')[0]));
        async Task<(HttpResponseMessage Response, Session? Session)> Login(string email, string password, string? address = null, bool forwarded = true)
        {
            var response = await Call(HttpMethod.Post, "/session", body: new { email, password }, address: address, forwarded: forwarded);
            if (response.StatusCode != HttpStatusCode.OK) return (response, null);
            var body = await Body(response);
            return (response, new Session { Cookie = CookieHeader(SessionCookies(response)), Csrf = body.GetProperty("csrfToken").GetString()! });
        }
        async Task<Session> LoginAs(string email, string password) =>
            (await Login(email, password)).Session ?? throw new Exception($"Login failed for {email}");
        async Task<Session> ChangePassword(Session session, string current, string next)
        {
            var response = await Call(HttpMethod.Post, "/session/password", session, new { currentPassword = current, newPassword = next });
            if (response.StatusCode != HttpStatusCode.NoContent) throw new Exception($"Password change: {(int)response.StatusCode}");
            return new Session { Cookie = CookieHeader(SessionCookies(response)), Csrf = session.Csrf };
        }
        string? Scalar(string sql)
        {
            using var db = new NpgsqlConnection(database);
            db.Open();
            using var command = new NpgsqlCommand(sql, db);
            return command.ExecuteScalar() is { } value and not DBNull ? Convert.ToString(value) : null;
        }
        string Accounts() => Scalar("""
            SELECT string_agg(concat_ws(':', email, password_hash, security_stamp, display_name, role, staff_id, active, must_change_password, revision),
                ',' ORDER BY email) FROM identity_accounts
            """) ?? "";
        static bool MeetsPolicy(string value) => value.Length >= 12 && value.Any(char.IsUpper) && value.Any(char.IsLower) && value.Any(char.IsDigit);

        // Options are public; nothing private answers anonymously.
        var options = await Call(HttpMethod.Get, "/session/options");
        if (options.StatusCode != HttpStatusCode.OK || await options.Content.ReadAsStringAsync() != "{\"mode\":\"accounts\"}")
            throw new Exception("Accounts mode options");
        foreach (var path in new[] { "/session", "/clients", "/accounts", "/me/preferences" })
            if ((await Call(HttpMethod.Get, path)).StatusCode != HttpStatusCode.Unauthorized) throw new Exception($"Anonymous {path} accessible");

        // Unknown email, wrong password and inactive accounts answer the same 401 without a cookie.
        var unknown = await Login("nobody@example.test", bootstrapPassword);
        var wrong = await Login("admin@example.test", "Wrong-Password-42");
        if (!await IsError(unknown.Response, HttpStatusCode.Unauthorized, "Invalid credentials") ||
            !await IsError(wrong.Response, HttpStatusCode.Unauthorized, "Invalid credentials") ||
            SessionCookies(unknown.Response).Length != 0 || SessionCookies(wrong.Response).Length != 0)
            throw new Exception("Rejected logins differ or set a cookie");
        if ((await Call(HttpMethod.Post, "/session", body: new { password = bootstrapPassword })).StatusCode != HttpStatusCode.BadRequest)
            throw new Exception("Login without email accepted");

        // The bootstrap administrator logs in with a Secure, HttpOnly, SameSite=Strict cookie scoped to the API and must change the password.
        var first = await Login("ADMIN@example.test", bootstrapPassword);
        var cookie = SessionCookies(first.Response).FirstOrDefault()?.ToLowerInvariant() ?? "";
        if (first.Session is null || !cookie.Contains("; secure") || !cookie.Contains("; httponly") || !cookie.Contains("; samesite=strict") ||
            !cookie.Contains("; path=/api/v1"))
            throw new Exception($"Bootstrap login cookie: {(int)first.Response.StatusCode} {cookie}");
        var adminSession = first.Session;
        var sessionBody = await Body(first.Response);
        if (sessionBody.GetProperty("email").GetString() != "admin@example.test" || sessionBody.GetProperty("role").GetString() != "administrador" ||
            sessionBody.GetProperty("accountType").GetString() != "account" || !sessionBody.GetProperty("mustChangePassword").GetBoolean() ||
            string.IsNullOrEmpty(sessionBody.GetProperty("displayName").GetString()))
            throw new Exception($"Bootstrap session body: {sessionBody}");
        if ((await Call(HttpMethod.Get, "/session", adminSession)).StatusCode != HttpStatusCode.OK) throw new Exception("Session unavailable");
        foreach (var path in new[] { "/clients", "/accounts", "/me/preferences" })
            if (!await IsError(await Call(HttpMethod.Get, path, adminSession), HttpStatusCode.Forbidden, "Password change required"))
                throw new Exception($"{path} answered before the password change");
        if (!await IsError(await Call(HttpMethod.Post, "/clients", adminSession, new { name = "Blocked" }), HttpStatusCode.Forbidden, "Password change required"))
            throw new Exception("Business write answered before the password change");

        // Password change: CSRF, current password, policy and difference, then the stamp rotates and only the re-issued cookie works.
        var accountsBefore = Accounts();
        const string adminPassword = "Admin-Password-2026";
        if ((await Call(HttpMethod.Post, "/session/password", adminSession, new { currentPassword = bootstrapPassword, newPassword = adminPassword }, csrf: false))
                .StatusCode != HttpStatusCode.Forbidden ||
            !await IsError(await Call(HttpMethod.Post, "/session/password", adminSession, new { currentPassword = "Wrong-Password-42", newPassword = adminPassword }),
                HttpStatusCode.BadRequest, "Current password is incorrect") ||
            !await IsError(await Call(HttpMethod.Post, "/session/password", adminSession, new { currentPassword = bootstrapPassword, newPassword = "short-Pass1" }),
                HttpStatusCode.BadRequest, Policy) ||
            !await IsError(await Call(HttpMethod.Post, "/session/password", adminSession, new { currentPassword = bootstrapPassword, newPassword = "alllowercase-password-1" }),
                HttpStatusCode.BadRequest, Policy) ||
            !await IsError(await Call(HttpMethod.Post, "/session/password", adminSession, new { currentPassword = bootstrapPassword, newPassword = bootstrapPassword }),
                HttpStatusCode.BadRequest, "New password must be different") ||
            Accounts() != accountsBefore)
            throw new Exception("Rejected password change answered wrongly or changed the account");
        var oldAdminSession = adminSession;
        adminSession = await ChangePassword(adminSession, bootstrapPassword, adminPassword);
        if ((await Call(HttpMethod.Get, "/session", oldAdminSession)).StatusCode != HttpStatusCode.Unauthorized)
            throw new Exception("The previous cookie survived the password change");
        var changed = await Body(await Call(HttpMethod.Get, "/session", adminSession));
        if (changed.GetProperty("mustChangePassword").GetBoolean() || changed.GetProperty("csrfToken").GetString() != adminSession.Csrf)
            throw new Exception($"Session after the password change: {changed}");
        if ((await Login("admin@example.test", bootstrapPassword)).Session is not null) throw new Exception("Old password still logs in");
        if ((await Call(HttpMethod.Get, "/clients", adminSession)).StatusCode != HttpStatusCode.OK) throw new Exception("Business read after the change");

        // Administration: CSRF, validation, a temporary password returned once, duplicates and missing staff.
        var listed = await Body(await Call(HttpMethod.Get, "/accounts", adminSession));
        if (listed.GetArrayLength() != 1 || listed[0].GetProperty("email").GetString() != "admin@example.test" ||
            listed[0].GetProperty("role").GetString() != "administrador" || !listed[0].GetProperty("active").GetBoolean() ||
            listed[0].GetProperty("mustChangePassword").GetBoolean() || listed[0].GetProperty("lastLoginAt").ValueKind != JsonValueKind.String ||
            listed[0].TryGetProperty("passwordHash", out _) || listed[0].TryGetProperty("securityStamp", out _))
            throw new Exception($"Account list: {listed}");
        var adminId = listed[0].GetProperty("id").GetGuid();
        var staffResponse = await Call(HttpMethod.Post, "/staff", adminSession, new { fullName = "Ingeniera Cuenta", role = "ingeniero" });
        var staffId = (await Body(staffResponse)).GetProperty("id").GetGuid();
        var engineerBody = new { email = "Engineer@Example.test", displayName = "Ingeniera Cuenta", role = "ingeniero", staffId = (Guid?)staffId };
        accountsBefore = Accounts();
        if ((await Call(HttpMethod.Post, "/accounts", adminSession, engineerBody, csrf: false)).StatusCode != HttpStatusCode.Forbidden ||
            !await IsError(await Call(HttpMethod.Post, "/accounts", adminSession, engineerBody with { role = "gerente" }), HttpStatusCode.BadRequest,
                "Role must be administrador or ingeniero") ||
            !await IsError(await Call(HttpMethod.Post, "/accounts", adminSession, engineerBody with { email = "not-an-email" }), HttpStatusCode.BadRequest, "Invalid email") ||
            !await IsError(await Call(HttpMethod.Post, "/accounts", adminSession, engineerBody with { email = "engineer@example" }), HttpStatusCode.BadRequest, "Invalid email") ||
            (await Call(HttpMethod.Post, "/accounts", adminSession, engineerBody with { staffId = (Guid?)Guid.NewGuid() })).StatusCode != HttpStatusCode.NotFound ||
            Accounts() != accountsBefore)
            throw new Exception("Rejected account create answered wrongly or stored a row");
        var created = await Call(HttpMethod.Post, "/accounts", adminSession, engineerBody);
        var createdBody = await Body(created);
        var temporary = createdBody.GetProperty("temporaryPassword").GetString()!;
        var engineerAccount = createdBody.GetProperty("account");
        var engineerId = engineerAccount.GetProperty("id").GetGuid();
        if (created.StatusCode != HttpStatusCode.Created || temporary.Length < 16 || !MeetsPolicy(temporary) ||
            engineerAccount.GetProperty("email").GetString() != "engineer@example.test" || engineerAccount.GetProperty("staffId").GetGuid() != staffId ||
            !engineerAccount.GetProperty("mustChangePassword").GetBoolean() || engineerAccount.GetProperty("revision").GetInt64() != 1 ||
            Scalar($"SELECT count(*) FROM identity_accounts WHERE password_hash LIKE '%{temporary}%'") != "0")
            throw new Exception($"Account create: {(int)created.StatusCode} {engineerAccount}");
        accountsBefore = Accounts();
        if (!await IsError(await Call(HttpMethod.Post, "/accounts", adminSession, engineerBody with { email = "ENGINEER@example.test" }), HttpStatusCode.Conflict,
                "Duplicate email") || Accounts() != accountsBefore)
            throw new Exception("Duplicate email accepted");

        // The engineer logs in with the temporary password, must change it, then works the business routes but not administration.
        var engineerSession = await LoginAs("engineer@example.test", temporary);
        if (!await IsError(await Call(HttpMethod.Get, "/work-orders", engineerSession), HttpStatusCode.Forbidden, "Password change required"))
            throw new Exception("Engineer worked before the password change");
        const string engineerPassword = "Engineer-Password-77";
        engineerSession = await ChangePassword(engineerSession, temporary, engineerPassword);
        if (!await IsError(await Call(HttpMethod.Get, "/accounts", engineerSession), HttpStatusCode.Forbidden, "Administrator role required") ||
            !await IsError(await Call(HttpMethod.Post, "/accounts", engineerSession, engineerBody with { email = "other@example.test" }), HttpStatusCode.Forbidden,
                "Administrator role required") ||
            !await IsError(await Call(HttpMethod.Post, $"/accounts/{adminId}/reset-password", engineerSession, new { revision = 1 }), HttpStatusCode.Forbidden,
                "Administrator role required"))
            throw new Exception("Engineer reached administration");
        var engineerClient = await Call(HttpMethod.Post, "/clients", engineerSession, new { name = "Cliente de la ingeniera" });
        if (engineerClient.StatusCode != HttpStatusCode.Created ||
            (await Call(HttpMethod.Post, "/clients", engineerSession, new { name = "Sin CSRF" }, csrf: false)).StatusCode != HttpStatusCode.Forbidden ||
            (await Body(await Call(HttpMethod.Get, "/clients", engineerSession))).GetArrayLength() != 1)
            throw new Exception("Engineer business routes");

        // Preferences are keyed per account email.
        if ((await Call(HttpMethod.Put, "/me/preferences", engineerSession, new { theme = "dark", revision = 0L })).StatusCode != HttpStatusCode.OK ||
            await (await Call(HttpMethod.Get, "/me/preferences", engineerSession)).Content.ReadAsStringAsync() != "{\"theme\":\"dark\",\"revision\":1,\"layout\":{}}" ||
            await (await Call(HttpMethod.Get, "/me/preferences", adminSession)).Content.ReadAsStringAsync() != "{\"theme\":\"light\",\"revision\":0,\"layout\":{}}" ||
            Scalar("SELECT string_agg(identity_email, ',') FROM user_preferences") != "engineer@example.test")
            throw new Exception("Preferences are not per account");
        // Layout choices are per account too; a note answer carries the account's display name.
        if ((await Call(HttpMethod.Put, "/me/preferences/layout", engineerSession, new { section = "clients", panel = "hidden" }, csrf: false)).StatusCode != HttpStatusCode.Forbidden ||
            (await Call(HttpMethod.Put, "/me/preferences/layout", engineerSession, new { section = "clients", panel = "hidden" })).StatusCode != HttpStatusCode.OK ||
            await (await Call(HttpMethod.Get, "/me/preferences", engineerSession)).Content.ReadAsStringAsync() !=
                "{\"theme\":\"dark\",\"revision\":1,\"layout\":{\"panels\":{\"clients\":\"hidden\"}}}" ||
            await (await Call(HttpMethod.Get, "/me/preferences", adminSession)).Content.ReadAsStringAsync() != "{\"theme\":\"light\",\"revision\":0,\"layout\":{}}")
            throw new Exception("Layout choices are not per account");
        var engineerNote = await Call(HttpMethod.Post, "/engineer-notes", engineerSession, new { questionKey = "contractor-labors", body = "Una labor por contratista." });
        var engineerNoteRow = await Body(engineerNote);
        if (engineerNote.StatusCode != HttpStatusCode.Created || engineerNoteRow.GetProperty("authorName").GetString() != "Ingeniera Cuenta" ||
            engineerNoteRow.GetProperty("authorInitials").GetString() != "IC" ||
            (await Body(await Call(HttpMethod.Get, "/engineer-notes?question=contractor-labors", adminSession))).GetArrayLength() != 1)
            throw new Exception($"Engineer note of an account: {(int)engineerNote.StatusCode} {engineerNoteRow}");

        // Reset: stale and missing are rejected; a reset revokes the engineer's sessions and forces a new change.
        var engineerRevision = (await Body(await Call(HttpMethod.Get, "/accounts", adminSession))).EnumerateArray()
            .Single(row => row.GetProperty("id").GetGuid() == engineerId).GetProperty("revision").GetInt64();
        accountsBefore = Accounts();
        if (!await IsError(await Call(HttpMethod.Post, $"/accounts/{engineerId}/reset-password", adminSession, new { revision = engineerRevision + 5 }),
                HttpStatusCode.Conflict, "Stale revision") ||
            (await Call(HttpMethod.Post, $"/accounts/{Guid.NewGuid()}/reset-password", adminSession, new { revision = 1 })).StatusCode != HttpStatusCode.NotFound ||
            (await Call(HttpMethod.Post, $"/accounts/{engineerId}/reset-password", adminSession, new { revision = engineerRevision }, csrf: false)).StatusCode !=
                HttpStatusCode.Forbidden ||
            Accounts() != accountsBefore)
            throw new Exception("Rejected reset answered wrongly or changed the account");
        var reset = await Call(HttpMethod.Post, $"/accounts/{engineerId}/reset-password", adminSession, new { revision = engineerRevision });
        var resetPassword = (await Body(reset)).GetProperty("temporaryPassword").GetString()!;
        if (reset.StatusCode != HttpStatusCode.OK || !MeetsPolicy(resetPassword) || resetPassword.Length < 16)
            throw new Exception("Reset password");
        if ((await Call(HttpMethod.Get, "/session", engineerSession)).StatusCode != HttpStatusCode.Unauthorized ||
            (await Call(HttpMethod.Get, "/clients", engineerSession)).StatusCode != HttpStatusCode.Unauthorized ||
            (await Login("engineer@example.test", engineerPassword)).Session is not null)
            throw new Exception("Reset did not revoke the previous session and password");
        engineerSession = await LoginAs("engineer@example.test", resetPassword);
        if (!(await Body(await Call(HttpMethod.Get, "/session", engineerSession))).GetProperty("mustChangePassword").GetBoolean())
            throw new Exception("Reset did not force a password change");
        engineerSession = await ChangePassword(engineerSession, resetPassword, engineerPassword);

        // Updates: stale, missing account, missing staff; deactivation rejects the session and the login.
        var engineerRow = (await Body(await Call(HttpMethod.Get, "/accounts", adminSession))).EnumerateArray()
            .Single(row => row.GetProperty("id").GetGuid() == engineerId);
        engineerRevision = engineerRow.GetProperty("revision").GetInt64();
        var update = new { displayName = "Ingeniera Renombrada", role = "ingeniero", staffId = (Guid?)staffId, active = true, revision = engineerRevision };
        accountsBefore = Accounts();
        if (!await IsError(await Call(HttpMethod.Put, $"/accounts/{engineerId}", adminSession, update with { revision = engineerRevision - 1 }),
                HttpStatusCode.Conflict, "Stale revision") ||
            (await Call(HttpMethod.Put, $"/accounts/{Guid.NewGuid()}", adminSession, update)).StatusCode != HttpStatusCode.NotFound ||
            (await Call(HttpMethod.Put, $"/accounts/{engineerId}", adminSession, update with { staffId = (Guid?)Guid.NewGuid() })).StatusCode !=
                HttpStatusCode.NotFound ||
            (await Call(HttpMethod.Put, $"/accounts/{engineerId}", adminSession, update, csrf: false)).StatusCode != HttpStatusCode.Forbidden ||
            Accounts() != accountsBefore)
            throw new Exception("Rejected account update answered wrongly or changed the account");
        var renamed = await Call(HttpMethod.Put, $"/accounts/{engineerId}", adminSession, update);
        var renamedBody = await Body(renamed);
        if (renamed.StatusCode != HttpStatusCode.OK || renamedBody.GetProperty("displayName").GetString() != "Ingeniera Renombrada" ||
            renamedBody.GetProperty("revision").GetInt64() != engineerRevision + 1 ||
            (await Body(await Call(HttpMethod.Get, "/session", engineerSession))).GetProperty("displayName").GetString() != "Ingeniera Renombrada")
            throw new Exception($"Account update: {renamedBody}");
        var deactivated = await Call(HttpMethod.Put, $"/accounts/{engineerId}", adminSession,
            update with { active = false, revision = engineerRevision + 1 });
        if (deactivated.StatusCode != HttpStatusCode.OK || (await Call(HttpMethod.Get, "/clients", engineerSession)).StatusCode != HttpStatusCode.Unauthorized ||
            !await IsError((await Login("engineer@example.test", engineerPassword)).Response, HttpStatusCode.Unauthorized, "Invalid credentials"))
            throw new Exception("Deactivation kept the session or the login");

        // Reactivation must not revive sessions issued before the deactivation.
        var reactivated = await Call(HttpMethod.Put, $"/accounts/{engineerId}", adminSession,
            update with { active = true, revision = engineerRevision + 2 });
        if (reactivated.StatusCode != HttpStatusCode.OK || (await Call(HttpMethod.Get, "/clients", engineerSession)).StatusCode != HttpStatusCode.Unauthorized)
            throw new Exception("Reactivation revived a session issued before the deactivation");

        // Password change attempts: 5 wrong current passwords per account in 15 minutes, then even the right one is refused unchanged.
        engineerSession = await LoginAs("engineer@example.test", engineerPassword);
        for (var attempt = 0; attempt < 5; attempt++)
            if (!await IsError(await Call(HttpMethod.Post, "/session/password", engineerSession,
                    new { currentPassword = $"Wrong-Password-{attempt}0", newPassword = "Engineer-Password-88" }), HttpStatusCode.BadRequest,
                    "Current password is incorrect"))
                throw new Exception("Password change limit reached early");
        accountsBefore = Accounts();
        if (!await IsError(await Call(HttpMethod.Post, "/session/password", engineerSession,
                new { currentPassword = engineerPassword, newPassword = "Engineer-Password-88" }), (HttpStatusCode)429, "Too many login attempts") ||
            Accounts() != accountsBefore || (await Call(HttpMethod.Get, "/clients", engineerSession)).StatusCode != HttpStatusCode.OK)
            throw new Exception("Password change limit not enforced, or it changed the account or ended the session");

        // At least one active administrator: the only one cannot deactivate or demote itself; with a second one it can be demoted.
        var adminRevision = (await Body(await Call(HttpMethod.Get, "/accounts", adminSession))).EnumerateArray()
            .Single(row => row.GetProperty("id").GetGuid() == adminId).GetProperty("revision").GetInt64();
        var self = new { displayName = "Administrador", role = "administrador", staffId = (Guid?)null, active = true, revision = adminRevision };
        accountsBefore = Accounts();
        if (!await IsError(await Call(HttpMethod.Put, $"/accounts/{adminId}", adminSession, self with { active = false }), HttpStatusCode.Conflict,
                "At least one active administrator is required") ||
            !await IsError(await Call(HttpMethod.Put, $"/accounts/{adminId}", adminSession, self with { role = "ingeniero" }), HttpStatusCode.Conflict,
                "At least one active administrator is required") ||
            Accounts() != accountsBefore)
            throw new Exception("The last administrator was deactivated or demoted");
        var second = await Call(HttpMethod.Post, "/accounts", adminSession,
            new { email = "second@example.test", displayName = "Segunda", role = "administrador", staffId = (Guid?)null });
        if (second.StatusCode != HttpStatusCode.Created) throw new Exception("Second administrator create");
        var demoted = await Call(HttpMethod.Put, $"/accounts/{adminId}", adminSession, self with { role = "ingeniero" });
        if (demoted.StatusCode != HttpStatusCode.OK ||
            !await IsError(await Call(HttpMethod.Get, "/accounts", adminSession), HttpStatusCode.Forbidden, "Administrator role required"))
            throw new Exception("Demotion with another administrator");

        // Sessions survive a restart because the keys are stored in PostgreSQL.
        if (Scalar("SELECT count(*) FROM data_protection_keys") is null or "0") throw new Exception("No data protection key stored");
        await restart();
        if ((await Call(HttpMethod.Get, "/session", adminSession)).StatusCode != HttpStatusCode.OK) throw new Exception("Session lost on restart");

        // Logout needs CSRF and ends the session.
        if ((await Call(HttpMethod.Post, "/session/logout", adminSession, csrf: false)).StatusCode != HttpStatusCode.Forbidden ||
            (await Call(HttpMethod.Post, "/session/logout", adminSession)).StatusCode != HttpStatusCode.NoContent)
            throw new Exception("Logout");

        // Login rate limits: per client address (first X-Forwarded-For value) and per email.
        var pinned = "203.0.113.7";
        for (var attempt = 0; attempt < 10; attempt++)
            if ((await Login($"limit{attempt}@example.test", "Wrong-Password-42", $"{pinned}, 10.0.0.1")).Response.StatusCode != HttpStatusCode.Unauthorized)
                throw new Exception("Address limit reached early");
        if ((await Login("admin@example.test", adminPassword, $"{pinned}, 10.0.0.2")).Response.StatusCode != (HttpStatusCode)429)
            throw new Exception("Address limit not enforced");
        for (var attempt = 0; attempt < 10; attempt++)
            if ((await Login("target@example.test", "Wrong-Password-42")).Response.StatusCode != HttpStatusCode.Unauthorized)
                throw new Exception("Email limit reached early");
        if ((await Login("TARGET@example.test", "Wrong-Password-42")).Response.StatusCode != (HttpStatusCode)429)
            throw new Exception("Email limit not enforced");
        // Without X-Forwarded-For every request shares the connection address bucket.
        for (var attempt = 0; attempt < 10; attempt++)
            if ((await Login($"direct{attempt}@example.test", "Wrong-Password-42", forwarded: false)).Response.StatusCode != HttpStatusCode.Unauthorized)
                throw new Exception("Connection address limit reached early");
        if (!await IsError((await Login("direct-last@example.test", "Wrong-Password-42", forwarded: false)).Response, (HttpStatusCode)429,
                "Too many login attempts"))
            throw new Exception("Connection address limit not enforced");
        if ((await Login("admin@example.test", adminPassword)).Session is null) throw new Exception("Limits leaked to other emails and addresses");
    }

    private sealed record Api(Process Process, System.Collections.Concurrent.ConcurrentQueue<string> Log);

    private static Api Start(string project, string database, int port)
    {
        var start = new ProcessStartInfo("dotnet")
        {
            ArgumentList = { "run", "--no-build", "--project", project, "--no-launch-profile", "--", "--urls", $"http://127.0.0.1:{port}" },
            UseShellExecute = false, RedirectStandardOutput = true, RedirectStandardError = true
        };
        start.Environment["ASPNETCORE_ENVIRONMENT"] = "Staging";
        start.Environment["AGRO_DATABASE"] = database;
        foreach (var name in new[] { "AGRO_LOCAL_ADMIN_EMAIL", "AGRO_LOCAL_ADMIN_PASSWORD", "AGRO_LOCAL_DATABASE", "PORT" }) start.Environment.Remove(name);
        var process = Process.Start(start) ?? throw new Exception("Unable to start the accounts API");
        var log = new System.Collections.Concurrent.ConcurrentQueue<string>();
        void Keep(string? line) { if (line is null) return; log.Enqueue(line); while (log.Count > 200) log.TryDequeue(out _); }
        process.OutputDataReceived += (_, e) => Keep(e.Data);
        process.ErrorDataReceived += (_, e) => Keep(e.Data);
        process.BeginOutputReadLine();
        process.BeginErrorReadLine();
        return new Api(process, log);
    }

    private static async Task WaitHealthy(HttpClient http, Api api)
    {
        for (var attempt = 0; attempt < 80; attempt++)
        {
            if (api.Process.HasExited) throw new Exception($"Accounts API exited with {api.Process.ExitCode}: {string.Join(Environment.NewLine, api.Log)}");
            try { if ((await http.GetAsync("/api/v1/health")).StatusCode == HttpStatusCode.OK) return; }
            catch (Exception e) when (e is HttpRequestException or TaskCanceledException) { }
            await Task.Delay(250);
        }
        throw new Exception("Accounts API did not start");
    }

    private static async Task Stop(Process process)
    {
        if (!process.HasExited) process.Kill(entireProcessTree: true);
        await process.WaitForExitAsync();
    }

    private static int FreePort()
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        return ((IPEndPoint)listener.LocalEndpoint).Port;
    }
}
