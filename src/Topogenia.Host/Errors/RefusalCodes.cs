// RefusalCodes.cs
// The first-level codes of the contract of the errors (ADR 141): those a refusal carries as its own and ErrorBody.code gives, read from the constants of a closed list of classes; never a code of the details nor a word that composes a message.

using System.Reflection;
using Topogenia.Application.Assistant;
using Topogenia.Application.Exchange;
using Topogenia.Application.Milestones;
using Topogenia.Application.Projects;
using Topogenia.Domain.Errors;
using Topogenia.Host.Api.Documents;
using Topogenia.Host.Api.Presentation;

namespace Topogenia.Host.Errors;

/// <summary>
/// The codes the contract enumerates for the code of <see cref="ErrorBody"/> (ADR 141, revising ADR 056): the text
/// constants of the classes whose codes a refusal (<see cref="DomainException"/>) carries as its own. The core is taken
/// whole, being closed: a code of <see cref="ErrorCodes"/> met in the details only (a line of the command bar) stays
/// enumerated. The codes of the details (the faults of a file, of a collection, of a document of rules) and the words of
/// a refusal (<see cref="RefusalWords"/>, <see cref="TimeWords"/>, <see cref="SizeWords"/>) keep their messages in the
/// catalogue and stay out; a test ranks every class of codes of the solution, first-level or detail.
/// </summary>
public static class RefusalCodes
{
    /// <summary>
    /// The classes of the first-level codes: the core, the assistant, the folder of a document, the milestones, the codes
    /// of the trash, the voice of a sentence, the insertion of a file, the unreadable image of an attachment.
    /// </summary>
    public static IReadOnlyList<Type> Classes { get; } =
    [
        typeof(ErrorCodes), typeof(AssistantErrors), typeof(DocumentFolderErrors), typeof(MilestoneErrors),
        typeof(ProjectCodeErrors), typeof(SpeechErrors), typeof(PmapInsertionErrors), typeof(AttachmentErrors),
    ];

    /// <summary>Every first-level code once, in the ordinal order.</summary>
    public static IReadOnlyList<string> FirstLevel { get; } =
        [.. Classes.SelectMany(ConstantsOf).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal)];

    /// <summary>The public text constants of a class of codes, which are its codes.</summary>
    public static IEnumerable<string> ConstantsOf(Type codes)
    {
        ArgumentNullException.ThrowIfNull(codes);
        return codes.GetFields(BindingFlags.Public | BindingFlags.Static)
            .Where(field => field.IsLiteral && field.FieldType == typeof(string))
            .Select(field => (string)field.GetRawConstantValue()!);
    }
}
