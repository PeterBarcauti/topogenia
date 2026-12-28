// TestLocalData.cs
// The folder of local data of the whole run of these tests: a fictitious one under the temporary folder, given to the host before the first test, so that no path of the code resolves the folder where a person keeps real data.

using System.Runtime.CompilerServices;
using Topogenia.Host.Desktop;
using Topogenia.Persistence.Sqlite.Files;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Infrastructure;

/// <summary>
/// The belt of the tests of the host. The default folder of the product is taken from the local data of the account, and
/// a host started without a folder of its own would open, and migrate, the data of the person who runs the tests. Before
/// any code of this assembly runs, the folder of local data of the process is set to <see cref="Folder"/>
/// (<see cref="TrialDoor.UseForProcess"/>): a test that forgets its folder, a thread that lost what a test gave,
/// a callback of the framework, all resolve under the temporary folder. `DesktopTrialBeltTests` holds it.
/// </summary>
internal static class TestLocalData
{
    /// <summary>The fictitious folder of local data of this process; it is not made: nothing has to be there.</summary>
    public static string Folder { get; } =
        Path.Combine(Path.GetFullPath(Path.GetTempPath()), $"{TestDatabase.FolderPrefix}{Environment.ProcessId}-local", "Comptes", "compte", "AppData", "Local");

    [ModuleInitializer]
    internal static void Give() =>
        TrialDoor.UseForProcess(TrialEnvironment.Of(false, AppContext.BaseDirectory, Folder, null, new DataFileEnvironment([], _ => false)));
}
