// TranslationEntries.cs
// translations.json of the package (spec 7.2): every translation of an exported object, manual or automatic, with its source and, since the format 2.6, its witness « to review ».

using System.Globalization;
using System.Text.Json.Nodes;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;
using Topogenia.Interchange.Json;

namespace Topogenia.Interchange.Packages;

/// <summary>A translation the package carries: the record, the text that orders it among those of its type, and the property that names its object (none for the project and the root map).</summary>
internal sealed record CarriedTranslation(Translation Translation, string Order, (string Name, JsonNode Value)? Property);

/// <summary>
/// The translations of the exported project. The object is named like everywhere else in the package: the project by
/// nothing, a map and its summary by its parent step (none for the root map), a lane, a step or the sheet of a step by its
/// code, a flow by its two ends in a <c>flow</c> object, a pain point by its code, a name of tool by its name; an
/// operation, a document and a note, which have no code, by the identifier their entry gives them, local to the package
/// (format 2.6). <c>source</c> is the origin of the translation, automatic or manual; <c>stale</c> its witness « to
/// review ». A translation of an object left out (in the trash) is left out with it, as one whose original is empty: it
/// waits « to review » for a text, outside the display and outside the export (lot 13, cadrage point 9).
/// The format 2.5 names six types and, for each, its field by default: a translation of another field or type, or a
/// witness, makes the package a 2.6; an export the version 3.5 reads leaves them out and counts them. The translation of
/// an actor that only copies the one of its lane is no entry (<see cref="CopiesItsLane"/>): the opening writes it again.
/// </summary>
internal static class TranslationEntries
{
    public static JsonObject Translations(ExportScope scope, People people)
    {
        var translations = new JsonArray();
        var ordered = scope.Translations
            .OrderBy(item => item.Translation.ObjectType)
            .ThenBy(item => item.Order, StringComparer.Ordinal)
            .ThenBy(item => item.Translation.Field)
            .ThenBy(item => item.Translation.Language, StringComparer.Ordinal);
        foreach (var item in ordered)
        {
            var node = new JsonObject
            {
                ["object"] = Codes.Of(item.Translation.ObjectType),
                ["field"] = Codes.Of(item.Translation.Field),
                ["language"] = item.Translation.Language,
                ["text"] = item.Translation.Text,
                ["source"] = Codes.Of(item.Translation.Source),
                ["updatedAt"] = CanonicalJson.Date(item.Translation.UpdatedAt),
            };
            if (item.Property is { } reference)
                node[reference.Name] = reference.Value.DeepClone();
            people.Write(node, "updatedBy", item.Translation.UpdatedBy);
            if (item.Translation.Stale)
                Witness(scope, node);
            translations.Add(node);
        }
        return new JsonObject { ["translations"] = translations };
    }

    /// <summary>The witness « to review » (format 2.6): written, or counted by an export the 3.5 reads.</summary>
    private static void Witness(ExportScope scope, JsonObject node)
    {
        if (scope.Compatible)
        {
            scope.Leave(left => left with { StaleMarks = left.StaleMarks + 1 });
            return;
        }
        node["stale"] = true;
        scope.Mark26();
    }

    /// <summary>
    /// The translations the package carries, each with the name of its object. One the format 2.5 does not name (another
    /// field than the one by default of its type, or a type of the 3.6) makes the package a 2.6, or is left out and counted
    /// by an export the 3.5 reads.
    /// </summary>
    public static IReadOnlyList<CarriedTranslation> Carried(ExportScope scope)
    {
        var carried = new List<CarriedTranslation>();
        foreach (var translation in scope.Workspace.All<Translation>())
        {
            if (Reference(scope, translation) is not { } reference || CopiesItsLane(scope, translation))
                continue;
            if (!IsOf25(translation))
            {
                if (scope.Compatible)
                {
                    scope.Leave(left => left with { Translations = left.Translations + 1 });
                    continue;
                }
                scope.Mark26();
            }
            carried.Add(new CarriedTranslation(translation, reference.Order, reference.Property));
        }
        return carried;
    }

