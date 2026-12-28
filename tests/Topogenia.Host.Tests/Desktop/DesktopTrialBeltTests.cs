// DesktopTrialBeltTests.cs
// The belt of the tests: whatever a test gives or forgets, and on whatever thread, the default folder of the product is resolved under the fictitious local data of the run, never under those of the machine; and what cannot be read counts against the start.

using Topogenia.Application;
using Topogenia.Host.Composition;
using Topogenia.Host.Desktop;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Sqlite.Files;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Desktop;

/// <summary>
/// The only tests that read where the local data of the machine are, to compare a text with it: nothing is resolved,
/// opened nor made there. They fail as soon as <see cref="DesktopPaths.Of"/> gives, in the process of the tests, a folder
/// of the product under the real local data.
/// </summary>
public sealed class DesktopTrialBeltTests
{
    /// <summary>The folder where a person keeps real data, as a text to compare with: never given to the host.</summary>
    private static string RealProductFolder() =>
        Path.GetFullPath(DesktopPackage.DefaultFolderOf(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), null));

    private static void AssertFictitious(string folder)
    {
        var real = RealProductFolder();
        Assert.Equal(Path.Combine(TestLocalData.Folder, ProductIdentity.Name), folder);
        Assert.NotEqual(real, Path.GetFullPath(folder), StringComparer.OrdinalIgnoreCase);
        Assert.DoesNotContain(real + Path.DirectorySeparatorChar, Path.GetFullPath(folder), StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void The_process_of_the_tests_has_fictitious_local_data_from_its_first_instruction()
    {
        Assert.Equal(TestLocalData.Folder, DesktopTrialGuard.GivenEnvironment?.LocalApplicationData);
        Assert.NotEqual(Path.GetFullPath(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData)), Path.GetFullPath(TestLocalData.Folder),
            StringComparer.OrdinalIgnoreCase);
    }

    /// <summary>A test that gives nothing and names no folder: the sentinel of every start that would forget its folder.</summary>
    [Fact]
    public void Without_anything_given_by_a_test_the_default_folder_is_under_the_fictitious_local_data()
    {
        var paths = DesktopPaths.Of(new DesktopOptions());

        AssertFictitious(paths.Folder);
        Assert.Equal(DesktopDataFile.DefaultPathIn(paths.Folder), paths.DataFile);
    }

    /// <summary>
    /// What a test gives follows its calls; a thread started without them (a timer, a callback that does not carry the
    /// context) loses it. It then finds the local data of the process, fictitious too, never those of the machine.
    /// </summary>
    [Fact]
    public void A_thread_that_lost_what_a_test_gave_still_resolves_under_the_fictitious_local_data()
    {
        var other = Path.Combine(TestLocalData.Folder, "autre", "Local");
        using var given = TrialDoor.Use(TrialEnvironment.Of(false, AppContext.BaseDirectory, other, null, new DataFileEnvironment([], _ => false)));
        string? lost = null;
        var thread = new Thread(() => lost = DesktopPaths.Of(new DesktopOptions()).Folder);
        using (ExecutionContext.SuppressFlow())
            thread.Start();
        thread.Join();

        Assert.Equal(Path.Combine(other, ProductIdentity.Name), DesktopPaths.Of(new DesktopOptions()).Folder);
        Assert.NotNull(lost);
        AssertFictitious(lost);
    }

    /// <summary>
    /// What a test gives never turns the guard off: the mark and the marker file are read on the process itself. Here the
    /// process described has its marker file beside its executable, and the environment given has neither mark nor marker.
    /// </summary>
    [Fact]
    public void An_environment_given_without_a_marker_never_turns_off_the_guard_of_a_process_that_has_one()
    {
        var folder = Directory.CreateTempSubdirectory($"{TestDatabase.FolderPrefix}{Environment.ProcessId}-porte-");
        try
        {
            var bare = Directory.CreateDirectory(Path.Combine(folder.FullName, "nu")).FullName;
            var marked = Directory.CreateDirectory(Path.Combine(folder.FullName, "marque")).FullName;
            File.WriteAllText(Path.Combine(marked, DesktopTrialGuard.MarkerFileName), "essai");
            var given = TrialEnvironment.Of(false, bare, Path.Combine(folder.FullName, "Local"), null, new DataFileEnvironment([], _ => false));

            Assert.False(given.IsActive);
            Assert.True(TrialDoor.IsOnFor(false, marked, given));
            Assert.True(TrialDoor.IsOnFor(true, bare, given));
            Assert.False(TrialDoor.IsOnFor(false, bare, given));
            Assert.False(TrialDoor.IsOnFor(false, bare, null));
        }
        finally
        {
            folder.Delete(recursive: true);
        }
    }

    /// <summary>
    /// The marker file: absent only when Windows says that it is not there. A marker that cannot be looked for (here a
    /// folder whose name no path may hold) counts as present, so that the guard is on rather than off.
    /// </summary>
    [Fact]
    public void A_marker_file_that_cannot_be_looked_for_counts_as_present()
    {
        var folder = Directory.CreateTempSubdirectory($"{TestDatabase.FolderPrefix}{Environment.ProcessId}-temoin-");
        try
        {
            Assert.False(DesktopTrialGuard.HasMarkerFile(folder.FullName));
            Assert.False(DesktopTrialGuard.HasMarkerFile(Path.Combine(folder.FullName, "absent")));
            Assert.True(DesktopTrialGuard.HasMarkerFile(folder.FullName + char.MinValue + "illisible"));
            File.WriteAllText(Path.Combine(folder.FullName, DesktopTrialGuard.MarkerFileName), "essai");
            Assert.True(DesktopTrialGuard.HasMarkerFile(folder.FullName));
        }
        finally
        {
            folder.Delete(recursive: true);
        }
    }
}
