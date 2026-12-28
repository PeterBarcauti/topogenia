// DesktopTrialGuard.cs
// The guard of a trial build: marked when it was compiled, or by a file beside the executable, it refuses to start on the folder where the person keeps the data of the published version, whatever the source of the settings.

using System.Reflection;
using Topogenia.Host.Startup;
using Topogenia.Persistence.Sqlite.Files;
using Topogenia.Persistence.SqlServer;

namespace Topogenia.Host.Desktop;

/// <summary>
/// What the guard reads of the machine: whether the build is a trial, the folder of the executable (where the marker file
/// is looked for), the folder of the local data of the account with the package of the process, and the places that a
/// trial never opens. The host reads the machine (<see cref="OfMachine"/>); a test gives its own, so that no test ever
/// resolves, opens nor creates the folder where a person keeps real data.
/// </summary>
public sealed record TrialEnvironment(bool CompiledTrial, string BaseDirectory, string? PackageFamily, ProtectedPlaces Places)
{
    /// <summary>The folder of the local data of the account, under which the folder of the product is by default.</summary>
    public string LocalApplicationData => Places.LocalApplicationData;

    /// <summary>
    /// True for a trial: the mark compiled in the assembly of the host, which nothing given here takes away, or the mark
    /// given (a test), or the marker file beside the executable.
    /// </summary>
    public bool IsActive => DesktopTrialGuard.IsCompiledTrialBuild || CompiledTrial || HasMarker;

    /// <summary>Whether the marker file is in <see cref="BaseDirectory"/>.</summary>
    public bool HasMarker => DesktopTrialGuard.HasMarkerFile(BaseDirectory);

    /// <summary>
    /// The environment of given folders: the protected places are the folder of the product under the local data, and the
    /// one of the package if any (ADR 088); none when the account has no folder of local data, and every path is then refused.
    /// </summary>
    public static TrialEnvironment Of(bool compiledTrial, string baseDirectory, string localApplicationData, string? packageFamily, DataFileEnvironment files)
    {
        ArgumentNullException.ThrowIfNull(baseDirectory);
        ArgumentNullException.ThrowIfNull(localApplicationData);
        ArgumentNullException.ThrowIfNull(files);
        var name = Application.ProductIdentity.Name;
        List<string> roots = [];
        if (!string.IsNullOrWhiteSpace(localApplicationData))
        {
            roots.Add(DesktopPackage.DefaultFolderOf(localApplicationData, null));
            if (packageFamily is not null)
                roots.Add(DesktopPackage.DefaultFolderOf(localApplicationData, packageFamily));
        }
        return new TrialEnvironment(compiledTrial, baseDirectory, packageFamily, new ProtectedPlaces(localApplicationData, name, roots, files));
    }

    /// <summary>The environment of this machine and of this process.</summary>
    public static TrialEnvironment OfMachine() =>
        Of(DesktopTrialGuard.IsCompiledTrialBuild, AppContext.BaseDirectory, Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            DesktopPackage.FamilyName, DataFileEnvironment.Current());
}

/// <summary>
/// A trial build is tried on the workstation where the real data of the person live: opened by it, their data file would
/// be migrated without a way back. So a trial refuses to start as soon as the folder of the product, its data file, the
/// folder of the executable, or in server mode the folders of the logs and of the keys, is that real folder or leads to
/// it (<see cref="ProtectedPlaces"/>), whatever names it: the command line, a variable of the environment, a settings
/// file, or nothing at all (the default folder). The refusal is thrown while the application is built, before the
/// settings file of the user is read and before any log, key, backup or data file is created or opened.
/// <list type="bullet">
/// <item>The guard is on when the assembly was compiled as a trial (<see cref="IsCompiledTrialBuild"/>: a mark that the
/// build of the published version never sets, and that removing a file does not take away), or when the file
/// <see cref="MarkerFileName"/> is beside the executable.</item>
/// <item>Off, it does nothing: the published version resolves its folders as it always did.</item>
/// </list>
/// </summary>
public static class DesktopTrialGuard
{
    /// <summary>The file beside the executable that turns the guard on, and tells a person that the folder is a trial.</summary>
    public const string MarkerFileName = "essai-isole.txt";