    /// <summary>
    /// True for the translation of an actor that says no more than the one of the lane it is named after (lot 13): the
    /// same text from the same source, neither « to review », on a live step of an exported lane. The actor is filled with
    /// the name of its lane, so that the first save of a sheet under a translated lane writes such a line: carried, it
    /// alone would shut the package and the milestones to the 3.5. Whatever opens the content writes it again
    /// (<see cref="TranslationRules.FollowEveryLane"/>), so nothing is lost and nothing is counted. The line of the
    /// remainder of a dissolved step is always written: the step comes back on the first lane of its map, whatever
    /// lane it was on. The texts are compared as they are written, without the dropped characters, so that a project
    /// imported exports the same content.
    /// </summary>
    private static bool CopiesItsLane(ExportScope scope, Translation translation)
    {
        if (translation is not { ObjectType: TranslationObject.Sheet, Field: TranslationField.Actor, Stale: false })
            return false;
        var workspace = scope.Workspace;
        return workspace.Find<StepSheet>(StepSheet.KeyOf(translation.ObjectId)) is { } sheet
            && workspace.Step(sheet.StepId) is { DeletedAt: null } step && scope.LaneCode(step.LaneId) is not null && workspace.Lane(step.LaneId) is { } lane
            && string.Equals(sheet.SourceLanguage, lane.SourceLanguage, StringComparison.Ordinal) && IsWrittenAs(sheet.Actor, lane.Name)
            && workspace.Find<Translation>(TranslationRules.KeyOf(TranslationObject.Lane, lane.Id, translation.Language)) is { Stale: false } ofLane
            && ofLane.Source == translation.Source && IsWrittenAs(translation.Text, ofLane.Text);
    }

    private static bool IsWrittenAs(string? text, string? other) => string.Equals(TextRules.Clean(text), TextRules.Clean(other), StringComparison.Ordinal);

    /// <summary>The types the format 2.5 names and, for each, its field by default: the only translations it carries.</summary>
    private static bool IsOf25(Translation translation) =>
        translation.ObjectType is TranslationObject.Project or TranslationObject.Map or TranslationObject.Lane or TranslationObject.Step
            or TranslationObject.Flow or TranslationObject.Summary
        && translation.Field == TranslationRules.FieldOf(translation.ObjectType);

    /// <summary>
    /// True when the type has this field and its original is not empty. A sheet, an operation, a document and a pain
    /// point are read on their record, not by the rule of the live originals: the remainder of a step dissolved in an
    /// open frame is exported, its step deleted, and its translations go with it (F-22); whether the object is exported
    /// is decided after, by its step.
    /// </summary>
    private static bool IsShown(ExportScope scope, Translation translation)
    {
        if (!TranslationRules.Translates(translation.ObjectType, translation.Field))
            return false;
        var (workspace, id) = (scope.Workspace, translation.ObjectId);
        switch (translation.ObjectType)
        {
            case TranslationObject.Sheet:
                var sheet = workspace.Find<StepSheet>(StepSheet.KeyOf(id));
                return !string.IsNullOrWhiteSpace(translation.Field switch
                {
                    TranslationField.Actor => sheet?.Actor,
                    TranslationField.Purpose => sheet?.Purpose,
                    _ => sheet?.FreeText,
                });
            case TranslationObject.Operation:
                return !string.IsNullOrWhiteSpace(scope.Operation(id)?.Text);
            case TranslationObject.Document:
                return ContentEntries.DocumentOrder(scope, id) is not null;
            case TranslationObject.PainPoint:
                var painPoint = workspace.Find<PainPoint>(PainPoint.KeyOf(id));
                return !string.IsNullOrWhiteSpace(translation.Field == TranslationField.Description ? painPoint?.Description : painPoint?.Action);
            default:
                break;
        }
        try
        {
            return !string.IsNullOrWhiteSpace(TranslationRules.Original(workspace, translation.ObjectType, id, translation.Field).Text);
        }
        catch (DomainException)
        {
            return false;
        }
    }

