// TrialBuildRulesTests.cs
// The mark of a trial build is given by the command of the build alone: no file of the repository sets it, the host built by default does not carry it, and the packages name it false unless a trial is asked.

using System.Reflection;
using System.Xml.Linq;
using Topogenia.Host.Desktop;
using Topogenia.Host.Startup;

namespace Topogenia.Architecture.Tests;

/// <summary>
/// A trial build refuses the folder of the real data of a person (<see cref="DesktopTrialGuard"/>); the published
/// version must never be one. The mark is a metadata of the assembly of the host, set when the property
/// <see cref="Property"/> of MSBuild is true, and this holds where that property may come from: the project of the host
/// sets it to false when nothing gives it, no other file of a build names it, and the script of the packages always
/// names it, false unless <c>--trial</c> is given.
/// </summary>
public sealed class TrialBuildRulesTests
{
    private const string Property = "TrialBuild";

    private const string HostProject = "src/Topogenia.Host/Topogenia.Host.csproj";

    private const string PackageScript = "build/package.mjs";

    private static string Text(string relative) => File.ReadAllText(Path.Combine(RepositoryFiles.Root, relative));

    /// <summary>The assembly of the host as these tests build it, without the property: the build of a published version.</summary>
    [Fact]
    public void Published_host_never_carries_the_trial_build_mark_by_default()
    {
        var marks = typeof(DesktopTrialGuard).Assembly.GetCustomAttributes<AssemblyMetadataAttribute>().Where(attribute => attribute.Key == Property);
        Assert.Empty(marks);
        Assert.False(DesktopTrialGuard.IsCompiledTrialBuild);
        Assert.Equal(Property, DesktopTrialGuard.MetadataKey);
    }

    /// <summary>The project of the host: false when nothing gives the property, and the mark only when it is true.</summary>
    [Fact]
    public void The_project_of_the_host_sets_the_mark_to_false_by_default_and_marks_only_when_asked()
    {
        var project = XDocument.Parse(Text(HostProject));
        var property = Assert.Single(project.Descendants(Property));
        Assert.Equal(("false", "'$(TrialBuild)' == ''"), (property.Value, property.Attribute("Condition")?.Value));
        var mark = Assert.Single(project.Descendants("AssemblyMetadata"), item => item.Attribute("Include")?.Value == DesktopTrialGuard.MetadataKey);
        Assert.Equal(DesktopTrialGuard.MetadataValue, mark.Attribute("Value")?.Value);
        Assert.Null(mark.Attribute("Condition"));
        Assert.Equal("'$(TrialBuild)' == 'true'", mark.Parent?.Attribute("Condition")?.Value);
        // A variable of the environment, which MSBuild reads as a property, stops the build instead of marking it; and so
        // does a value that is neither true nor false, which would build a version that is no trial without saying it.
        var stop = Assert.Single(project.Descendants("Target"), target => target.Attribute("Name")?.Value == "TrialBuildFromTheCommandAlone");
        Assert.Equal("BeforeBuild", stop.Attribute("BeforeTargets")?.Value);
        Assert.Null(stop.Attribute("Condition"));
        Assert.Equal(["'$([System.Environment]::GetEnvironmentVariable(`TrialBuild`))' != ''", "'$(TrialBuild)' != 'true' And '$(TrialBuild)' != 'false'"],
            stop.Elements("Error").Select(error => error.Attribute("Condition")?.Value));
    }

    /// <summary>
    /// Every file that a build reads, but the project of the host and the script of the packages: the settings of the
    /// solution and of the projects, the profiles of publication, the scripts of the build, the workflows.
    /// </summary>
    [Fact]
    public void No_other_file_of_a_build_names_the_mark()
    {
        string[] extensions = [".csproj", ".props", ".targets", ".pubxml", ".proj", ".rsp", ".sln", ".mjs", ".yml", ".yaml", ".config", ".json"];
        var files = RepositoryFiles.Enumerate(["src", "tests", "build", ".github", ".config"], extensions)
            .Concat(RepositoryFiles.Shallow(["", "web"], extensions))
            .Select(RepositoryFiles.Relative)
            .Distinct(StringComparer.Ordinal)
            .ToList();
        Assert.Contains("Directory.Build.props", files);
        Assert.Contains("src/Topogenia.Host/Properties/PublishProfiles/Desktop.pubxml", files);
        Assert.Contains("src/Topogenia.Host/Properties/PublishProfiles/Server.pubxml", files);
        Assert.Contains(".github/workflows/ci.yml", files);
        Assert.Contains(HostProject, files);
        Assert.Contains(PackageScript, files);
        Assert.Equal([PackageScript, HostProject], files.Where(file => Text(file).Contains(Property, StringComparison.OrdinalIgnoreCase)).Order(StringComparer.Ordinal));
    }

