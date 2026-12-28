// RefusalCodesTests.cs
// The first-level codes of the contract of the errors (ADR 141): each has its message in every language of the host, and every class of codes of the solution is ranked first-level or detail, so that no code leaves the contract unseen.

using System.Reflection;
using Topogenia.Domain.Errors;
using Topogenia.Host.Errors;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Interchange.Pmap;
using Topogenia.Interchange.Rules;

namespace Topogenia.Host.Tests.Errors;

public sealed class RefusalCodesTests
{
    private static readonly ErrorMessages Messages = ErrorMessages.Embedded();

    public static TheoryData<string> Languages() => [.. Messages.Languages.Order(StringComparer.Ordinal)];

    /// <summary>
    /// The classes whose codes are met in the details of a refusal only: the faults of a `.pmap` (the details of
    /// FICHIER_INVALIDE), the one fault of a collection that a `.pmap` does not have, the faults of the file of a document of
    /// rules. They stay out of the contract; the catalogue keeps their messages.
    /// </summary>
    private static readonly Type[] Detail = [typeof(FileErrorCodes), typeof(CollectionErrors), typeof(RuleFileErrors)];

    [Theory]
    [MemberData(nameof(Languages))]
    public void Each_first_level_code_has_its_message_in_every_language(string language)
    {
        var messages = Messages.Of(language);
        var without = RefusalCodes.FirstLevel.Where(code => !messages.TryGetValue(code, out var message) || string.IsNullOrWhiteSpace(message)).ToList();

        Assert.Contains(ErrorCodes.NotFound, RefusalCodes.FirstLevel);
        Assert.Empty(without);
    }

    /// <summary>
    /// A static class of a project of src whose name ends with Errors or ErrorCodes and that carries a text constant is
    /// first-level (<see cref="RefusalCodes.Classes"/>) or detail (<see cref="Detail"/>), never both: a class of codes added
    /// without being ranked fails here. Every ranked class is found by the scan (positive control).
    /// </summary>
    [Fact]
    public void Every_class_of_codes_is_first_level_or_detail()
    {
        var found = ClassesOfCodes().ToHashSet();

        Assert.Subset(found, RefusalCodes.Classes.Concat(Detail).ToHashSet());
        Assert.Empty(RefusalCodes.Classes.Intersect(Detail).Select(type => type.FullName));
        Assert.Empty(found.Except(RefusalCodes.Classes).Except(Detail).Select(type => type.FullName).Order(StringComparer.Ordinal));
    }

    /// <summary>The static classes of every project of src named as a class of codes and carrying a text constant, of any visibility.</summary>
    private static IEnumerable<Type> ClassesOfCodes() =>
        SourceAssemblies().SelectMany(assembly => assembly.GetTypes())
            .Where(type => type is { IsAbstract: true, IsSealed: true }
                && (type.Name.EndsWith("Errors", StringComparison.Ordinal) || type.Name.EndsWith("ErrorCodes", StringComparison.Ordinal)))
            .Where(type => type.GetFields(BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Static)
                .Any(field => field.IsLiteral && field.FieldType == typeof(string)));

    /// <summary>
    /// The assemblies of the projects of src: the host, named after the product, and those it references, directly or not,
    /// named after their project. Each project of src is reached, or the scan would miss its classes. The core is one of
    /// them where its sources are not in src, as in the public repository, which takes it from its package.
    /// </summary>
    private static List<Assembly> SourceAssemblies()
    {
        var projects = Directory.GetDirectories(RepositoryPaths.Of("src")).Select(folder => Path.GetFileName(folder))
            .Where(project => File.Exists(RepositoryPaths.Of("src", project, project + ".csproj"))).ToHashSet(StringComparer.Ordinal);
        projects.Add(typeof(ErrorCodes).Assembly.GetName().Name!);
        var found = new List<Assembly> { typeof(RefusalCodes).Assembly };
        for (var next = 0; next < found.Count; next++)
        {
            foreach (var name in found[next].GetReferencedAssemblies().Where(name => projects.Contains(name.Name ?? "")))
            {
                if (found.TrueForAll(assembly => assembly.GetName().Name != name.Name))
                    found.Add(Assembly.Load(name));
            }
        }
        Assert.Equal(projects.Count, found.Count);
        return found;
    }
}
