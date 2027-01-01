// UndoJournalMigrations.cs
// The migrations that empty the journal of the undo, by their name: what the start says before it applies one of them.

namespace Topogenia.Persistence.Schema;

/// <summary>
/// A migration that empties the journal of the undo (`operation_log`) is named here, by the name that follows the date
/// in its identifier, the same under the two engines. The host reads it before a migration to tell the person, only then,
/// that the undo history will be emptied. A test reads the operations of every migration of each engine and refuses a
/// list that does not match them: a migration that empties the journal without being named here, or the reverse.
/// </summary>
public static class UndoJournalMigrations
{
    /// <summary>The names of the migrations that empty the journal of the undo.</summary>
    public static IReadOnlyList<string> Names { get; } = ["CoreReopening"];

    /// <summary>Whether one of these migrations, given by their identifiers (`&lt;date&gt;_&lt;name&gt;`), empties the journal of the undo.</summary>
    public static bool Empties(IEnumerable<string> migrationIds)
    {
        ArgumentNullException.ThrowIfNull(migrationIds);
        return migrationIds.Any(id => Names.Contains(NameOf(id), StringComparer.Ordinal));
    }

    /// <summary>
    /// The name of a migration: all that follows the first underscore of its identifier, which ends its date. Compared
    /// whole: a migration whose name only ends as one of <see cref="Names"/> is another migration. An identifier without
    /// a date names nothing.
    /// </summary>
    private static string? NameOf(string id)
    {
        var date = id.IndexOf('_', StringComparison.Ordinal);
        return date < 0 ? null : id[(date + 1)..];
    }
}
