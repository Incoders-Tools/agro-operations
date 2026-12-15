using System.Diagnostics;
using System.Net;
using System.Net.Http.Json;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text.Json;

using var listener = new TcpListener(IPAddress.Loopback, 0);
listener.Start();
var port = ((IPEndPoint)listener.LocalEndpoint).Port;
listener.Stop();

var root = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "../../../../"));
var api = Path.GetFullPath(Path.Combine(root, "../src/AgroOperations.Api/AgroOperations.Api.csproj"));
var password = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
var start = new ProcessStartInfo("dotnet")
{
    ArgumentList = { "run", "--project", api, "--no-launch-profile", "--", "--urls", $"http://127.0.0.1:{port}" },
    UseShellExecute = false,
    RedirectStandardOutput = true,
    RedirectStandardError = true
};
start.Environment["ASPNETCORE_ENVIRONMENT"] = "Development";
start.Environment["AGRO_LOCAL_ADMIN_PASSWORD"] = password;
start.Environment["AGRO_LOCAL_ADMIN_EMAIL"] = "owner@example.test";
// Neither run has a database: Development stays local-admin and Production maps nothing private.
start.Environment.Remove("AGRO_DATABASE");
start.Environment.Remove("PORT");
using var server = Process.Start(start) ?? throw new Exception("Unable to start API");
try
{
    using var handler = new HttpClientHandler { UseCookies = true };
    using var client = new HttpClient(handler) { BaseAddress = new Uri($"http://127.0.0.1:{port}"), Timeout = TimeSpan.FromSeconds(10) };
    HttpResponseMessage? health = null;
    for (var attempt = 0; attempt < 40; attempt++)
    {
        if (server.HasExited) throw new Exception($"API exited with code {server.ExitCode}");
        try { health = await client.GetAsync("/api/v1/health"); break; }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException) { await Task.Delay(250); }
    }
    if (health is null) throw new Exception("API did not start");
    var body = await health.Content.ReadAsStringAsync();
    if (health.StatusCode != HttpStatusCode.OK || body != "{\"status\":\"healthy\"}")
        throw new Exception($"Health: {(int)health.StatusCode} {body}");
    var domain = await client.PostAsync("/api/v1/records", new StringContent("{}"));
    if (domain.StatusCode != HttpStatusCode.NotFound)
        throw new Exception($"Unexpected anonymous write status: {(int)domain.StatusCode}");
    var wrongVersion = await client.GetAsync("/api/v2/health");
    if (wrongVersion.StatusCode != HttpStatusCode.NotFound)
        throw new Exception($"Unexpected v2 health status: {(int)wrongVersion.StatusCode}");
    var domainRead = await client.GetAsync("/api/v1/records");
    if (domainRead.StatusCode != HttpStatusCode.NotFound)
        throw new Exception($"Unexpected anonymous domain read status: {(int)domainRead.StatusCode}");
    var anonymousSession = await client.GetAsync("/api/v1/session");
    if (anonymousSession.StatusCode != HttpStatusCode.Unauthorized) throw new Exception("Session was accessible anonymously");
    var options = await client.GetAsync("/api/v1/session/options");
    if (options.StatusCode != HttpStatusCode.OK || await options.Content.ReadAsStringAsync() != "{\"mode\":\"local-admin\"}")
        throw new Exception("Local session options");
    var incorrect = await client.PostAsJsonAsync("/api/v1/session", new { password = "incorrect" });
    if (incorrect.StatusCode != HttpStatusCode.Unauthorized) throw new Exception("Invalid password accepted");
    if (handler.CookieContainer.GetCookies(client.BaseAddress!).Count != 0) throw new Exception("Rejected login set a cookie");
    var login = await client.PostAsJsonAsync("/api/v1/session", new { password });
    if (login.StatusCode != HttpStatusCode.OK) throw new Exception($"Local login: {(int)login.StatusCode}");
    var session = await client.GetAsync("/api/v1/session");
    if (session.StatusCode != HttpStatusCode.OK) throw new Exception("Authenticated session unavailable");
    using var parsed = JsonDocument.Parse(await session.Content.ReadAsStringAsync());
    var csrf = parsed.RootElement.GetProperty("csrfToken").GetString();
    if (string.IsNullOrEmpty(csrf)) throw new Exception("Missing session CSRF token");
    if (parsed.RootElement.GetProperty("email").GetString() != "owner@example.test" ||
        parsed.RootElement.GetProperty("role").GetString() != "administrador" ||
        parsed.RootElement.GetProperty("accountType").GetString() != "local-admin" ||
        parsed.RootElement.GetProperty("mustChangePassword").GetBoolean())
        throw new Exception($"Local session body: {parsed.RootElement}");
    // Accounts exist only outside Development: the local administrator has no password change and no administration.
    using (var passwordChange = new HttpRequestMessage(HttpMethod.Post, "/api/v1/session/password")
           { Content = JsonContent.Create(new { currentPassword = password, newPassword = "Another-Password-42" }) })
    {
        passwordChange.Headers.Add("X-Agro-CSRF", csrf);
        if ((await client.SendAsync(passwordChange)).StatusCode != HttpStatusCode.NotFound ||
            (await client.GetAsync("/api/v1/accounts")).StatusCode != HttpStatusCode.NotFound)
            throw new Exception("Local admin mode mapped account routes");
    }
    var noCsrf = await client.PostAsync("/api/v1/session/logout", null);
    if (noCsrf.StatusCode != HttpStatusCode.Forbidden) throw new Exception("Logout accepted without CSRF");
    using var request = new HttpRequestMessage(HttpMethod.Post, "/api/v1/session/logout");
    request.Headers.Add("X-Agro-CSRF", csrf);
    var logout = await client.SendAsync(request);
    if (logout.StatusCode != HttpStatusCode.NoContent) throw new Exception("Logout failed");
    if ((await client.GetAsync("/api/v1/session")).StatusCode != HttpStatusCode.Unauthorized)
        throw new Exception("Session remained active after logout");
    Console.WriteLine("PASS: health, anonymous domain absence, local login, CSRF logout and session invalidation");
}
finally
{
    if (!server.HasExited) server.Kill(entireProcessTree: true);
    await server.WaitForExitAsync();
}

