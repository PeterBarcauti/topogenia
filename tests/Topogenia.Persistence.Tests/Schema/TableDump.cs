// TableDump.cs
// Every row of every table of a database read by the engine itself, each value as a text, to compare a database before and after a migration (3.6, lot 13, task 13.19).

using System.Data.Common;
using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Topogenia.Persistence.Model;
using Topogenia.Persistence.SqlServer;
using Topogenia.Persistence.Sqlite;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Persistence.Tests.Schema;

/// <summary>
/// The tables of the product, but the histories and the lock of the migrations, read through the probes of the providers
/// (no SQL text outside them, spec 3.2): each row as the text of its values in the order of the columns, the rows in the
/// order of their texts. A table read before a migration and again after it, restricted to the columns it had before,
/// must give the same rows when the migration keeps every value.
/// </summary>
internal static class TableDump
{
    /// <summary>The tables that describe the migrations themselves, not the data.</summary>
    public static IReadOnlyList<string> Technical { get; } = [TableNames.SchemaHistory, TableNames.MigrationsHistory, TableNames.MigrationsLock];

    /// <summary>Every table of <paramref name="database"/>.</summary>
    public static async Task<Dictionary<string, TableRows>> ReadAsync(TestDatabase database, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(database);
        await using var context = database.Context();
        await context.Database.OpenConnectionAsync(cancellationToken);
        return await ReadAsync(context.Database.GetDbConnection(), database.Kind, cancellationToken);
    }

    /// <summary>Every table of the database of <paramref name="connection"/>, which is open.</summary>
    public static async Task<Dictionary<string, TableRows>> ReadAsync(DbConnection connection, EngineKind kind, CancellationToken cancellationToken)
    {
        var tables = kind == EngineKind.Sqlite
            ? await SqliteStoredValueProbe.TablesAsync(connection, cancellationToken)
            : await SqlServerStoredValueProbe.TablesAsync(connection, SqlServerEngine.Schema, cancellationToken);
        var dump = new Dictionary<string, TableRows>(StringComparer.Ordinal);
        foreach (var table in tables.Where(table => !Technical.Contains(table, StringComparer.Ordinal)))
        {
            var (columns, rows) = kind == EngineKind.Sqlite
                ? await SqliteStoredValueProbe.RowsAsync(connection, table, cancellationToken)
                : await SqlServerStoredValueProbe.RowsAsync(connection, SqlServerEngine.Schema, table, cancellationToken);
            dump[table] = new TableRows(columns, [.. rows.Select(row => row.Select(Text).ToArray())]);
        }
        return dump;
    }

    /// <summary>A value as a text that does not depend on the culture: an instant in the round-trip form, bytes in hexadecimal.</summary>
    public static string Text(object value) => value switch
    {
        DBNull => "<null>",
        byte[] bytes => Convert.ToHexString(bytes),
        DateTime time => time.ToString("O", CultureInfo.InvariantCulture),
        IFormattable formattable => formattable.ToString(null, CultureInfo.InvariantCulture),
        _ => value.ToString() ?? string.Empty,
    };

    /// <summary>The rows of a table, each as the text of its values joined, in order; restricted to some columns to compare a table before and after.</summary>
    internal sealed record TableRows(IReadOnlyList<string> Columns, IReadOnlyList<string[]> Values)
    {
        public IReadOnlyList<string> Rows { get; } = [.. Values.Select(row => string.Join('\u001f', row)).Order(StringComparer.Ordinal)];

        public TableRows Restricted(IReadOnlyList<string> columns)
        {
            var positions = columns.Select(column => Columns.ToList().IndexOf(column)).ToList();
            Assert.DoesNotContain(-1, positions);
            return new TableRows(columns, [.. Values.Select(row => positions.Select(position => row[position]).ToArray())]);
        }
    }
}