    /// <summary>The key and the value of the metadata of the assembly that mark a trial build (never the name of the product, D13).</summary>
    public const string MetadataKey = "TrialBuild";

    public const string MetadataValue = "1";

    /// <summary>What <c>--trial-status</c> writes first: the assembly carries the mark, or does not.</summary>
    public const string TrialAnswer = "ESSAI";

    public const string PublishedAnswer = "PUBLIE";

    /// <summary>What <c>--trial-status</c> writes next: the marker file is beside the executable, or is not.</summary>
    public const string MarkerPresent = "TEMOIN_PRESENT";

    public const string MarkerAbsent = "TEMOIN_ABSENT";

    /// <summary>The environment that a test gives for the calls it makes, and for what they start.</summary>
    private static readonly AsyncLocal<TrialEnvironment?> Given = new();

    /// <summary>The environment that an assembly of tests gives for its whole process (<see cref="UseForProcess"/>).</summary>
    private static volatile TrialEnvironment? givenForProcess;

    /// <summary>
    /// True when the assembly of the host was compiled as a trial: it carries the metadata <see cref="MetadataKey"/>,
    /// read in this assembly and no other.
    /// </summary>
    public static bool IsCompiledTrialBuild { get; } =
        typeof(DesktopTrialGuard).Assembly.GetCustomAttributes<AssemblyMetadataAttribute>()
            .Any(attribute => attribute.Key == MetadataKey && attribute.Value == MetadataValue);

    /// <summary>
    /// Whether the marker file is in a folder: false only when Windows says that it is not there. A marker that cannot be
    /// looked for (a right refused, a folder that does not answer) counts as present: in doubt, the build is a trial.
    /// </summary>
    public static bool HasMarkerFile(string baseDirectory)
    {
        ArgumentNullException.ThrowIfNull(baseDirectory);
        try
        {
            _ = File.GetAttributes(Path.Combine(baseDirectory, MarkerFileName));
            return true;
        }
        catch (FileNotFoundException)
        {
            return false;
        }
        catch (DirectoryNotFoundException)
        {
            return false;
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException or System.Security.SecurityException)
        {
            return true;
        }
    }

    /// <summary>
    /// The environment that the tests gave: the one of the calls of a test (<see cref="Use"/>), else the one of their
    /// whole process (<see cref="UseForProcess"/>); null in the run of the executable, which reads the machine.
    /// </summary>
    public static TrialEnvironment? GivenEnvironment => Given.Value ?? givenForProcess;

    /// <summary>The environment the guard reads once it is on: the one the tests gave, else the machine.</summary>
    public static TrialEnvironment Current => GivenEnvironment ?? TrialEnvironment.OfMachine();

    /// <summary>
    /// True for a trial: the mark of the assembly, else the marker file beside the executable, both read on the process
    /// itself and never in an environment given; nothing else is looked at in the run of the executable, so that the
    /// published version resolves no folder for the guard. An environment given may turn the guard on, never off.
    /// </summary>
    public static bool IsOn => IsOnFor(IsCompiledTrialBuild, AppContext.BaseDirectory, GivenEnvironment);

    /// <summary>
    /// The rule of <see cref="IsOn"/> on what the process is: its mark, the folder of its executable, and the
    /// environment given, which only adds (the mark or the marker file of a test).
    /// </summary>
    internal static bool IsOnFor(bool compiledMark, string baseDirectory, TrialEnvironment? given) =>
        compiledMark || HasMarkerFile(baseDirectory) || given is { IsActive: true };

    /// <summary>
    /// Gives the environment of the whole process, for an assembly of tests alone, before its first test: whatever the
    /// thread and whatever a test forgot to give, the default folder of the product is then taken from the folder of
    /// local data given here, never from the one of the machine. The shipped code never calls it, and it is no part of
    /// what the assembly shows: code loaded beside the host cannot name it to move the protected places elsewhere.
    /// </summary>
    internal static void UseForProcess(TrialEnvironment environment)
    {
        ArgumentNullException.ThrowIfNull(environment);
        givenForProcess = environment;
    }

