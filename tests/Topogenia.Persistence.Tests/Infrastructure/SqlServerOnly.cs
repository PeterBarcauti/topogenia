// SqlServerOnly.cs
// The trait of the classes whose every test asks for the SQL Server instance: one filter runs them all, where a run of SQLite alone skips them without a word; and what a guard reads of an assembly of tests to keep the trait on every such class.

using System.Reflection;

namespace Topogenia.Persistence.Tests.Infrastructure;

/// <summary>
/// The classes that bear this trait have no test on SQLite: with `TOPOGENIA_TEST_ENGINES=sqlite` they are skipped whole, so
/// a change of a migration or of the graph of a project (`ProjectGraph`) that breaks one of them shows on SQL Server only.
/// Such a change is closed on a run of them all on the instance, by their trait: `-trait "SqlServer=MigrationChain"`.
/// The trait is held by a guard in each assembly of tests (`SqlServerOnlyGuardTests`, `SqlServerOnlyHostGuardTests`),
/// never by memory: a class without a test on both engines bears it, or is said never to ask for the instance.
/// </summary>
public static class SqlServerOnly
{
    /// <summary>The name of the trait.</summary>
    public const string Trait = "SqlServer";

    /// <summary>Its value: the classes that follow the chain of the migrations, the rights and the start on the instance.</summary>
    public const string MigrationChain = "MigrationChain";

    /// <summary>The classes of tests of an assembly: the concrete ones that declare or inherit a fact or a theory, in the order of their names.</summary>
    public static IReadOnlyList<Type> TestClassesOf(Assembly assembly) =>
        [.. assembly.GetTypes()
            .Where(type => type is { IsClass: true, IsAbstract: false } && TestsOf(type).Any())
            .OrderBy(type => type.FullName, StringComparer.Ordinal)];

    /// <summary>Whether the class bears the trait.</summary>
    public static bool Marks(Type type) =>
        type.GetCustomAttributes<TraitAttribute>().Any(trait => trait.Name == Trait && trait.Value == MigrationChain);

    /// <summary>Whether one test at least of the class is given both engines (<see cref="Engines.All"/>), so runs on SQLite.</summary>
    public static bool RunsOnBothEngines(Type type) =>
        TestsOf(type).Any(test => test.GetCustomAttributes<MemberDataAttribute>()
            .Any(data => data.MemberName == nameof(Engines.All) && data.MemberType == typeof(Engines)));

    /// <summary>
    /// The files of a project of tests that name the instance alone, with the number of their lines that do: the engine
    /// of SQL Server given by its name to what makes a base or a host, where a test of both engines is given it by
    /// <see cref="Engines.All"/>. <see cref="RunsOnBothEngines"/> is true of a class as soon as one of its tests runs on
    /// both engines: a test of SQL Server alone written in such a class bears no trait and is left out of the run by the
    /// trait (review of the tests of the 3.7, M4). Each guard keeps the closed list of these files against this count.
    /// </summary>
    public static IReadOnlyDictionary<string, int> NamesTheInstanceAlone(string folder) =>
        Directory.EnumerateFiles(folder, "*.cs", SearchOption.AllDirectories)
            .Select(file => (Path: file, Name: Path.GetRelativePath(folder, file).Replace('\\', '/')))
            .Where(file => !file.Name.StartsWith("bin/", StringComparison.Ordinal) && !file.Name.StartsWith("obj/", StringComparison.Ordinal))
            .Select(file => (file.Name, Lines: File.ReadLines(file.Path).Count(NamesTheInstance)))
            .Where(file => file.Lines > 0)
            .ToDictionary(file => file.Name, file => file.Lines, StringComparer.Ordinal);

    /// <summary>The folder of a project of tests, found above the output of the tests.</summary>
    public static string FolderOf(string project)
    {
        for (var folder = new DirectoryInfo(AppContext.BaseDirectory); folder is not null; folder = folder.Parent)
        {
            if (folder.GetFiles("*.sln").Length > 0)
                return Path.Combine(folder.FullName, "tests", project);
        }
        throw new InvalidOperationException("The solution file was not found above the output of the tests.");
    }

    /// <summary>Whether a line gives the engine of SQL Server as an argument: the first of a call, as every maker of a base or of a host takes it.</summary>
    private static bool NamesTheInstance(string line) => line.Contains($"({nameof(EngineKind)}.{EngineKind.SqlServer}", StringComparison.Ordinal);

    private static IEnumerable<MethodInfo> TestsOf(Type type) =>
        type.GetMethods(BindingFlags.Instance | BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic)
            .Where(method => method.GetCustomAttributes<FactAttribute>().Any());
}
