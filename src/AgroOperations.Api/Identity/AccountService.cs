using System.Security.Cryptography;
using AgroOperations.Api.Domain;
using Microsoft.AspNetCore.Identity;
using Npgsql;
using NpgsqlTypes;

namespace AgroOperations.Api.Identity;

public sealed record Account(Guid Id, string Email, string DisplayName, string Role, Guid? StaffId, bool Active, bool MustChangePassword,
    DateTime? LastLoginAt, long Revision);
public sealed record AccountDraft(string? Email, string? DisplayName, string? Role, Guid? StaffId);
public sealed record AccountChange(string? DisplayName, string? Role, Guid? StaffId, bool Active);
public sealed record CreatedAccount(Account Account, string TemporaryPassword);
/// <summary>What a session needs: the stamp ties a cookie to the password and account state it was issued for.</summary>
public sealed record SessionAccount(Guid Id, string Email, string DisplayName, string Role, bool MustChangePassword, string SecurityStamp);

/// <summary>
/// Personal accounts created by an administrator (no self sign-up, no email delivery yet). A new or reset account gets a
/// temporary password shown once and must change it at its next login; every password change or reset rotates the security
/// stamp, which revokes the sessions issued before. Accounts are deactivated, never deleted, and at least one active
/// administrator always remains; a change of the active flag also rotates the stamp, so a reactivation never revives a session.
/// </summary>
public sealed class AccountService(string connectionString)
{
    public const string Administrator = "administrador";
    public const string Engineer = "ingeniero";
    public const string PolicyMessage = "Password must have at least 12 characters, with upper and lower case letters and a digit";
    public const string IncorrectPasswordMessage = "Current password is incorrect";

    private const string Columns = "id,email,coalesce(display_name,email),role,staff_id,active,must_change_password,last_login_at,revision";
    // Serializes the writes that count active administrators, so two concurrent demotions cannot both pass the check.
    private const long AdministratorsLock = 0x4167726F41646D6E; // "AgroAdmn"
    private const string TemporaryAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";

    private static readonly PasswordHasher<IdentityAccount> Hasher = new();
    private static readonly string DummyHash = Hasher.HashPassword(new IdentityAccount { Id = Guid.Empty, Email = "dummy" }, "Dummy-Password-2026");

    /// <summary>ASP.NET Core Identity PasswordOptions with RequiredLength 12 and no symbol requirement.</summary>
    public static bool MeetsPolicy(string? password) =>
        password is { Length: >= 12 } && password.Any(char.IsDigit) && password.Any(char.IsUpper) && password.Any(char.IsLower);

    /// <summary>20 characters without look-alikes, at least one upper, one lower and one digit.</summary>
    public static string NewTemporaryPassword()
    {
        while (true)
        {
            var password = string.Concat(Enumerable.Range(0, 20).Select(_ => TemporaryAlphabet[RandomNumberGenerator.GetInt32(TemporaryAlphabet.Length)]));
            if (MeetsPolicy(password)) return password;
        }
    }

    private static string NewSecurityStamp() => Convert.ToHexString(RandomNumberGenerator.GetBytes(16));
    private static string Hash(Guid id, string password) => Hasher.HashPassword(new IdentityAccount { Id = id, Email = "" }, password);

    private static string Email(string? value)
    {
        var email = CatalogText.Required(value, "Email").ToLowerInvariant();
        try
        {
            if (!new System.Net.Mail.MailAddress(email).Address.Equals(email, StringComparison.Ordinal))
                throw new DomainValidationException("Invalid email");
        }
        catch (FormatException) { throw new DomainValidationException("Invalid email"); }
        return email;
    }

    private static string DisplayName(string? value)
    {
        var name = CatalogText.Required(value, "Display name");
        return name.Length <= 200 ? name : throw new DomainValidationException("Display name must have at most 200 characters");
    }

    private static string Role(string? value) => value?.Trim().ToLowerInvariant() is (Administrator or Engineer) and var role
        ? role : throw new DomainValidationException("Role must be administrador or ingeniero");

    private NpgsqlConnection Open()
    {
        var db = new NpgsqlConnection(connectionString);
        db.Open();
        return db;
    }

    private static Account Map(NpgsqlDataReader r) => new(r.GetGuid(0), r.GetString(1), r.GetString(2), r.GetString(3),
        r.IsDBNull(4) ? null : r.GetGuid(4), r.GetBoolean(5), r.GetBoolean(6), r.IsDBNull(7) ? null : r.GetDateTime(7), r.GetInt64(8));

    private static void Lock(NpgsqlConnection db, NpgsqlTransaction transaction)
    {
        using var command = new NpgsqlCommand($"SELECT pg_advisory_xact_lock({AdministratorsLock})", db, transaction);
        command.ExecuteNonQuery();
    }

    private static void RequireStaff(NpgsqlConnection db, NpgsqlTransaction transaction, Guid? staffId)
    {
        if (staffId is not { } id) return;
        using var command = new NpgsqlCommand("SELECT 1 FROM staff WHERE id=@id", db, transaction);
        command.Parameters.AddWithValue("id", id);
        if (command.ExecuteScalar() is null) throw new DomainNotFoundException();
    }