    /// <summary>
    /// The script of the packages: the property is always named on the command of the publication, true for
    /// <c>--trial</c> alone, never for the Store; the marker file is written for a trial, and refused in any other package.
    /// </summary>
    [Fact]
    public void The_packages_name_the_mark_false_unless_a_trial_is_asked_and_never_for_the_store()
    {
        var script = Text(PackageScript);
        Assert.Contains("const trial = signing.trial === true;", script, StringComparison.Ordinal);
        Assert.Contains("trial: { type: 'boolean' }", script, StringComparison.Ordinal);
        Assert.Contains("if (trial && mode === 'Store') fail(", script, StringComparison.Ordinal);
        Assert.Contains("'-p:DebugType=none',\n  trial ? '-p:TrialBuild=true' : '-p:TrialBuild=false']);", script, StringComparison.Ordinal);
        Assert.Equal(2, script.Split("-p:TrialBuild=true").Length);
        Assert.Contains($"const TRIAL_MARKER = '{DesktopTrialGuard.MarkerFileName}';", script, StringComparison.Ordinal);
        Assert.Contains("if (trial) writeFileSync(join(stage, TRIAL_MARKER),", script, StringComparison.Ordinal);
        Assert.Contains("if (names.some((name) => basename(name).toLowerCase() === TRIAL_MARKER) !== trial) fail(", script, StringComparison.Ordinal);
        Assert.Contains("if (names.some((name) => basename(name).toLowerCase() === TRIAL_MARKER)) fail(`The MSIX package carries", script, StringComparison.Ordinal);
    }

    /// <summary>
    /// The proof on the executable itself, at each package: the attributes of the assembly that an earlier build left
    /// are removed before the publication, and the executable just published is asked for its mark, which must be the
    /// one of the package (a published build after a trial build in the same folder, or the reverse), else no package.
    /// </summary>
    [Fact]
    public void The_packages_ask_the_executable_they_built_for_its_mark_and_stop_on_another_answer()
    {
        var script = Text(PackageScript);
        var removed = script.IndexOf(@"/\.AssemblyInfo(Inputs\.cache|\.cs)$/.test(name))) rmSync(join(generated, name));", StringComparison.Ordinal);
        var published = script.IndexOf("run('dotnet publish', 'dotnet', ['publish', host,", StringComparison.Ordinal);
        var asked = script.IndexOf("join(published, `${product}.exe`), ['--trial-status'], { capture: true, cwd: published, timeout: 60000 }).replace(/\\r\\n/g, '\\n');", StringComparison.Ordinal);
        var stopped = script.IndexOf($"if (answeredMark !== `${{expectedMark}}\\n{DesktopTrialGuard.MarkerAbsent}\\n`) fail(", StringComparison.Ordinal);
        var assembled = script.IndexOf("assemble(published, locks, product, version);", StringComparison.Ordinal);
        Assert.True(removed > 0 && removed < published && published < asked && asked < stopped && stopped < assembled);
        Assert.Contains($"const expectedMark = trial ? '{DesktopTrialGuard.TrialAnswer}' : '{DesktopTrialGuard.PublishedAnswer}';", script, StringComparison.Ordinal);
        Assert.Equal("--trial-status", HostCommands.TrialStatus);
        // An executable that does not give the hand back is stopped, and no package is made.
        Assert.Contains("windowsHide: true, timeout: options.timeout });\n  if (result.error?.code === 'ETIMEDOUT') fail(", script, StringComparison.Ordinal);
    }

