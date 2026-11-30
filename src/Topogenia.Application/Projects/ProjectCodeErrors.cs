// ProjectCodeErrors.cs
// The code of refusal of the codes of the trash used up, kept outside the core (3.5, ERGO-04): every code the rule of the trash derives from a project code is taken.

using Topogenia.Domain.Errors;
using Topogenia.Domain.Projects;

namespace Topogenia.Application.Projects;

/// <summary>
/// The refusal of a code of the trash that no longer exists: <see cref="ProjectCodeRules.TrashCode"/> of the closed core
/// refuses PROJET_CODE_EXISTANT when none of the codes it derives is free, which says that a code chosen by the person is
/// taken, whereas the person chose none (the sample project) or asked for the replacement of a project. The refusal is
/// told for what it is, PROJET_CODES_CORBEILLE_EPUISES, a conflict naming the code and the start that its derived codes
/// share, so that the message can say which projects of the trash to delete for good.
/// </summary>
public static class ProjectCodeErrors
{
    /// <summary>Every code derived from this project code is taken, mostly by old projects in the trash.</summary>
    public const string TrashCodesExhausted = "PROJET_CODES_CORBEILLE_EPUISES";

    /// <summary>
    /// <see cref="ProjectCodeRules.TrashCode"/> as it is, its refusal PROJET_CODE_EXISTANT turned into
    /// PROJET_CODES_CORBEILLE_EPUISES: the rule of the core refuses that code only when every candidate is taken (the code
    /// itself counted as taken). PROJET_CODE_INVALIDE for a code out of the format goes through unchanged.
    /// </summary>
    public static string TrashCode(string code, IEnumerable<string> used)
    {
        try
        {
            return ProjectCodeRules.TrashCode(code, used);
        }
        catch (DomainException refusal) when (refusal.Code == ErrorCodes.ProjectCodeTaken)
        {
            throw DomainException.Conflict(TrashCodesExhausted, new Dictionary<string, object?>
            {
                ["code"] = refusal.Details.GetValueOrDefault("code"),
                ["prefix"] = ProjectCodeRules.TrashCodePrefix(code),
            });
        }
    }
}
