// AwaitingTheMigration.cs
// The records and the columns of the domain that the database does not hold yet: none since the single migration of the reopening of the core (task 13.19).

namespace Topogenia.Persistence.Tests.Infrastructure;

/// <summary>
/// The records of the domain whose tables no migration adds yet, and the columns of a closed list too narrow for it: the
/// single migration of lot 13 (cadrage 4.1) emptied both lists, each record of the socle having its table, its reader and
/// its instance of the project graph. A record added to the domain before the migration that holds it goes here, which
/// the tests that read every record of the domain and every column check.
/// </summary>
public static class AwaitingTheMigration
{
    public static IReadOnlyList<Type> Records { get; } = [];

    /// <summary>The columns of a closed list that the list outgrows until a migration widens them, which the test of the columns checks.</summary>
    public static IReadOnlyList<string> NarrowColumns { get; } = [];
}