start.Environment["ASPNETCORE_ENVIRONMENT"] = "Production";
using var production = Process.Start(start) ?? throw new Exception("Unable to start production API");
try
{
    using var check = new HttpClient { BaseAddress = new Uri($"http://127.0.0.1:{port}"), Timeout = TimeSpan.FromSeconds(10) };
    HttpResponseMessage? ready = null;
    for (var attempt = 0; attempt < 40; attempt++)
    {
        if (production.HasExited) throw new Exception($"Production API exited with code {production.ExitCode}");
        try { ready = await check.GetAsync("/api/v1/health"); break; }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException) { await Task.Delay(250); }
    }
    if (ready?.StatusCode != HttpStatusCode.OK ||
        (await check.GetAsync("/api/v1/session")).StatusCode != HttpStatusCode.NotFound ||
        (await check.GetAsync("/api/v1/session/options")).StatusCode != HttpStatusCode.NotFound ||
        (await check.GetAsync("/api/v1/accounts")).StatusCode != HttpStatusCode.NotFound ||
        (await check.GetAsync("/api/v1/clients")).StatusCode != HttpStatusCode.NotFound)
        throw new Exception("Production without a database exposed a session or private route");
    Console.WriteLine("PASS: local bootstrap not mapped in production");
    if (OperatingSystem.IsWindows()) CheckLauncherPipesUtf8(root);
    if (OperatingSystem.IsWindows()) CheckLauncherFindsFreePort(root);
}
finally
{
    if (!production.HasExited) production.Kill(entireProcessTree: true);
    await production.WaitForExitAsync();
}

// Windows PowerShell 5.1 pipes text to native commands with $OutputEncoding (US-ASCII by default), which would store
// accented seed names such as "Fertilización" as "Fertilizaci?n". Pipe one exactly as the launcher pipes migrations.
static void CheckLauncherPipesUtf8(string testsRoot)
{
    var launcher = File.ReadAllText(Path.Combine(testsRoot, "..", "tools", "start-backoffice-api.ps1"));
    var setup = System.Text.RegularExpressions.Regex.Match(launcher, @"^\$OutputEncoding\s*=.*$",
        System.Text.RegularExpressions.RegexOptions.Multiline).Value.Trim();
    if (setup.Length == 0) throw new Exception("Launcher must set $OutputEncoding to UTF-8 before piping migrations");
    var shell = Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe");
    var script = setup + "; 'Fertilización' | & '" + shell + "' -NoProfile -Command " +
        "'$m = New-Object IO.MemoryStream; [Console]::OpenStandardInput().CopyTo($m); [BitConverter]::ToString($m.ToArray())'";
    var start = new ProcessStartInfo(shell, "-NoProfile -EncodedCommand " +
        Convert.ToBase64String(System.Text.Encoding.Unicode.GetBytes(script))) { RedirectStandardOutput = true, UseShellExecute = false };
    using var child = Process.Start(start) ?? throw new Exception("Unable to start Windows PowerShell");
    var bytes = child.StandardOutput.ReadToEnd();
    child.WaitForExit();
    if (!bytes.Contains("C3-B3")) throw new Exception("Launcher pipe loses accents: " + bytes.Trim());
    Console.WriteLine("PASS: launcher pipes migrations to psql as UTF-8");
}

// The local launcher must not collide with other local apps: when its preferred port is taken it picks the next free
// one in its range, and it never returns a port something else is listening on.
static void CheckLauncherFindsFreePort(string testsRoot)
{
    var module = Path.GetFullPath(Path.Combine(testsRoot, "..", "tools", "local-ports.ps1"));
    if (!File.Exists(module)) throw new Exception("Launcher port module tools/local-ports.ps1 is missing");
    using var busy = new TcpListener(IPAddress.Loopback, 0);
    busy.Start();
    var taken = ((IPEndPoint)busy.LocalEndpoint).Port;
    var shell = Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe");
    string Run(string expression)
    {
        var script = ". '" + module + "'; " + expression;
        var start = new ProcessStartInfo(shell, "-NoProfile -ExecutionPolicy Bypass -EncodedCommand " +
            Convert.ToBase64String(System.Text.Encoding.Unicode.GetBytes(script))) { RedirectStandardOutput = true, UseShellExecute = false };
        using var child = Process.Start(start) ?? throw new Exception("Unable to start Windows PowerShell");
        var output = child.StandardOutput.ReadToEnd().Trim();
        child.WaitForExit();
        return output;
    }
    var moved = Run($"Find-FreeLocalPort -Preferred {taken} -First {taken} -Last {taken + 20}");
    if (!int.TryParse(moved, out var port) || port == taken || port < taken || port > taken + 20)
        throw new Exception($"Launcher kept a busy port or left its range: taken {taken}, got '{moved}'");
    if (Run($"Test-LocalPortFree {taken}") != "False") throw new Exception("Launcher reported a busy port as free");
    if (Run($"Test-LocalPortFree {port}") != "True") throw new Exception("Launcher reported its chosen port as busy");
    Console.WriteLine("PASS: launcher moves to a free port when its preferred one is taken");
}