    private static long ActiveAdministrators(NpgsqlConnection db, NpgsqlTransaction transaction, Guid? except = null)
    {
        using var command = new NpgsqlCommand("SELECT count(*) FROM identity_accounts WHERE role=@role AND active AND id IS DISTINCT FROM @except", db, transaction);
        command.Parameters.AddWithValue("role", Administrator);
        command.Parameters.Add(new NpgsqlParameter("except", NpgsqlDbType.Uuid) { Value = (object?)except ?? DBNull.Value });
        return (long)command.ExecuteScalar()!;
    }

    private static Account Insert(NpgsqlConnection db, NpgsqlTransaction transaction, string email, string displayName, string role, Guid? staffId,
        string password)
    {
        var id = Guid.NewGuid();
        using var insert = new NpgsqlCommand($"""
            INSERT INTO identity_accounts(id,email,password_hash,active,security_stamp,display_name,role,staff_id,must_change_password)
            VALUES (@id,@email,@hash,true,@stamp,@name,@role,@staff,true) RETURNING {Columns}
            """, db, transaction);
        insert.Parameters.AddWithValue("id", id);
        insert.Parameters.AddWithValue("email", email);
        insert.Parameters.AddWithValue("hash", Hash(id, password));
        insert.Parameters.AddWithValue("stamp", NewSecurityStamp());
        insert.Parameters.AddWithValue("name", displayName);
        insert.Parameters.AddWithValue("role", role);
        insert.Parameters.Add(new NpgsqlParameter("staff", NpgsqlDbType.Uuid) { Value = (object?)staffId ?? DBNull.Value });
        try
        {
            using var row = insert.ExecuteReader();
            row.Read();
            return Map(row);
        }
        catch (PostgresException e) when (e.SqlState == PostgresErrorCodes.UniqueViolation)
        {
            throw new DomainDuplicateException("Duplicate email");
        }
    }

    /// <summary>Unknown, wrong and inactive all return null after one hash verification, so they take the same path.</summary>
    public SessionAccount? Login(string? email, string? password)
    {
        using var db = Open();
        using var find = new NpgsqlCommand("SELECT id,email,coalesce(display_name,email),role,must_change_password,security_stamp,password_hash,active " +
            "FROM identity_accounts WHERE lower(email)=lower(@email)", db);
        find.Parameters.AddWithValue("email", email?.Trim() ?? "");
        SessionAccount? account = null;
        string hash = DummyHash;
        var active = false;
        using (var row = find.ExecuteReader())
            if (row.Read())
            {
                account = new SessionAccount(row.GetGuid(0), row.GetString(1), row.GetString(2), row.GetString(3), row.GetBoolean(4), row.GetString(5));
                hash = row.GetString(6);
                active = row.GetBoolean(7);
            }
        var verified = Hasher.VerifyHashedPassword(new IdentityAccount { Id = account?.Id ?? Guid.Empty, Email = "" }, hash, password ?? "");
        if (account is null || !active || verified == PasswordVerificationResult.Failed) return null;
        using var seen = new NpgsqlCommand("UPDATE identity_accounts SET last_login_at=now() WHERE id=@id", db);
        seen.Parameters.AddWithValue("id", account.Id);
        seen.ExecuteNonQuery();
        return account;
    }

    /// <summary>The current state of an active account, or null when it is missing or deactivated.</summary>
    public SessionAccount? FindActive(Guid id)
    {
        using var db = Open();
        using var find = new NpgsqlCommand("SELECT id,email,coalesce(display_name,email),role,must_change_password,security_stamp " +
            "FROM identity_accounts WHERE id=@id AND active", db);
        find.Parameters.AddWithValue("id", id);
        using var row = find.ExecuteReader();
        return row.Read()
            ? new SessionAccount(row.GetGuid(0), row.GetString(1), row.GetString(2), row.GetString(3), row.GetBoolean(4), row.GetString(5))
            : null;
    }

    public IReadOnlyList<Account> List()
    {
        using var db = Open();
        using var list = new NpgsqlCommand($"SELECT {Columns} FROM identity_accounts ORDER BY lower(email)", db);
        using var rows = list.ExecuteReader();
        var accounts = new List<Account>();
        while (rows.Read()) accounts.Add(Map(rows));
        return accounts;
    }

    /// <summary>The temporary password is returned once and stored only as a hash.</summary>
    public CreatedAccount Create(AccountDraft draft)
    {
        var email = Email(draft.Email);
        var displayName = DisplayName(draft.DisplayName);
        var role = Role(draft.Role);
        using var db = Open();
        using var transaction = db.BeginTransaction();
        RequireStaff(db, transaction, draft.StaffId);
        var password = NewTemporaryPassword();
        var account = Insert(db, transaction, email, displayName, role, draft.StaffId, password);
        transaction.Commit();
        return new CreatedAccount(account, password);
    }

