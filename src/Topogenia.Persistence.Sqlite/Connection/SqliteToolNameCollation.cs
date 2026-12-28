// SqliteToolNameCollation.cs
// The collation that compares two names of tools as the application does (3.6, lot 13, independent review of the data, E-DD-3).

using Microsoft.Data.Sqlite;
using Topogenia.Domain.Sheets;

namespace Topogenia.Persistence.Sqlite.Connection;

/// <summary>
/// SQLite compares the letters of ASCII only whatever their case (`NOCASE`, `lower`): two writings of a name that differ by
/// the case of a letter with an accent, of a Greek or of a Cyrillic letter are two names for it, and one for the
/// application (<see cref="ProjectTools.Comparer"/>). The migration of the 3.6 that gives a project the names of tools its
/// sheets cite compares them with this collation, registered on each opening (<see cref="SqliteConnectionSettings"/>). No
/// index nor column uses it: the file stays readable by any other tool.
/// </summary>
internal static class SqliteToolNameCollation
{
    /// <summary>The name the migration writes after `COLLATE`.</summary>
    public const string Name = "TOOL_NAME_INVARIANT";

    public static void Register(SqliteConnection connection) => connection.CreateCollation(Name, ProjectTools.Comparer.Compare);
}