    /// <summary>
    /// Gives the environment of the calls made until the result is disposed, for the tests alone: the shipped code never
    /// calls it, it is no part of what the assembly shows, and what it gives cannot turn the guard off: it replaces
    /// the folders to protect, never the mark of the assembly nor the marker file of the executable.
    /// </summary>
    internal static IDisposable Use(TrialEnvironment environment)
    {
        ArgumentNullException.ThrowIfNull(environment);
        var before = Given.Value;
        Given.Value = environment;
        return new Scope(before);
    }

    /// <summary>
    /// The two lines of <c>--trial-status</c>, read without resolving any folder nor reading any setting: the mark of the
    /// assembly, then the marker file, looked for in the folder of the executable alone.
    /// </summary>
    public static IReadOnlyList<string> Status()
    {
        var given = GivenEnvironment;
        var compiled = IsCompiledTrialBuild || given is { CompiledTrial: true };
        var marker = HasMarkerFile(AppContext.BaseDirectory) || given is { HasMarker: true };
        return [compiled ? TrialAnswer : PublishedAnswer, marker ? MarkerPresent : MarkerAbsent];
    }

    /// <summary>
    /// The folder of the product of the settings, checked before it is resolved: a trial needs one, away from the real
    /// folder, and its executable itself must not stand there. Nothing when the guard is off.
    /// </summary>
    public static void EnsureFolderIsolated(string? folder)
    {
        if (!IsOn)
            return;
        var environment = Current;
        if (Reaches(environment, environment.BaseDirectory, folder: false) || Reaches(environment, folder, folder: true))
            throw Refusal();
    }

    /// <summary>
    /// The data file of the desktop mode, checked once resolved, whatever moved it (the settings of the host, a variable
    /// of the environment, the command line, the settings file of the trial folder): the file, and the folder that holds it, judged as a folder that the application fills.
    /// </summary>
    public static void EnsurePathsIsolated(DesktopPaths paths)
    {
        ArgumentNullException.ThrowIfNull(paths);
        if (!IsOn)
            return;
        var environment = Current;
        if (Reaches(environment, paths.DataFile, folder: false) || Reaches(environment, Path.GetDirectoryName(paths.DataFile), folder: true))
            throw Refusal();
    }

    /// <summary>
    /// The server mode, checked before its log and its keys get a folder: the folder of the application, the folders of
    /// the logs and of the keys, and the file that the connection string would ask the server to attach, if any.
    /// </summary>
    public static void EnsureServerIsolated(string contentRoot, string logsFolder, string keysFolder, string? connectionString)
    {
        if (!IsOn)
            return;
        var environment = Current;
        // A connection string that cannot be read may attach a file that cannot be checked: refused.
        if (!SqlServerEngine.TryReadAttachedFile(connectionString, out var attached)
            || Reaches(environment, environment.BaseDirectory, folder: false) || Reaches(environment, contentRoot, folder: false)
            || Reaches(environment, logsFolder, folder: true) || Reaches(environment, keysFolder, folder: true)
            || (attached is not null && (!Path.IsPathFullyQualified(attached) || Reaches(environment, attached, folder: false))))
            throw Refusal();
    }

    /// <summary>A path of the settings as the host will open it; one that is missing, or that cannot be made a full path, is refused.</summary>
    private static bool Reaches(TrialEnvironment environment, string? path, bool folder)
    {
        if (string.IsNullOrWhiteSpace(path))
            return true;
        try
        {
            return environment.Places.Reaches(Path.GetFullPath(path), folder);
        }
        catch (Exception error) when (error is ArgumentException or NotSupportedException or IOException or UnauthorizedAccessException or System.Security.SecurityException)
        {
            return true;
        }
    }

    private static StartupRefusedException Refusal() => new(StartupCodes.TrialDefaultFolderRefused);

    /// <summary>Gives back the environment that was there before <see cref="Use"/>.</summary>
    private sealed class Scope(TrialEnvironment? before) : IDisposable
    {
        public void Dispose() => Given.Value = before;
    }
}
