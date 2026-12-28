// SqlServerStoredValueProbe.cs
// Reads one column of one row, or every row of every table, as SQL Server keeps it, beyond the conversions of the model, and copies rows in as they are, for the tests of the columns and of the migrations only.

using System.Data;
using System.Data.Common;
using Microsoft.Data.SqlClient;

namespace Topogenia.Persistence.SqlServer;

/// <summary>
/// What the tests of the columns and of the migrations need from SQL Server, kept here because no SQL text lives outside
/// the providers (spec 3.2): the text that one column of one row holds, the row named by a column of a single value
/// written as a text; the tables of a schema and every row of one of them, to compare a database before and after a
/// migration; the types of the columns of a table, and rows copied into it as they are, then every constraint of the table
/// checked again, to bring the rows of a real database of an earlier version onto this engine; a statistics object added
/// by hand, which a change of the type of its column must not trip on (3.6, lot 13, task 13.19).
/// Read and written by the engine itself and not through the conversion of the model. The connection is open. No type of
/// the application uses it; visible to the persistence tests only.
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

    /// <summary>The tables of <paramref name="schema"/>, in the order of their names.</summary>
    public static async Task<IReadOnlyList<string>> TablesAsync(DbConnection connection, string schema, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(connection);
        await using var command = connection.CreateCommand();
        command.CommandText = "SELECT t.name FROM sys.tables AS t WHERE t.schema_id = SCHEMA_ID(@schema) ORDER BY t.name;";
        AddText(command, "@schema", schema);
        var tables = new List<string>();
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        while (await reader.ReadAsync(cancellationToken))
            tables.Add(reader.GetString(0));
        return tables;
    }

    /// <summary>Every row of <paramref name="schema"/>.<paramref name="table"/>: the names of its columns in their order, then the values of each row as the engine gives them (<see cref="DBNull"/> for none).</summary>
    public static async Task<(IReadOnlyList<string> Columns, IReadOnlyList<object[]> Rows)> RowsAsync(DbConnection connection, string schema, string table,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(connection);
        await using var command = connection.CreateCommand();
        command.CommandText = $"SELECT * FROM {Quoted(schema)}.{Quoted(table)};";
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

    /// <summary>The name of the type of each column of <paramref name="schema"/>.<paramref name="table"/> (`uniqueidentifier`, `datetime2`, `nvarchar`...).</summary>
    public static async Task<IReadOnlyDictionary<string, string>> ColumnTypesAsync(DbConnection connection, string schema, string table,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(connection);
        await using var command = connection.CreateCommand();
        command.CommandText = "SELECT c.name, ty.name FROM sys.columns AS c JOIN sys.types AS ty ON ty.user_type_id = c.user_type_id WHERE c.object_id = OBJECT_ID(@table);";
        AddText(command, "@table", $"{Quoted(schema)}.{Quoted(table)}");
        var types = new Dictionary<string, string>(StringComparer.Ordinal);
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        while (await reader.ReadAsync(cancellationToken))
            types.Add(reader.GetString(0), reader.GetString(1));
        return types;
    }

    /// <summary>
    /// Copies <paramref name="rows"/> into <paramref name="schema"/>.<paramref name="table"/>, each column by its name, as
    /// they are: no constraint is checked while they go in, so that tables tied by their references are copied in any
    /// order; <see cref="CheckAsync"/> checks them all once every table is copied.
    /// </summary>
    public static async Task CopyAsync(DbConnection connection, string schema, string table, DataTable rows, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(rows);
        using var copy = new SqlBulkCopy((SqlConnection)connection, SqlBulkCopyOptions.KeepNulls, null)
        {
            DestinationTableName = $"{Quoted(schema)}.{Quoted(table)}",
            BulkCopyTimeout = 600,
        };
        foreach (DataColumn column in rows.Columns)
            copy.ColumnMappings.Add(column.ColumnName, column.ColumnName);
        await copy.WriteToServerAsync(rows, cancellationToken);
    }

    /// <summary>Checks every reference and every CHECK of <paramref name="schema"/>.<paramref name="table"/> against its rows, and makes them trusted again (refused if a row breaks one).</summary>
    public static async Task CheckAsync(DbConnection connection, string schema, string table, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(connection);
        await using var command = connection.CreateCommand();
        command.CommandText = $"ALTER TABLE {Quoted(schema)}.{Quoted(table)} WITH CHECK CHECK CONSTRAINT ALL;";
        command.CommandTimeout = 600;
        await command.ExecuteNonQueryAsync(cancellationToken);
    }

    /// <summary>A statistics object named <paramref name="name"/> on one column of <paramref name="schema"/>.<paramref name="table"/>, as an administrator adds one by hand.</summary>
    public static async Task CreateStatisticsAsync(DbConnection connection, string schema, string table, string column, string name, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(connection);
        await using var command = connection.CreateCommand();
        command.CommandText = $"CREATE STATISTICS {Quoted(name)} ON {Quoted(schema)}.{Quoted(table)} ({Quoted(column)});";
        await command.ExecuteNonQueryAsync(cancellationToken);
    }

    private static void AddText(DbCommand command, string name, string value)
    {
        var parameter = command.CreateParameter();
        parameter.ParameterName = name;
        parameter.Value = value;
        command.Parameters.Add(parameter);
    }

    private static string Quoted(string name) => "[" + name.Replace("]", "]]", StringComparison.Ordinal) + "]";
}
