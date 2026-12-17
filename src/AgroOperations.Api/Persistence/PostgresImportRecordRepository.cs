using AgroOperations.Api.Domain;
using Npgsql;
using NpgsqlTypes;

namespace AgroOperations.Api.Persistence;

public sealed class PostgresImportRecordRepository(string connectionString) : IImportRecordRepository
{
    private static ImportRecord Map(NpgsqlDataReader r) =>
        new(r.GetGuid(0), r.GetString(1), r.GetGuid(2), r.GetString(3), r.GetBoolean(4), r.GetString(5));

    public ImportRecord? Find(string entityType, Guid entityId)
    {
        using var db = new NpgsqlConnection(connectionString);
        db.Open();
        using var cmd = new NpgsqlCommand(
            "SELECT id,entity_type,entity_id,source_reference,verified,raw_payload::text FROM import_records WHERE entity_type=@type AND entity_id=@id", db);
        cmd.Parameters.AddWithValue("type", entityType);
        cmd.Parameters.AddWithValue("id", entityId);
        using var row = cmd.ExecuteReader();
        return row.Read() ? Map(row) : null;
    }

    public ImportRecord Create(string entityType, Guid entityId, string sourceReference, string rawPayloadJson)
    {
        using var db = new NpgsqlConnection(connectionString);
        db.Open();
        using var cmd = new NpgsqlCommand(
            "INSERT INTO import_records(id,entity_type,entity_id,source_reference,raw_payload) VALUES (@id,@type,@entityId,@source,@payload::jsonb) RETURNING id,entity_type,entity_id,source_reference,verified,raw_payload::text", db);
        cmd.Parameters.AddWithValue("id", Guid.NewGuid());
        cmd.Parameters.AddWithValue("type", entityType);
        cmd.Parameters.AddWithValue("entityId", entityId);
        cmd.Parameters.AddWithValue("source", sourceReference);
        cmd.Parameters.Add(new NpgsqlParameter("payload", NpgsqlDbType.Jsonb) { Value = rawPayloadJson });
        using var row = cmd.ExecuteReader();
        row.Read();
        return Map(row);
    }

    public IReadOnlyList<ImportRecord> List()
    {
        using var db = new NpgsqlConnection(connectionString);
        db.Open();
        using var cmd = new NpgsqlCommand("SELECT id,entity_type,entity_id,source_reference,verified,raw_payload::text FROM import_records ORDER BY id", db);
        using var row = cmd.ExecuteReader();
        var records = new List<ImportRecord>();
        while (row.Read()) records.Add(Map(row));
        return records;
    }

    public ImportRecordPage Page(string? text, string? entityType, Guid? entityId, int limit, int offset)
    {
        using var db = new NpgsqlConnection(connectionString);
        db.Open();
        // strpos rather than LIKE, so % and _ in the search are plain characters; the row is the payload as stored JSON text.
        const string where = """
            WHERE (@type IS NULL OR entity_type=@type) AND (@entity IS NULL OR entity_id=@entity)
              AND (@text IS NULL OR strpos(lower(source_reference || ' ' || entity_type || ' ' || raw_payload::text), lower(@text))>0)
            """;
        void Bind(NpgsqlCommand cmd)
        {
            cmd.Parameters.Add(new NpgsqlParameter("type", NpgsqlDbType.Text) { Value = (object?)entityType ?? DBNull.Value });
            cmd.Parameters.Add(new NpgsqlParameter("entity", NpgsqlDbType.Uuid) { Value = (object?)entityId ?? DBNull.Value });
            cmd.Parameters.Add(new NpgsqlParameter("text", NpgsqlDbType.Text) { Value = (object?)text ?? DBNull.Value });
        }
        // One snapshot for the page and its total, so a concurrent import cannot make them disagree.
        using var tx = db.BeginTransaction(System.Data.IsolationLevel.RepeatableRead);
        int total;
        using (var count = new NpgsqlCommand($"SELECT count(*)::integer FROM import_records {where}", db, tx))
        {
            Bind(count);
            total = (int)count.ExecuteScalar()!;
        }
        using var cmd = new NpgsqlCommand($"""
            SELECT id,entity_type,entity_id,source_reference,verified,raw_payload::text FROM import_records {where}
            ORDER BY created_at DESC,id LIMIT @limit OFFSET @offset
            """, db, tx);
        Bind(cmd);
        cmd.Parameters.AddWithValue("limit", limit);
        cmd.Parameters.AddWithValue("offset", offset);
        var records = new List<ImportRecord>();
        using (var row = cmd.ExecuteReader())
            while (row.Read()) records.Add(Map(row));
        tx.Commit();
        return new(records, total);
    }
}
