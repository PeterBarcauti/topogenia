// PastedTexts.cs
// The labels of a pasted copy with the language and the translations they have on what was copied (3.6): a copy is the same text, so nobody has to translate it again.

using Topogenia.Domain.Model;
using Topogenia.Domain.Selection;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Selection;

internal static class PastedTexts
{
    /// <summary>
    /// Completes a paste: the page names each step of a copy by the identifier of the step it was made of. While that step
    /// still bears the label pasted, the new one takes its language (a step of a detail inserted from a file of another
    /// language) and the translations of its label, with their source and their witness « to review »; a flow of the copy
    /// takes in the same way those of the flow between the two steps it was made of. A label written again since, a step
    /// of another project and a key that names no step leave the paste as it is: a new text, in the language of the
    /// project. <paramref name="pasted"/>: the new steps, in the order of the request.
    /// </summary>
    public static void Carry(ProjectWorkspace workspace, OperationContext context, PasteRequest request, IReadOnlyList<Guid> pasted)
    {
        var made = (request.Steps ?? []).Select((step, rank) => (Key: step.Key!, Id: pasted[rank])).ToDictionary(pair => pair.Key, pair => pair.Id, StringComparer.Ordinal);
        foreach (var (key, id) in made)
        {
            var copy = workspace.LiveStep(id);
            if (!Guid.TryParse(key, out var from) || workspace.Step(from) is not { } copied || !string.Equals(copied.Label, copy.Label, StringComparison.Ordinal))
                continue;
            if (copied.SourceLanguage != copy.SourceLanguage)
                workspace.Put(copy with { SourceLanguage = copied.SourceLanguage });
            TranslationRules.Copy(workspace, context, TranslationObject.Step, copied.Id, TranslationObject.Step, copy.Id);
        }
        if (request.Flows is not { Count: > 0 } flows)
            return;
        // A flow deleted since the copy keeps its translations: a live one is preferred between the same two steps.
        var models = workspace.All<Flow>().Where(flow => flow.Label is not null).OrderBy(flow => flow.DeletedAt is not null)
            .ToLookup(flow => (flow.SourceStepId, flow.TargetStepId));
        foreach (var flow in flows.Where(flow => Guid.TryParse(flow.SourceKey, out _) && Guid.TryParse(flow.TargetKey, out _)).ToList())
        {
            if (models[(made[flow.SourceKey!], made[flow.TargetKey!])].FirstOrDefault() is { } copy
                && models[(Guid.Parse(flow.SourceKey!), Guid.Parse(flow.TargetKey!))].FirstOrDefault(model => model.Label == copy.Label) is { } copied)
                TranslationRules.CarryFrom(workspace, context, copy, copied);
        }
    }
}
