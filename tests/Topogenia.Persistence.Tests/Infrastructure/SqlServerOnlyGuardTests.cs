// SqlServerOnlyGuardTests.cs
// The guard of the trait of the classes that run on SQL Server alone: every class without a test on both engines bears the trait or is named in the closed list of the classes that never ask for the instance; every file that names the instance alone outside these classes is counted in a closed list.

namespace Topogenia.Persistence.Tests.Infrastructure;

/// <summary>
/// A list kept by hand loses the next class: the day a class of the chain of the migrations was left out of the run on
/// the instance, a broken test stayed unseen for four days. The trait is therefore read on the assembly itself. A new
/// class that has no test on both engines makes this guard fail until its author says which it is: a class of SQL
/// Server alone (the trait), or a class that never asks for the instance (one line in <see cref="NeverOnTheInstance"/>).
/// </summary>
public sealed class SqlServerOnlyGuardTests
{
    /// <summary>
    /// The closed list, in the order of the names: the classes without a test given both engines that run without the
    /// instance (the files of the desktop, SQLite alone, the switch of the engines and this guard, which read no base).
    /// </summary>
    private static readonly string[] NeverOnTheInstance =
    [
        "Files.DataFileResolutionTests",
        "Files.DesktopDataFileTests",
        "Files.FolderExposureTests",
        "Files.ProtectedPlacesTests",
        "Infrastructure.EnginesSwitchTests",
        "Infrastructure.SqlServerOnlyGuardTests",
        "Purge.PurgedTraceTests",
        "Schema.CheckLockTests",
        "Schema.ReleasedExecutableRefusalTests",
        "Schema.SqliteCatalogChangeTests",
        "Sqlite.AtomicMigrationTests",
        "Sqlite.BackupRetentionTests",
        "Sqlite.BackupServiceTests",
        "Sqlite.BusyWriteBackTests",
        "Sqlite.ConnectionSettingsTests",
        "Sqlite.DecimalCultureTests",
        "Sqlite.DesktopDatabaseStartupTests",
        "Sqlite.HandCopyTests",
        "Sqlite.RealBusyTests",
        "Sqlite.RestoreSourceTests",
        "Sqlite.RestoreTests",
        "Startup.SqliteRebuildTests",
        "Startup.SqliteStartupErrorTests",
    ];

    private static IReadOnlyList<Type> Classes => SqlServerOnly.TestClassesOf(typeof(SqlServerOnlyGuardTests).Assembly);

    private static string Name(Type type) => type.FullName!["Topogenia.Persistence.Tests.".Length..];

    [Fact]
    public void A_class_without_a_test_on_both_engines_bears_the_trait_or_is_in_the_closed_list()
    {
        var unsaid = Classes
            .Where(type => !SqlServerOnly.RunsOnBothEngines(type) && !SqlServerOnly.Marks(type))
            .Select(Name)
            .Except(NeverOnTheInstance, StringComparer.Ordinal)
            .ToList();

        Assert.True(unsaid.Count == 0,
            $"No test on both engines, no trait {SqlServerOnly.Trait}={SqlServerOnly.MigrationChain}, absent from the closed list: {string.Join(", ", unsaid)}");
    }

    [Fact]
    public void The_closed_list_names_only_classes_of_tests_that_bear_no_trait_and_have_no_test_on_both_engines()
    {
        var known = Classes.ToDictionary(Name, StringComparer.Ordinal);

        Assert.Equal(NeverOnTheInstance.Order(StringComparer.Ordinal), NeverOnTheInstance);
        var gone = NeverOnTheInstance.Except(known.Keys, StringComparer.Ordinal).ToList();
        Assert.Empty(gone);
        var misplaced = NeverOnTheInstance.Select(name => known[name]).Where(type => SqlServerOnly.Marks(type) || SqlServerOnly.RunsOnBothEngines(type)).Select(Name).ToList();
        Assert.Empty(misplaced);
    }

    /// <summary>
    /// The closed list of the files that ask for the instance by its name outside the classes that bear the trait, with
    /// the number of their lines that do: tests of SQL Server alone in a class that runs on SQLite too, and the tools of
    /// the tests. None of them is taken by the run by the trait, and SQLite alone skips them: a new one is said here, or
    /// goes to a class that bears the trait.
    /// </summary>
    private static readonly Dictionary<string, int> NamedOutsideTheTrait = new(StringComparer.Ordinal)
    {
        ["Guards/DatabaseShapeTests.cs"] = 1,
        ["Infrastructure/EnginesSwitchTests.cs"] = 1,
        ["Infrastructure/TestInfrastructureTests.cs"] = 8,
        ["Loading/ConsistentReadTests.cs"] = 1,
        ["Schema/ReleasedDatabaseUpgradeTests.cs"] = 1,
        ["Schema/SchemaMigrationTests.cs"] = 1,
        ["Schema/SnapshotIsolationTests.cs"] = 4,
        ["Writing/RetryTests.cs"] = 1,
    };

    [Fact]
    public void A_test_that_names_the_instance_alone_is_in_a_class_that_bears_the_trait_or_in_the_closed_list()
    {
        var marked = Classes.Where(SqlServerOnly.Marks).Select(type => type.Name).ToHashSet(StringComparer.Ordinal);
        var found = SqlServerOnly.NamesTheInstanceAlone(SqlServerOnly.FolderOf("Topogenia.Persistence.Tests"))
            .Where(file => !marked.Contains(Path.GetFileName(file.Key).Split('.')[0]))
            .OrderBy(file => file.Key, StringComparer.Ordinal)
            .Select(file => $"[\"{file.Key}\"] = {file.Value},");

        Assert.Equal(NamedOutsideTheTrait.OrderBy(file => file.Key, StringComparer.Ordinal).Select(file => $"[\"{file.Key}\"] = {file.Value},"), found);
    }

    [Fact]
    public void A_class_that_bears_the_trait_has_no_test_on_both_engines()
    {
        var marked = Classes.Where(SqlServerOnly.Marks).ToList();

        Assert.NotEmpty(marked);
        Assert.Empty(marked.Where(SqlServerOnly.RunsOnBothEngines).Select(Name));
    }
}
