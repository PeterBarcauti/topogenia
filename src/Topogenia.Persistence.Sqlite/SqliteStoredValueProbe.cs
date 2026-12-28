// SqliteStoredValueProbe.cs
// Reads one column of one row, or every row of every table, as SQLite keeps it, beyond the conversions of the model, for the tests of the columns and of the migrations only.

using System.Data.Common;

namespace Topogenia.Persistence.Sqlite;

/// <summary>
/// What the tests of the columns and of the migrations need from SQLite, kept here because no SQL text lives outside the
/// providers (spec 3.2, ADR 025): the text that one column of one row holds, the row named by a column of a single value
/// written as a text; the tables of a file and every row of one of them, to compare a database before and after a
/// migration (3.6, lot 13, task 13.19). Read by the engine itself and not through the conversion of the model. The
/// connection is open. No type of the application uses it; visible to the persistence tests only.
/// </summary>
internal static class SqliteStoredValueProbe
{
    /// <summary>The text of <paramref name="column"/> in the row of <paramref name="table"/> whose <paramref name="keyColumn"/> is <paramref name="key"/>; null for no text.</summary>
    public static async Task<string?> ReadAsync(DbConnection connection, string table, string column, string keyColumn, string key, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(connection);
        await using var command = connection.CreateCommand();
        command.CommandText = $"SELECT {Quoted(column)} FROM {Quoted(table)} WHERE {Quoted(keyColumn)} = @key;";
        var parameter = command.CreateParameter();
        parameter.ParameterName = "@key";
        parameter.Value = key;
        command.Parameters.Add(parameter);
        var value = await command.ExecuteScalarAsync(cancellationToken);
        return value is null or DBNull ? null : (string)value;
    }

    /// <summary>The tables of the file, but those of SQLite itself, in the order of their names.</summary>
    public static async Task<IReadOnlyList<string>> TablesAsync(DbConnection connection, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(connection);
        await using var command = connection.CreateCommand();
        command.CommandText = "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite[_]%' ESCAPE '[' ORDER BY name;";
        var tables = new List<string>();
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        while (await reader.ReadAsync(cancellationToken))
            tables.Add(reader.GetString(0));
        return tables;
    }

    /// <summary>Every row of <paramref name="table"/>: the names of its columns in their order, then the values of each row as the engine gives them (<see cref="DBNull"/> for none).</summary>
    public static async Task<(IReadOnlyList<string> Columns, IReadOnlyList<object[]> Rows)> RowsAsync(DbConnection connection, string table,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(connection);
        await using var command = connection.CreateCommand();
        command.CommandText = $"SELECT * FROM {Quoted(table)};";
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        var columns = Enumerable.Range(0, reader.FieldCount).Select(reader.GetName).ToList();
        var rows = new List<object[]>();
        while (await reader.ReadAsync(cancellationToken))
        {
            var row = new object[reader.FieldCount];
            reader.GetValues(row);
            rows.Add(row);
        }
        return (columns, rows);
    }

    private static string Quoted(string name) => "\"" + name.Replace("\"", "\"\"", StringComparison.Ordinal) + "\"";
}