    /// <summary>
    /// The environment that the tests give to the guard is given by the tests alone: no shipped file calls it, so that
    /// the executable always reads the machine. And the question of the mark is answered before the commands are read.
    /// </summary>
    [Fact]
    public void The_shipped_code_never_gives_the_guard_another_environment_than_the_machine()
    {
        const string guard = "src/Topogenia.Host/Desktop/DesktopTrialGuard.cs";
        var callers = RepositoryFiles.ProductionCSharp().Select(RepositoryFiles.Relative)
            .Where(file => Text(file).Contains("DesktopTrialGuard.Use(", StringComparison.Ordinal) || Text(file).Contains("TrialEnvironment.Of(", StringComparison.Ordinal)
                || (file != guard && Text(file).Contains("UseForProcess(", StringComparison.Ordinal)));
        Assert.Empty(callers);
        Assert.Equal(2, Text(guard).Split(" Use(").Length);
        Assert.Equal(2, Text(guard).Split(" UseForProcess(").Length);
        // The two doors are no part of what the host shows, and the host opens its internals to no assembly: the tests
        // reach them by their description, in one file. What they give never turns the guard off.
        Assert.Contains("    internal static IDisposable Use(TrialEnvironment environment)", Text(guard), StringComparison.Ordinal);
        Assert.Contains("    internal static void UseForProcess(TrialEnvironment environment)", Text(guard), StringComparison.Ordinal);
        Assert.Contains("public static bool IsOn => IsOnFor(IsCompiledTrialBuild, AppContext.BaseDirectory, GivenEnvironment);", Text(guard), StringComparison.Ordinal);
        Assert.Contains("compiledMark || HasMarkerFile(baseDirectory) || given is { IsActive: true };", Text(guard), StringComparison.Ordinal);
        Assert.DoesNotContain(RepositoryFiles.Enumerate(["src/Topogenia.Host"], ".cs", ".csproj").Select(Text), text => text.Contains("InternalsVisible" + "To", StringComparison.Ordinal));
        const string door = "tests/Topogenia.Host.Tests/Infrastructure/TrialDoor.cs";
        Assert.Equal([door], RepositoryFiles.Enumerate(["tests/Topogenia.Host.Tests", "tests/Topogenia.EndToEnd.Host"], ".cs").Select(RepositoryFiles.Relative)
            .Where(file => Text(file).Contains("typeof(DesktopTrialGuard)", StringComparison.Ordinal)));
        // Without anything given by a test, the default folder is the one of the machine, as before the guard.
        Assert.Contains(": DesktopPackage.DefaultFolderOf(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), DesktopPackage.FamilyName);",
            Text("src/Topogenia.Host/Desktop/DesktopPaths.cs"), StringComparison.Ordinal);
        var program = Text("src/Topogenia.Host/Program.cs");
        var asked = program.IndexOf("if (HostCommands.AsksTrialStatus(args))", StringComparison.Ordinal);
        Assert.True(asked > 0 && asked < program.IndexOf("HostCommands.Parse(args)", StringComparison.Ordinal));
        Assert.True(asked < program.IndexOf("HostApplication.Build(", StringComparison.Ordinal));
        Assert.Null(HostCommands.Parse([HostCommands.TrialStatus]));
    }

    /// <summary>
    /// The belt of the tests of the host: before its first instruction, their assembly gives the process a fictitious
    /// folder of local data, so that no test, whatever it forgets, resolves the folder where a person keeps real data;
    /// and no test of the host reads where the local data of the machine are, but the tests that hold the belt.
    /// </summary>
    [Fact]
    public void The_tests_of_the_host_never_resolve_the_local_data_of_the_machine()
    {
        var belt = Text("tests/Topogenia.Host.Tests/Infrastructure/TestLocalData.cs");
        Assert.Contains("[ModuleInitializer]", belt, StringComparison.Ordinal);
        Assert.Contains("TrialDoor.UseForProcess(TrialEnvironment.Of(false, AppContext.BaseDirectory, Folder,", belt, StringComparison.Ordinal);
        Assert.Contains("Path.GetTempPath()", belt, StringComparison.Ordinal);
        const string machine = "SpecialFolder." + "LocalApplicationData";
        var readers = RepositoryFiles.Enumerate(["tests/Topogenia.Host.Tests", "tests/Topogenia.EndToEnd.Host"], ".cs").Select(RepositoryFiles.Relative)
            .Where(file => Text(file).Contains(machine, StringComparison.Ordinal));
        Assert.Equal(["tests/Topogenia.Host.Tests/Desktop/DesktopTrialBeltTests.cs"], readers);
    }
}