    public Account Update(Guid id, long revision, AccountChange change)
    {
        var displayName = DisplayName(change.DisplayName);
        var role = Role(change.Role);
        using var db = Open();
        using var transaction = db.BeginTransaction();
        Lock(db, transaction);
        using (var current = new NpgsqlCommand("SELECT revision FROM identity_accounts WHERE id=@id FOR UPDATE", db, transaction))
        {
            current.Parameters.AddWithValue("id", id);
            if (current.ExecuteScalar() is not long stored) throw new DomainNotFoundException();
            if (stored != revision) throw new DomainConflictException();
        }
        RequireStaff(db, transaction, change.StaffId);
        if ((role != Administrator || !change.Active) && ActiveAdministrators(db, transaction, except: id) == 0)
            throw new DomainStateException("At least one active administrator is required");
        using var update = new NpgsqlCommand($"""
            UPDATE identity_accounts SET display_name=@name,role=@role,staff_id=@staff,active=@active,revision=revision+1,
                security_stamp=CASE WHEN active IS DISTINCT FROM @active THEN @stamp ELSE security_stamp END
            WHERE id=@id RETURNING {Columns}
            """, db, transaction);
        update.Parameters.AddWithValue("stamp", NewSecurityStamp());
        update.Parameters.AddWithValue("id", id);
        update.Parameters.AddWithValue("name", displayName);
        update.Parameters.AddWithValue("role", role);
        update.Parameters.Add(new NpgsqlParameter("staff", NpgsqlDbType.Uuid) { Value = (object?)change.StaffId ?? DBNull.Value });
        update.Parameters.AddWithValue("active", change.Active);
        Account account;
        using (var row = update.ExecuteReader())
        {
            row.Read();
            account = Map(row);
        }
        transaction.Commit();
        return account;
    }

    /// <summary>A new temporary password that must be changed; the stamp rotates, so the account's sessions end.</summary>
    public string ResetPassword(Guid id, long revision)
    {
        using var db = Open();
        using var transaction = db.BeginTransaction();
        using (var current = new NpgsqlCommand("SELECT revision FROM identity_accounts WHERE id=@id FOR UPDATE", db, transaction))
        {
            current.Parameters.AddWithValue("id", id);
            if (current.ExecuteScalar() is not long stored) throw new DomainNotFoundException();
            if (stored != revision) throw new DomainConflictException();
        }
        var password = NewTemporaryPassword();
        using var reset = new NpgsqlCommand("""
            UPDATE identity_accounts SET password_hash=@hash,security_stamp=@stamp,must_change_password=true,revision=revision+1 WHERE id=@id
            """, db, transaction);
        reset.Parameters.AddWithValue("id", id);
        reset.Parameters.AddWithValue("hash", Hash(id, password));
        reset.Parameters.AddWithValue("stamp", NewSecurityStamp());
        reset.ExecuteNonQuery();
        transaction.Commit();
        return password;
    }

    /// <summary>Checks the current password, then difference, then policy; the stamp rotates and the forced change clears.</summary>
    public SessionAccount ChangePassword(Guid id, string? currentPassword, string? newPassword)
    {
        using var db = Open();
        using var transaction = db.BeginTransaction();
        string hash;
        using (var current = new NpgsqlCommand("SELECT password_hash FROM identity_accounts WHERE id=@id AND active FOR UPDATE", db, transaction))
        {
            current.Parameters.AddWithValue("id", id);
            hash = current.ExecuteScalar() as string ?? throw new DomainNotFoundException();
        }
        var account = new IdentityAccount { Id = id, Email = "" };
        if (Hasher.VerifyHashedPassword(account, hash, currentPassword ?? "") == PasswordVerificationResult.Failed)
            throw new DomainValidationException(IncorrectPasswordMessage);
        if (newPassword == currentPassword) throw new DomainValidationException("New password must be different");
        if (!MeetsPolicy(newPassword)) throw new DomainValidationException(PolicyMessage);
        using var change = new NpgsqlCommand("""
            UPDATE identity_accounts SET password_hash=@hash,security_stamp=@stamp,must_change_password=false,revision=revision+1 WHERE id=@id
            RETURNING id,email,coalesce(display_name,email),role,must_change_password,security_stamp
            """, db, transaction);
        change.Parameters.AddWithValue("id", id);
        change.Parameters.AddWithValue("hash", Hash(id, newPassword!));
        change.Parameters.AddWithValue("stamp", NewSecurityStamp());
        SessionAccount session;
        using (var row = change.ExecuteReader())
        {
            row.Read();
            session = new SessionAccount(row.GetGuid(0), row.GetString(1), row.GetString(2), row.GetString(3), row.GetBoolean(4), row.GetString(5));
        }
        transaction.Commit();
        return session;
    }

    /// <summary>Creates the deployment's first administrator, who must change the password, only while no active administrator exists.</summary>
    public bool EnsureBootstrapAdministrator(string email, string password)
    {
        var normalized = Email(email);
        if (!MeetsPolicy(password)) throw new DomainValidationException(PolicyMessage);
        using var db = Open();
        using var transaction = db.BeginTransaction();
        Lock(db, transaction);
        if (ActiveAdministrators(db, transaction) > 0) return false;
        Insert(db, transaction, normalized, "Administrador", Administrator, null, password);
        transaction.Commit();
        return true;
    }
}
