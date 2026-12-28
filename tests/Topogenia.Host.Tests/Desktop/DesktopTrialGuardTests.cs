// DesktopTrialGuardTests.cs
// The guard of a trial build: marked when compiled or by a file beside the executable, the host refuses with its own exit code the folder of the real data, whatever names it, and starts on a separate folder; the published version is unchanged.

using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Topogenia.Application;
using Topogenia.Host.Composition;
using Topogenia.Host.Desktop;
using Topogenia.Host.Speech;
using Topogenia.Host.Startup;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Sqlite.Files;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Desktop;

/// <summary>
/// No test here names, resolves, opens nor creates the folder where a person keeps real data: each one gives the guard a
/// fictitious folder of local data, made under the temporary folder and deleted at the end
/// (<see cref="TrialDoor.Use"/>), which the default folder of the product is then taken from. A guard that
/// failed to refuse would start on that fictitious folder; the run is bounded, and each refusal checks that nothing was
/// made there.
/// </summary>
public sealed class DesktopTrialGuardTests
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static readonly string Section = ProductOptions.Section;

    private const string Code = StartupCodes.TrialDefaultFolderRefused;

    private static readonly int[] OtherExitCodes = [HostCommands.Success, HostCommands.Problem, HostCommands.Usage];

    /// <summary>The settings of a desktop mode that names no folder: the bare settings of the archive, a free port, no browser.</summary>
    private static Dictionary<string, string?> Bare() => new()
    {
        [$"{Section}:Mode"] = nameof(HostMode.Desktop),
        [$"{Section}:Desktop:Port"] = "0",
        [$"{Section}:Desktop:OpenBrowser"] = "false",
    };

    private static Dictionary<string, string?> Desktop(string folder) => new(Bare()) { [$"{Section}:Desktop:Folder"] = folder };

    private static Dictionary<string, string?> Server(string logsFolder, string keysFolder) => new()
    {
        [$"{Section}:Mode"] = nameof(HostMode.Server),
        [$"{Section}:Database:Provider"] = nameof(DatabaseKind.SqlServer),
        [$"{Section}:Database:ConnectionString"] = ServerBase,
        [$"{Section}:Server:AllowedHosts:0"] = "essai.test",
        [$"{Section}:Server:LogsFolder"] = logsFolder,
        [$"{Section}:Server:KeysFolder"] = keysFolder,
    };

    /// <summary>A base of a server that no test reaches: the guard refuses before any connection, or is called alone.</summary>
    private const string ServerBase = "Server=(local);Database=essai-garde;Integrated Security=true;Encrypt=false";

    /// <summary>
    /// The settings of a host of these tests and, in the place of the shell of Windows, a recorder (ADR 104); the list
    /// tells whether the host was built at all.
    /// </summary>
    private static Action<WebApplicationBuilder> Configured(IReadOnlyDictionary<string, string?> configuration, List<string>? built = null) => builder =>
    {
        built?.Add("built");
        builder.Configuration.AddInMemoryCollection(configuration);
        builder.Services.AddSingleton<IFolderShell>(new FolderRecorder());
    };

    /// <summary>The sentence of the refusal in the language of the system, as the host says it before any setting of language is read.</summary>
    private static string Sentence()
    {
        var console = new StartupConsole(new LanguageOptions().ToSettings(), TextWriter.Null, TextReader.Null, interactive: false);
        return console.Messages.Format(Code, console.Language, null);
    }

    private static IReadOnlyList<string> Lines(string output) => output.Split(Environment.NewLine, StringSplitOptions.RemoveEmptyEntries);

    /// <summary>The executable run as a person runs it, bounded: a guard that let the start through would listen until the bound.</summary>
    private static async Task<(int Code, string Output)> StartAsync(IReadOnlyDictionary<string, string?> configuration, IStartupWindow? window = null, params string[] args)
    {
        using var bound = CancellationTokenSource.CreateLinkedTokenSource(Token);
        bound.CancelAfter(TimeSpan.FromSeconds(60));
        var output = new StringWriter();
        var code = await Program.RunAsync(args, output, Configured(configuration), bound.Token, window);
        return (code, output.ToString());
    }

    /// <summary>`--check`, which never listens, with the other arguments given.</summary>
    private static async Task<(int Code, string Output)> CheckAsync(IReadOnlyDictionary<string, string?> configuration, params string[] args)
    {
        var output = new StringWriter();
        var code = await HostCommands.RunAsync([HostCommands.Check, .. args], output, Configured(configuration), Token);
        return (code, output.ToString());
    }

    private static void AssertRefused((int Code, string Output) run, Machine machine)
    {
        Assert.Equal(HostCommands.TrialRefused, run.Code);
        Assert.Equal([Sentence(), Code], Lines(run.Output));
        Assert.False(Directory.Exists(machine.Product), "The folder of the product was made under the fictitious local data.");
    }

    [Fact]
    public void The_exit_code_of_the_refusal_is_78_and_no_other_code_of_the_host()
    {
        Assert.Equal(78, Program.TrialRefused);
        Assert.Equal(Program.TrialRefused, HostCommands.TrialRefused);
        Assert.DoesNotContain(HostCommands.TrialRefused, OtherExitCodes);
    }

    /// <summary>The published version: neither mark nor marker file, the default folder is resolved as before and nothing is refused.</summary>
    [Fact]
    public void Without_a_mark_nor_a_marker_file_the_default_folder_is_resolved_and_nothing_is_refused()
    {
        using var machine = new Machine();
        using var given = TrialDoor.Use(machine.Environment(compiled: false));

        var paths = DesktopPaths.Of(new DesktopOptions());

        Assert.False(DesktopTrialGuard.IsOn);
        Assert.Equal(machine.Product, paths.Folder);
        Assert.Equal(DesktopDataFile.DefaultPathIn(machine.Product), paths.DataFile);
    }

    [Fact]
    public async Task A_compiled_trial_without_its_marker_file_refuses_the_default_folder()
    {
        using var machine = new Machine();
        using var given = TrialDoor.Use(machine.Environment());

        var run = await StartAsync(Bare());

        Assert.False(File.Exists(Path.Combine(machine.Application, DesktopTrialGuard.MarkerFileName)));
        AssertRefused(run, machine);
    }

    [Fact]
    public async Task The_marker_file_alone_refuses_the_default_folder()
    {
        using var machine = new Machine();
        await File.WriteAllTextAsync(Path.Combine(machine.Application, DesktopTrialGuard.MarkerFileName), "essai", Token);
        using var given = TrialDoor.Use(machine.Environment(compiled: false));

        var run = await StartAsync(Bare());

        AssertRefused(run, machine);
    }

    /// <summary>A settings file that is no JSON stops a start that reads it with another code: the refusal comes first, and reads nothing.</summary>
    [Fact]
    public async Task The_refusal_comes_before_the_settings_file_of_the_default_folder_is_read()
    {
        using var machine = new Machine();
        Directory.CreateDirectory(machine.Product);
        await File.WriteAllTextAsync(Path.Combine(machine.Product, "settings.json"), "{ Port: ", Token);
        using var given = TrialDoor.Use(machine.Environment());

        var (code, output) = await StartAsync(Bare());

        Assert.Equal(Program.TrialRefused, code);
        Assert.Equal([Sentence(), Code], Lines(output));
        Assert.Equal(["settings.json"], Directory.EnumerateFileSystemEntries(machine.Product).Select(Path.GetFileName));
    }

    /// <summary>A variable of the environment of the process, set for this test and given back: it names the fictitious folder alone.</summary>
    [Fact]
    public async Task A_variable_of_the_environment_that_names_the_folder_of_the_product_is_refused()
    {
        using var machine = new Machine();
        using var given = TrialDoor.Use(machine.Environment());
        var variable = $"{Section}__Desktop__Folder";
        var before = Environment.GetEnvironmentVariable(variable);
        Environment.SetEnvironmentVariable(variable, machine.Product);
        try
        {
            AssertRefused(await CheckAsync(Bare()), machine);
        }
        finally
        {
            Environment.SetEnvironmentVariable(variable, before);
        }
    }

    [Fact]
    public async Task The_command_line_that_names_the_folder_of_the_product_in_another_case_with_slashes_is_refused()
    {
        using var machine = new Machine();
        using var given = TrialDoor.Use(machine.Environment());
        var written = machine.Product.ToUpperInvariant().Replace('\\', '/') + "/";

        AssertRefused(await CheckAsync(Bare(), $"--{Section}:Desktop:Folder={written}"), machine);
    }

    [Fact]
    public async Task A_folder_that_comes_back_to_the_folder_of_the_product_through_dots_is_refused()
    {
        using var machine = new Machine();
        using var given = TrialDoor.Use(machine.Environment());
        var folder = Path.Combine(machine.Isolated, "..", "..", Path.GetRelativePath(machine.Root, machine.Product));

        AssertRefused(await CheckAsync(Desktop(folder)), machine);
    }

    [Fact]
    public async Task A_folder_under_the_folder_of_the_product_is_refused()
    {
        using var machine = new Machine();
        using var given = TrialDoor.Use(machine.Environment());

        AssertRefused(await CheckAsync(Desktop(Path.Combine(machine.Product, "sous-essai"))), machine);
    }

    [Fact]
    public async Task The_folder_of_the_local_data_itself_is_refused()
    {
        using var machine = new Machine();
        using var given = TrialDoor.Use(machine.Environment());

        AssertRefused(await CheckAsync(Desktop(machine.Local)), machine);
        Assert.Empty(Directory.EnumerateFileSystemEntries(machine.Local));
    }

    [Fact]
    public async Task A_folder_that_holds_the_local_data_is_refused()
    {
        using var machine = new Machine();
        using var given = TrialDoor.Use(machine.Environment());

        AssertRefused(await CheckAsync(Desktop(Path.GetDirectoryName(machine.Local)!)), machine);
    }

    /// <summary>The folder that holds the data file is judged as a folder: the one of the packages, one above the local data.</summary>
    [Theory]
    [InlineData("Packages")]
    [InlineData("..")]
    public async Task A_data_file_whose_folder_holds_a_protected_place_is_refused(string beside)
    {
        using var machine = new Machine();
        using var given = TrialDoor.Use(machine.Environment());

        var run = await CheckAsync(Desktop(machine.Isolated), $"--{Section}:Desktop:DataFile={Path.Combine(machine.Local, beside, "autre.db")}");

        AssertRefused(run, machine);
    }

    [Fact]
    public async Task A_data_file_moved_by_the_command_line_to_the_data_file_of_the_product_is_refused()
    {
        using var machine = new Machine();
        using var given = TrialDoor.Use(machine.Environment());

        var run = await CheckAsync(Desktop(machine.Isolated), $"--{Section}:Desktop:DataFile={DesktopDataFile.DefaultPathIn(machine.Product)}");

        AssertRefused(run, machine);
    }

    [Fact]
    public async Task A_data_file_moved_by_the_settings_file_of_the_trial_folder_to_the_folder_of_the_product_is_refused()
    {
        using var machine = new Machine();
        using var given = TrialDoor.Use(machine.Environment());
        var moved = Path.Combine(machine.Product, "data", "autre.db").Replace(@"\", @"\\", StringComparison.Ordinal);
        await File.WriteAllTextAsync(Path.Combine(machine.Isolated, "settings.json"), $$"""{ "DataFile": "{{moved}}" }""", Token);

        AssertRefused(await CheckAsync(Desktop(machine.Isolated)), machine);
    }

    /// <summary>ADR 088: the folder of a package of the Store, whoever publishes it and before it exists.</summary>
    [Fact]
    public async Task The_folder_of_a_package_of_the_product_is_refused()
    {
        using var machine = new Machine();
        using var given = TrialDoor.Use(machine.Environment());
        var package = Path.Combine(machine.Local, "Packages", $"Editeur.{ProductIdentity.Name}_abcdefgh", "LocalState", ProductIdentity.Name);

        AssertRefused(await CheckAsync(Desktop(package)), machine);
        Assert.False(Directory.Exists(Path.Combine(machine.Local, "Packages")));
    }

    /// <summary>A trial run from a package refuses the folder of that package, whatever its name.</summary>
    [Fact]
    public async Task The_folder_of_the_package_of_the_process_is_refused_whatever_its_name()
    {
        const string family = "Editeur.Application_abcdefgh";
        using var machine = new Machine();
        using var given = TrialDoor.Use(machine.Environment(family: family));

        AssertRefused(await CheckAsync(Desktop(DesktopPackage.DefaultFolderOf(machine.Local, family))), machine);
        Assert.False(Directory.Exists(Path.Combine(machine.Local, "Packages")));
    }

    [Fact]
    public async Task An_executable_that_stands_in_the_folder_of_the_product_is_refused_even_on_a_separate_folder()
    {
        using var machine = new Machine();
        var environment = TrialEnvironment.Of(true, Path.Combine(machine.Product, "application"), machine.Local, null, Machine.Files);
        using var given = TrialDoor.Use(environment);

        AssertRefused(await CheckAsync(Desktop(machine.Isolated)), machine);
    }

    [Fact]
    public async Task Without_a_console_the_refusal_is_one_sentence_in_a_box_and_nothing_on_the_output()
    {
        using var machine = new Machine();
        using var given = TrialDoor.Use(machine.Environment());
        var window = new RecordedWindow();

        var (code, output) = await StartAsync(Bare(), window);

        Assert.Equal(Program.TrialRefused, code);
        Assert.Equal(string.Empty, output);
        var (lines, problem) = Assert.Single(window.Shown);
        Assert.True(problem);
        Assert.Equal([Sentence()], lines);
        Assert.False(Directory.Exists(machine.Product));
        // The refusal is raised while the host is composed: no service of the host is ever made.
        var refused = Assert.Throws<StartupRefusedException>(() => HostApplication.Build([], Configured(Bare())));
        Assert.Equal(Code, refused.Code);
        Assert.False(Directory.Exists(machine.Product));
    }

    [Fact]
    public async Task The_check_refused_by_the_guard_writes_the_sentence_then_the_code_and_exits_with_78()
    {
        using var machine = new Machine();
        using var given = TrialDoor.Use(machine.Environment());

        var run = await CheckAsync(Bare());

        Assert.Equal(78, run.Code);
        AssertRefused(run, machine);
    }

    /// <summary>The proof of a launcher reads 78 and the code: a command that fails for another cause gives neither.</summary>
    [Fact]
    public async Task A_command_that_fails_for_another_cause_gives_neither_78_nor_the_code_of_the_guard()
    {
        using var machine = new Machine();
        using var given = TrialDoor.Use(machine.Environment());

        var (code, output) = await CheckAsync(Desktop(machine.Isolated), HostCommands.Migrate);

        Assert.Equal(HostCommands.Usage, code);
        Assert.DoesNotContain(Code, output, StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_trial_checks_a_separate_folder_without_a_refusal()
    {
        using var machine = new Machine();
        using var given = TrialDoor.Use(machine.Environment());

        var (code, output) = await CheckAsync(Desktop(machine.Isolated));

        Assert.Equal(HostCommands.Success, code);
        Assert.DoesNotContain(Code, output, StringComparison.Ordinal);
        Assert.False(Directory.Exists(machine.Product));
    }

    /// <summary>The whole start of a trial on a separate folder: it listens, and its data file is in that folder.</summary>
    [Fact]
    public async Task A_trial_starts_on_a_separate_folder_and_keeps_its_data_there()
    {
        using var machine = new Machine();
        using var given = TrialDoor.Use(machine.Environment());

        await using var run = await DesktopRun.StartAsync();

        var paths = run.Services.GetRequiredService<DesktopPaths>();
        Assert.True(DesktopTrialGuard.IsOn);
        Assert.Equal(Path.GetFullPath(run.Folder.FullName), paths.Folder);
        Assert.True(File.Exists(paths.DataFile));
        Assert.StartsWith(paths.Folder + Path.DirectorySeparatorChar, paths.DataFile, StringComparison.OrdinalIgnoreCase);
        Assert.False(Directory.Exists(machine.Product));
        // The folders of the voices follow the folder of the trial, and nothing was made under the fictitious local data.
        var voice = VideoSpeechOptions.Of(paths).Locations;
        Assert.Equal(Path.Combine(paths.Folder, "voice-cache"), voice.WorkFolder);
        Assert.Contains(Path.Combine(paths.Folder, "voices"), voice.PackRoots);
        Assert.DoesNotContain(voice.PackRoots, root => root.StartsWith(machine.Local, StringComparison.OrdinalIgnoreCase));
        Assert.Empty(Directory.EnumerateFileSystemEntries(machine.Local));
    }

    [Theory]
    [InlineData("logs", "keys")]
    [InlineData("keys", "logs")]
    public async Task The_server_mode_whose_logs_or_keys_are_in_the_folder_of_the_product_is_refused(string inProduct, string apart)
    {
        using var machine = new Machine();
        using var given = TrialDoor.Use(machine.Environment());
        var (reached, separate) = (Path.Combine(machine.Product, inProduct), Path.Combine(machine.Isolated, apart));

        var run = await CheckAsync(inProduct == "logs" ? Server(reached, separate) : Server(separate, reached));

        AssertRefused(run, machine);
        Assert.Empty(Directory.EnumerateFileSystemEntries(machine.Isolated));
    }

    [Fact]
    public void The_server_mode_whose_folder_of_the_application_is_in_the_folder_of_the_product_is_refused()
    {
        using var machine = new Machine();
        using var given = TrialDoor.Use(machine.Environment());

        var refused = Assert.Throws<StartupRefusedException>(() => DesktopTrialGuard.EnsureServerIsolated(Path.Combine(machine.Product, "application"),
            Path.Combine(machine.Isolated, "logs"), Path.Combine(machine.Isolated, "keys"), ServerBase));

        Assert.Equal(Code, refused.Code);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void The_server_mode_that_attaches_a_file_of_the_folder_of_the_product_or_a_file_without_a_full_path_is_refused(bool fullPath)
    {
        using var machine = new Machine();
        using var given = TrialDoor.Use(machine.Environment());
        var attached = fullPath ? Path.Combine(machine.Product, "data", "base.mdf") : @"|DataDirectory|\base.mdf";

        var refused = Assert.Throws<StartupRefusedException>(() => DesktopTrialGuard.EnsureServerIsolated(machine.Application,
            Path.Combine(machine.Isolated, "logs"), Path.Combine(machine.Isolated, "keys"), $"{ServerBase};AttachDbFilename={attached}"));

        Assert.Equal(Code, refused.Code);
    }

    /// <summary>A connection string that cannot be read may attach a file that cannot be checked: refused, never taken for none.</summary>
    [Fact]
    public void The_server_mode_whose_connection_string_cannot_be_read_is_refused()
    {
        using var machine = new Machine();
        using var given = TrialDoor.Use(machine.Environment());

        var refused = Assert.Throws<StartupRefusedException>(() => DesktopTrialGuard.EnsureServerIsolated(machine.Application,
            Path.Combine(machine.Isolated, "logs"), Path.Combine(machine.Isolated, "keys"), $"{ServerBase};Clef Inconnue=1"));

        Assert.Equal(Code, refused.Code);
    }

    [Fact]
    public void The_server_mode_whose_folders_are_apart_passes_the_guard()
    {
        using var machine = new Machine();
        using var given = TrialDoor.Use(machine.Environment());

        DesktopTrialGuard.EnsureServerIsolated(machine.Application, Path.Combine(machine.Isolated, "logs"), Path.Combine(machine.Isolated, "keys"), ServerBase);

        Assert.True(DesktopTrialGuard.IsOn);
        Assert.Empty(Directory.EnumerateFileSystemEntries(machine.Isolated));
    }

    /// <summary>What a test gives may turn the guard on, never off: the mark of the assembly is read in the assembly.</summary>
    [Fact]
    public void An_environment_given_never_takes_away_the_mark_of_the_assembly()
    {
        using var machine = new Machine();
        var environment = machine.Environment(compiled: false);
        Assert.Equal(DesktopTrialGuard.IsCompiledTrialBuild, environment.IsActive);
        Assert.True(machine.Environment().IsActive);
    }

    /// <summary>The assembly of the tests is built without the mark, as the published version is.</summary>
    [Fact]
    public async Task The_question_of_the_mark_answers_published_for_a_build_without_the_mark_and_builds_nothing()
    {
        List<string> built = [];
        var output = new StringWriter();

        var code = await Program.RunAsync([HostCommands.TrialStatus], output, Configured(Bare(), built), Token);

        Assert.Equal(Program.Success, code);
        Assert.Equal([DesktopTrialGuard.PublishedAnswer, DesktopTrialGuard.MarkerAbsent], Lines(output.ToString()));
        Assert.Empty(built);
    }

    /// <summary>Whatever comes with it, a command and a folder among them, the question is answered alone: nothing is built nor resolved.</summary>
    [Fact]
    public async Task The_question_of_the_mark_answers_trial_for_a_marked_build_before_any_command_and_any_folder()
    {
        using var machine = new Machine();
        using var given = TrialDoor.Use(machine.Environment());
        List<string> built = [];
        var output = new StringWriter();

        var code = await Program.RunAsync([HostCommands.Check, "--TRIAL-STATUS", $"--{Section}:Desktop:Folder={machine.Product}"], output, Configured(Bare(), built), Token);

        Assert.Equal(Program.Success, code);
        Assert.Equal([DesktopTrialGuard.TrialAnswer, DesktopTrialGuard.MarkerAbsent], Lines(output.ToString()));
        Assert.Empty(built);
        Assert.False(Directory.Exists(machine.Product));
    }

    /// <summary>The marker file is no mark: a published build beside which the file was laid still answers published.</summary>
    [Fact]
    public async Task The_question_of_the_mark_tells_the_marker_file_apart_from_the_mark()
    {
        using var machine = new Machine();
        await File.WriteAllTextAsync(Path.Combine(machine.Application, DesktopTrialGuard.MarkerFileName), "essai", Token);
        using var given = TrialDoor.Use(machine.Environment(compiled: false));
        var output = new StringWriter();

        var code = await Program.RunAsync([HostCommands.TrialStatus], output, Configured(Bare()), Token);

        Assert.Equal(Program.Success, code);
        Assert.Equal([DesktopTrialGuard.PublishedAnswer, DesktopTrialGuard.MarkerPresent], Lines(output.ToString()));
    }

    [Fact]
    public void The_question_of_the_mark_is_no_command_and_is_read_in_any_case()
    {
        Assert.Null(HostCommands.Parse([HostCommands.TrialStatus]));
        Assert.True(HostCommands.AsksTrialStatus(["--check", "--Trial-Status"]));
        Assert.False(HostCommands.AsksTrialStatus(["--check"]));
    }

    /// <summary>The window of a test: what it was given to show; nothing is asked of it.</summary>
    private sealed class RecordedWindow : IStartupWindow
    {
        public List<(IReadOnlyList<string> Lines, bool Problem)> Shown { get; } = [];

        public void Show(IReadOnlyList<string> lines, bool problem) => Shown.Add((lines, problem));

        public string? Ask(IReadOnlyList<string> lines) => null;

        public bool Confirm(IReadOnlyList<string> lines) => false;
    }

    /// <summary>
    /// A machine under the temporary folder: the folder of the local data of an account, empty (the folder of the product
    /// is not made), the folder of an executable, and a separate folder for a trial.
    /// </summary>
    private sealed class Machine : IDisposable
    {
        private readonly DirectoryInfo folder = Directory.CreateTempSubdirectory($"{TestDatabase.FolderPrefix}{System.Environment.ProcessId}-garde-");

        public Machine()
        {
            // The full path, short names expanded, as the guard compares it.
            Root = Path.GetFullPath(folder.FullName);
            Local = Directory.CreateDirectory(Path.Combine(Root, "Comptes", "compte", "AppData", "Local")).FullName;
            Application = Directory.CreateDirectory(Path.Combine(Root, "application")).FullName;
            Isolated = Directory.CreateDirectory(Path.Combine(Root, "Essais", "poste")).FullName;
        }

        /// <summary>No synchronised folder, no network drive; the links and the identities are those of the disk.</summary>
        public static DataFileEnvironment Files { get; } = new([], _ => false);

        public string Root { get; }

        public string Local { get; }

        public string Application { get; }

        public string Isolated { get; }

        /// <summary>The folder of the product under the fictitious local data, which nothing must make.</summary>
        public string Product => Path.Combine(Local, ProductIdentity.Name);

        public TrialEnvironment Environment(bool compiled = true, string? family = null) => TrialEnvironment.Of(compiled, Application, Local, family, Files);

        public void Dispose()
        {
            // A log or a data file of a run that passed the guard may be held a moment more.
            for (var attempt = 1; ; attempt++)
            {
                Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
                folder.Refresh();
                if (!folder.Exists)
                    return;
                try
                {
                    folder.Delete(recursive: true);
                    return;
                }
                catch (IOException) when (attempt < 50)
                {
                    Thread.Sleep(100);
                }
            }
        }
    }
}