    /// <summary>How the package names the object of a translation, and the text that orders it; null when not exported.</summary>
    private static (string Order, (string Name, JsonNode Value)? Property)? Reference(ExportScope scope, Translation translation)
    {
        var id = translation.ObjectId;
        if (IsOf25(translation))
            return ReferenceOf25(scope, translation);
        // A field or a type of the 3.6: carried when its object is exported and the original of its field is not empty.
        if (!IsShown(scope, translation))
            return null;
        var workspace = scope.Workspace;
        switch (translation.ObjectType)
        {
            case TranslationObject.Project:
                return id == workspace.ProjectId ? ("", null) : null;
            case TranslationObject.Sheet:
                return workspace.Find<StepSheet>(StepSheet.KeyOf(id)) is { } sheet && scope.StepCode(sheet.StepId) is { } sheetStep
                    ? (sheetStep, ("step", sheetStep))
                    : null;
            case TranslationObject.Operation:
                var operation = scope.Operation(id);
                return operation is not null && workspace.Find<StepSheet>(StepSheet.KeyOf(operation.SheetId)) is { } owner && scope.StepCode(owner.StepId) is { } ownerStep
                    ? (ownerStep + "#" + operation.Position.ToString("D4", CultureInfo.InvariantCulture), ("operation", scope.LocalId(id)))
                    : null;
            case TranslationObject.Document:
                return ContentEntries.DocumentOrder(scope, id) is { } documentOrder ? (documentOrder + "/" + scope.LocalId(id), ("document", scope.LocalId(id))) : null;
            case TranslationObject.PainPoint:
                return workspace.Find<PainPoint>(PainPoint.KeyOf(id)) is { } painPoint && (painPoint.StepId is null || scope.HasStep(painPoint.StepId))
                    ? (painPoint.Code, ("painPoint", painPoint.Code))
                    : null;
            case TranslationObject.Note:
                return scope.HasNote(id) ? (scope.NoteRank(id).ToString("D6", CultureInfo.InvariantCulture), ("note", scope.LocalId(id))) : null;
            case TranslationObject.Tool:
                return workspace.Find<ProjectTool>(ProjectTool.KeyOf(id)) is { } tool && tool.ProjectId == workspace.ProjectId
                    ? (TextRules.Clean(tool.Name) ?? "", ("tool", tool.Name))
                    : null;
            default:
                return null;
        }
    }

    /// <summary>The six types of the format 2.5, each named as it always was, so that their entry stays the same to the byte.</summary>
    private static (string Order, (string Name, JsonNode Value)? Property)? ReferenceOf25(ExportScope scope, Translation translation)
    {
        var id = translation.ObjectId;
        switch (translation.ObjectType)
        {
            case TranslationObject.Project:
                return id == scope.Workspace.ProjectId ? ("", null) : null;
            case TranslationObject.Map or TranslationObject.Summary:
                if (!scope.HasMap(id))
                    return null;
                return scope.ParentCode(scope.Workspace.Map(id)!) is { } parent ? (parent, ("parentStep", parent)) : ("", null);
            case TranslationObject.Lane:
                return scope.LaneCode(id) is { } lane ? (lane, ("lane", lane)) : null;
            case TranslationObject.Step:
                return scope.StepCode(id) is { } step ? (step, ("step", step)) : null;
            case TranslationObject.Flow:
                // A flow whose label is empty carries no translation: its manual ones wait « to review » for a new label
                // (lot 13, arbitration of m4).
                if (scope.ExportedFlow(id) is not { Label: not null } flow)
                    return null;
                var (source, target) = (scope.StepCode(flow.SourceStepId)!, scope.StepCode(flow.TargetStepId)!);
                return (source + ">" + target, ("flow", new JsonObject { ["source"] = source, ["target"] = target }));
            default:
                return null;
        }
    }
}
