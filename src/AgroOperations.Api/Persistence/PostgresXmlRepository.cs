using System.Xml.Linq;
using Microsoft.AspNetCore.DataProtection.Repositories;
using Npgsql;

namespace AgroOperations.Api.Persistence;

/// <summary>
/// Keeps the data protection key ring in data_protection_keys (015), so session cookies survive restarts and redeploys of a
/// container without a persistent disk. The keys are stored unencrypted: the database is private to the environment.
/// </summary>
public sealed class PostgresXmlRepository(string connectionString) : IXmlRepository
{
    public IReadOnlyCollection<XElement> GetAllElements()
    {
        using var db = new NpgsqlConnection(connectionString);
        db.Open();
        using var read = new NpgsqlCommand("SELECT xml FROM data_protection_keys ORDER BY id", db);
        using var rows = read.ExecuteReader();
        var elements = new List<XElement>();
        while (rows.Read()) elements.Add(XElement.Parse(rows.GetString(0)));
        return elements;
    }

    public void StoreElement(XElement element, string friendlyName)
    {
        using var db = new NpgsqlConnection(connectionString);
        db.Open();
        using var insert = new NpgsqlCommand("INSERT INTO data_protection_keys(friendly_name,xml) VALUES (@name,@xml)", db);
        insert.Parameters.AddWithValue("name", friendlyName);
        insert.Parameters.AddWithValue("xml", element.ToString(SaveOptions.DisableFormatting));
        insert.ExecuteNonQuery();
    }
}
