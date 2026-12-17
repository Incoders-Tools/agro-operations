using AgroOperations.Api.Domain;
using Npgsql;

namespace AgroOperations.Api.Persistence;

/// <summary>
/// Deactivation, deletion and the active-reference rule shared by the repositories of master, catalog and dependent records.
/// Table and column names always come from the repositories, never from a request.
/// </summary>
internal static class RecordLifecycle
{
    /// <summary>
    /// Sets the active flag under the revision and returns the record read with columns. No row is a stale revision when the record
    /// exists, else not found.
    /// </summary>
    public static T SetActive<T>(string connectionString, string table, string columns, Guid id, long revision, bool active,
        Func<NpgsqlDataReader, T> map)
    {
        using var db = new NpgsqlConnection(connectionString);
        db.Open();
        using (var update = new NpgsqlCommand($"UPDATE {table} SET active=@active,revision=revision+1 WHERE id=@id AND revision=@revision RETURNING {columns}", db))
        {
            update.Parameters.AddWithValue("id", id);
            update.Parameters.AddWithValue("revision", revision);
            update.Parameters.AddWithValue("active", active);
            using var row = update.ExecuteReader();
            if (row.Read()) return map(row);
        }
        using var exists = new NpgsqlCommand($"SELECT EXISTS(SELECT 1 FROM {table} WHERE id=@id)", db);
        exists.Parameters.AddWithValue("id", id);
        if ((bool)exists.ExecuteScalar()!) throw new DomainConflictException();
        throw new DomainNotFoundException();
    }

    /// <summary>
    /// Deletes one record in one transaction: locks it (a missing record is not found, another revision stale), refuses it while an
    /// import provenance of provenanceType traces it, runs prepare (state rules of the record), deletes the dependent rows (statements
    /// over @id that mean nothing without the record), then the record. A record any other row references fails its foreign key
    /// (every one is RESTRICT): "In use", and the whole transaction rolls back.
    /// </summary>
    public static void Delete(string connectionString, string table, Guid id, long revision, string? provenanceType = null, string? dependents = null,
        Action<NpgsqlConnection, NpgsqlTransaction>? prepare = null)
    {
        using var db = new NpgsqlConnection(connectionString);
        db.Open();
        using var tx = db.BeginTransaction();
        using (var current = new NpgsqlCommand($"SELECT revision FROM {table} WHERE id=@id FOR UPDATE", db, tx))
        {
            current.Parameters.AddWithValue("id", id);
            var stored = current.ExecuteScalar() ?? throw new DomainNotFoundException();
            if ((long)stored != revision) throw new DomainConflictException();
        }
        if (provenanceType is not null)
        {
            using var traced = new NpgsqlCommand("SELECT EXISTS(SELECT 1 FROM import_records WHERE entity_type=@type AND entity_id=@id)", db, tx);
            traced.Parameters.AddWithValue("type", provenanceType);
            traced.Parameters.AddWithValue("id", id);
            if ((bool)traced.ExecuteScalar()!) throw new DomainStateException(RecordRules.InUse);
        }
        prepare?.Invoke(db, tx);
        using var delete = new NpgsqlCommand($"{dependents}{(dependents is null ? "" : ";")}DELETE FROM {table} WHERE id=@id", db, tx);
        delete.Parameters.AddWithValue("id", id);
        try { delete.ExecuteNonQuery(); }
        catch (PostgresException e) when (e.SqlState == PostgresErrorCodes.ForeignKeyViolation)
        {
            throw new DomainStateException(RecordRules.InUse);
        }
        tx.Commit();
    }

    /// <summary>
    /// Rejects a write that names an inactive row of table among ids, except the ones in kept: the references the record already had,
    /// which an update may keep. Missing rows are left to the caller's not-found check.
    /// </summary>
    public static void RequireActive(NpgsqlConnection db, NpgsqlTransaction? tx, string table, IEnumerable<Guid?> ids, IEnumerable<Guid?>? kept = null)
    {
        var added = ids.OfType<Guid>().Except((kept ?? []).OfType<Guid>()).ToArray();
        if (added.Length == 0) return;
        using var inactive = new NpgsqlCommand($"SELECT EXISTS(SELECT 1 FROM {table} WHERE id = ANY(@ids) AND NOT active)", db, tx);
        inactive.Parameters.AddWithValue("ids", added);
        if ((bool)inactive.ExecuteScalar()!) throw new DomainValidationException(RecordRules.InactiveReference);
    }

    /// <summary><see cref="RequireActive(NpgsqlConnection, NpgsqlTransaction?, string, IEnumerable{Guid?}, IEnumerable{Guid?}?)"/> on its own connection.</summary>
    public static void RequireActive(string connectionString, string table, Guid? id, Guid? kept = null)
    {
        if (id is null || id == kept) return;
        using var db = new NpgsqlConnection(connectionString);
        db.Open();
        RequireActive(db, null, table, [id], [kept]);
    }
}
