// SqlServerOnlyHostGuardTests.cs
// The guard of the trait of the classes of SQL Server alone among the tests of the host: every class of the server mode without a test on both engines bears the trait, and no other class does.

using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Infrastructure;

/// <summary>
/// The run on the instance that closes a change of the chain of the migrations or of the start of the server mode takes
/// the classes by their trait, in this assembly as in the one of the persistence: the trait is read here on the assembly
/// itself, so that the next class of the server mode is not left out. The rule is the one of the folder `Server`: a class
/// there has a test given both engines, or bears the trait. A class of SQL Server alone written elsewhere is not seen by
/// this guard: it belongs in that folder.
/// </summary>
public sealed class SqlServerOnlyHostGuardTests
{
    private const string ServerMode = "Topogenia.Host.Tests.Server";

    private static IReadOnlyList<Type> Classes => SqlServerOnly.TestClassesOf(typeof(SqlServerOnlyHostGuardTests).Assembly);

    [Fact]
    public void A_class_of_the_server_mode_without_a_test_on_both_engines_bears_the_trait()
    {
        var ofTheServerMode = Classes.Where(type => type.Namespace == ServerMode).ToList();
        var unsaid = ofTheServerMode
            .Where(type => !SqlServerOnly.RunsOnBothEngines(type) && !SqlServerOnly.Marks(type))
            .Select(type => type.Name)
            .ToList();

        Assert.NotEmpty(ofTheServerMode);
        Assert.True(unsaid.Count == 0,
            $"No test on both engines and no trait {SqlServerOnly.Trait}={SqlServerOnly.MigrationChain} in the folder of the server mode: {string.Join(", ", unsaid)}");
    }

    /// <summary>
    /// The closed list of the files that ask for the instance by its name outside the classes that bear the trait, with
    /// the number of their lines that do (review of the tests of the 3.7, M4): tests of SQL Server alone in a class that
    /// runs on SQLite too, and the tools of the tests. None of them is taken by the run by the trait, and SQLite alone
    /// skips them: a new one is said here, or goes to a class of the folder of the server mode.
    /// </summary>
    private static readonly Dictionary<string, int> NamedOutsideTheTrait = new(StringComparer.Ordinal)
    {
        ["Desktop/DesktopWritesRoutesTests.cs"] = 1,
        ["Desktop/SampleProjectRoutesTests.cs"] = 1,
        ["Documents/DocumentFolderRoutesTests.cs"] = 1,
        ["Exchange/RoundTripTests.cs"] = 1,
        ["Infrastructure/ApiHost.cs"] = 1,
        ["Server/ServerRun.cs"] = 1,
        ["Speech/LocalSpeechRoutesTests.cs"] = 1,
        ["Speech/SpeechRoutesTests.cs"] = 1,
        ["Speech/VideoSpeechRoutesTests.cs"] = 1,
        ["Startup/ExchangeCommandsTests.cs"] = 1,
        ["Startup/HostCommandsTests.cs"] = 3,
    };

    [Fact]
    public void A_test_that_names_the_instance_alone_is_in_a_class_that_bears_the_trait_or_in_the_closed_list()
    {
        var marked = Classes.Where(SqlServerOnly.Marks).Select(type => type.Name).ToHashSet(StringComparer.Ordinal);
        var found = SqlServerOnly.NamesTheInstanceAlone(SqlServerOnly.FolderOf("Topogenia.Host.Tests"))
            .Where(file => !marked.Contains(Path.GetFileName(file.Key).Split('.')[0]))
            .OrderBy(file => file.Key, StringComparer.Ordinal)
            .Select(file => $"[\"{file.Key}\"] = {file.Value},");

        Assert.Equal(NamedOutsideTheTrait.OrderBy(file => file.Key, StringComparer.Ordinal).Select(file => $"[\"{file.Key}\"] = {file.Value},"), found);
    }

    [Fact]
    public void A_class_that_bears_the_trait_is_of_the_server_mode_and_has_no_test_on_both_engines()
    {
        var marked = Classes.Where(SqlServerOnly.Marks).ToList();
        var misplaced = marked
            .Where(type => type.Namespace != ServerMode || SqlServerOnly.RunsOnBothEngines(type))
            .Select(type => type.FullName)
            .ToList();

        Assert.NotEmpty(marked);
        Assert.Empty(misplaced);
    }
}
