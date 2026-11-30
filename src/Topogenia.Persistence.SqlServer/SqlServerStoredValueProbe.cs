// SqlServerStoredValueProbe.cs
// Reads one column of one row as SQL Server keeps it, beyond the conversions of the model, for the tests of the columns only.

using System.Data.Common;

namespace Topogenia.Persistence.SqlServer;

/// <summary>
/// What the tests of the columns need from SQL Server, kept here because no SQL text lives outside the providers (spec
/// 3.2): the text that one column of one row holds, the row named by a column of a single value written as a text, read
/// by the engine itself and not through the conversion of the model. The connection is open. No type of the application
/// uses it; visible to the persistence tests only.
/// </summary>
internal static class SqlServerStoredValueProbe
{
    /// <summary>The text of <paramref name="column"/> in the row of <paramref name="schema"/>.<paramref name="table"/> whose <paramref name="keyColumn"/> is <paramref name="key"/>; null for no text.</summary>
    public static async Task<string?> ReadAsync(DbConnection connection, string schema, string table, string column, string keyColumn, string key,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(connection);
        await using var command = connection.CreateCommand();
        command.CommandText = $"SELECT {Quoted(column)} FROM {Quoted(schema)}.{Quoted(table)} WHERE {Quoted(keyColumn)} = @key;";
        var parameter = command.CreateParameter();
        parameter.ParameterName = "@key";
        parameter.Value = key;
        command.Parameters.Add(parameter);
        var value = await command.ExecuteScalarAsync(cancellationToken);
        return value is null or DBNull ? null : (string)value;
    }

    private static string Quoted(string name) => "[" + name.Replace("]", "]]", StringComparison.Ordinal) + "]";
}
