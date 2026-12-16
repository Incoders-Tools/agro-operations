using AgroOperations.Api.Domain;
using Npgsql;

namespace AgroOperations.Api.Persistence;

public sealed class PostgresEngineerNoteRepository(string connectionString) : IEngineerNoteRepository
{
    private const string Columns = "id,question_key,body,author_name,created_at";

    private static EngineerNote Map(NpgsqlDataReader r) =>
        new(r.GetGuid(0), r.GetString(1), r.GetString(2), r.GetString(3), EngineerNoteService.Initials(r.GetString(3)), r.GetFieldValue<DateTimeOffset>(4));

    private NpgsqlConnection Open()
    {
        var db = new NpgsqlConnection(connectionString);
        db.Open();
        return db;
    }

    public EngineerNote Create(string questionKey, string body, string authorEmail)
    {
        using var db = Open();
        // The name is a snapshot taken when the answer is written; accounts compare emails case-insensitively.
        using var cmd = new NpgsqlCommand($"""
            INSERT INTO engineer_note_answer(id,question_key,body,author_email,author_name)
            SELECT @id,@key,@body,@email,coalesce(
              (SELECT coalesce(a.display_name,s.full_name) FROM identity_accounts a LEFT JOIN staff s ON s.id=a.staff_id
               WHERE lower(a.email)=@email ORDER BY a.active DESC,a.id LIMIT 1),
              (SELECT s.full_name FROM staff s WHERE lower(s.email)=@email ORDER BY s.active DESC,s.full_name,s.id LIMIT 1),
              @localPart)
            RETURNING {Columns}
            """, db);
        cmd.Parameters.AddWithValue("id", Guid.NewGuid());
        cmd.Parameters.AddWithValue("key", questionKey);
        cmd.Parameters.AddWithValue("body", body);
        cmd.Parameters.AddWithValue("email", authorEmail);
        var at = authorEmail.IndexOf('@');
        cmd.Parameters.AddWithValue("localPart", at > 0 ? authorEmail[..at] : authorEmail);
        using var row = cmd.ExecuteReader();
        row.Read();
        return Map(row);
    }

    public IReadOnlyList<EngineerNote> List(string questionKey)
    {
        using var db = Open();
        using var cmd = new NpgsqlCommand($"SELECT {Columns} FROM engineer_note_answer WHERE question_key=@key ORDER BY created_at,id", db);
        cmd.Parameters.AddWithValue("key", questionKey);
        using var row = cmd.ExecuteReader();
        var notes = new List<EngineerNote>();
        while (row.Read()) notes.Add(Map(row));
        return notes;
    }
}
