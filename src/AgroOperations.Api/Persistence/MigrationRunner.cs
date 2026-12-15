using System.Text;
using AgroOperations.Api.Domain;
using AgroOperations.Api.Identity;
using Npgsql;

namespace AgroOperations.Api.Persistence;

public sealed record Migration(string Name, string Sql);

public sealed class MigrationException(string message, Exception? inner = null) : Exception(message, inner);

/// <summary>
/// Applies the embedded migrations not yet recorded in schema_migrations, in name order, each in its own transaction, under an
/// advisory lock so two deployments never migrate at once. The runner owns schema_migrations; no migration creates it.
/// </summary>
public static class MigrationRunner
{
    private const long LockKey = 0x4167726F4D696772; // "AgroMigr"
    private const string ResourcePrefix = "AgroOperations.Api.Migrations.";

    public static IReadOnlyList<Migration> Embedded()
    {
        var assembly = typeof(MigrationRunner).Assembly;
        return [.. assembly.GetManifestResourceNames()
            .Where(name => name.StartsWith(ResourcePrefix, StringComparison.Ordinal) && name.EndsWith(".sql", StringComparison.Ordinal))
            .Select(name =>
            {
                using var reader = new StreamReader(assembly.GetManifestResourceStream(name)!, Encoding.UTF8);
                return new Migration(name[ResourcePrefix.Length..], reader.ReadToEnd());
            })
            .OrderBy(migration => migration.Name, StringComparer.Ordinal)];
    }

    /// <summary>
    /// Returns the names applied now. With a baseline, which needs an empty schema_migrations, every migration up to and including
    /// it is recorded without running (a database created by the old launcher), then the rest are applied. A database without the
    /// clients table was never migrated, so a baseline there is refused before anything is recorded.
    /// </summary>
    public static IReadOnlyList<string> Apply(string connectionString, IReadOnlyList<Migration> migrations, string? baseline = null)
    {
        var ordered = migrations.OrderBy(migration => migration.Name, StringComparer.Ordinal).ToList();
        if (baseline is not null && ordered.All(migration => migration.Name != baseline))
            throw new MigrationException($"Unknown baseline migration {baseline}");
        using var db = new NpgsqlConnection(connectionString);
        db.Open();
        Execute(db, null, $"SELECT pg_advisory_lock({LockKey})");
        try
        {
            if (baseline is not null)
            {
                using var clients = new NpgsqlCommand("SELECT to_regclass('clients') IS NOT NULL", db);
                if (clients.ExecuteScalar() is not true)
                    throw new MigrationException("A baseline needs an existing database: the clients table is missing");
            }
            Execute(db, null, "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
            var recorded = new HashSet<string>(StringComparer.Ordinal);
            using (var read = new NpgsqlCommand("SELECT name FROM schema_migrations", db))
            using (var rows = read.ExecuteReader())
                while (rows.Read()) recorded.Add(rows.GetString(0));
            if (baseline is not null)
            {
                if (recorded.Count != 0) throw new MigrationException("A baseline needs an empty schema_migrations table");
                using var transaction = db.BeginTransaction();
                foreach (var migration in ordered.TakeWhile(migration => string.CompareOrdinal(migration.Name, baseline) <= 0))
                {
                    Record(db, transaction, migration.Name);
                    recorded.Add(migration.Name);
                }
                transaction.Commit();
            }
            var applied = new List<string>();
            foreach (var migration in ordered.Where(migration => !recorded.Contains(migration.Name)))
            {
                using var transaction = db.BeginTransaction();
                try
                {
                    Execute(db, transaction, migration.Sql);
                    Record(db, transaction, migration.Name);
                    transaction.Commit();
                }
                catch (PostgresException error)
                {
                    throw new MigrationException($"{migration.Name} failed: {error.MessageText}", error);
                }
                applied.Add(migration.Name);
            }
            return applied;
        }
        finally { Execute(db, null, $"SELECT pg_advisory_unlock({LockKey})"); }
    }

    private static void Execute(NpgsqlConnection db, NpgsqlTransaction? transaction, string sql)
    {
        using var command = new NpgsqlCommand(sql, db, transaction) { CommandTimeout = 600 };
        command.ExecuteNonQuery();
    }

    private static void Record(NpgsqlConnection db, NpgsqlTransaction transaction, string name)
    {
        using var command = new NpgsqlCommand("INSERT INTO schema_migrations(name) VALUES (@name)", db, transaction);
        command.Parameters.AddWithValue("name", name);
        command.ExecuteNonQuery();
    }
}

/// <summary>
/// `dotnet AgroOperations.Api.dll migrate [--baseline &lt;file&gt;]`: the pre-deploy step. Reads AGRO_DATABASE, then creates the
/// first administrator from AGRO_BOOTSTRAP_ADMIN_EMAIL and AGRO_BOOTSTRAP_ADMIN_PASSWORD while no active administrator exists.
/// Exits non-zero on any failure. Never writes the connection string or a password.
/// </summary>
public static class MigrateCommand
{
    public static int Run(string[] arguments, TextWriter output, TextWriter error)
    {
        string? baseline = null;
        if (arguments is ["--baseline", var file]) baseline = file;
        else if (arguments.Length != 0)
        {
            error.WriteLine("Usage: migrate [--baseline <migration file>]");
            return 2;
        }
        var database = Environment.GetEnvironmentVariable("AGRO_DATABASE");
        if (string.IsNullOrWhiteSpace(database))
        {
            error.WriteLine("AGRO_DATABASE is required");
            return 2;
        }
        try
        {
            var connectionString = DatabaseConnection.Normalize(database);
            var applied = MigrationRunner.Apply(connectionString, MigrationRunner.Embedded(), baseline);
            if (baseline is not null) output.WriteLine($"Recorded the migrations up to {baseline} as applied.");
            foreach (var name in applied) output.WriteLine($"Applied {name}.");
            if (applied.Count == 0) output.WriteLine("Schema up to date.");
            var email = Environment.GetEnvironmentVariable("AGRO_BOOTSTRAP_ADMIN_EMAIL");
            var password = Environment.GetEnvironmentVariable("AGRO_BOOTSTRAP_ADMIN_PASSWORD");
            if (string.IsNullOrWhiteSpace(email) || string.IsNullOrEmpty(password)) return 0;
            try
            {
                output.WriteLine(new AccountService(connectionString).EnsureBootstrapAdministrator(email, password)
                    ? "Created the bootstrap administrator; it must change its password at first login."
                    : "An active administrator exists; the bootstrap administrator was not created.");
            }
            catch (Exception rejected) when (rejected is DomainValidationException or DomainDuplicateException)
            {
                error.WriteLine($"Bootstrap administrator rejected: {rejected.Message}");
                return 1;
            }
            return 0;
        }
        catch (Exception failure) when (failure is MigrationException or NpgsqlException or ArgumentException or UriFormatException)
        {
            error.WriteLine($"Migration failed: {failure.Message}");
            return 1;
        }
    }
}
