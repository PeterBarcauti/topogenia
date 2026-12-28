// AssistantSheetNotes.cs
// The practice `notes` (3.6, lot 6 bis, ADR 143): the checks of the step aimed, read with its sheet and its version in the reading that writes the prompt; the sheet proposed by the reply read section by section and line by line, a value the sheet refuses left out and named; the view of the review.

using System.Text;
using System.Text.Json;
using Topogenia.Application.Ports;
using Topogenia.Application.Sheets;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Assistant;

/// <summary>
/// The step aimed by the practice `notes`, as the reading that writes the prompt read it (ADR 143, point 5): its code and
/// label, the language of its sheet, the version of the sheet its route takes back, its status and its content as the
/// route of the sheet shows it, the rules cited and the notes included.
/// </summary>
public sealed record AssistantNotesTarget(Guid StepId, string StepCode, string StepLabel, string SheetLanguage, int Version, SheetStatus Status, SheetContent Current)
{
    /// <summary>The block of the prompt that names the step and the language of its sheet, beside the map.</summary>
    public AssistantNotesOfStep Block => new(StepCode, SheetLanguage);
}

/// <summary>What the reading of a sheet proposed keeps, and what it leaves out with its rank or its name and the code of its refusal.</summary>
public sealed record AssistantSheetReading(
    AssistantProposedSheetView Proposed,
    IReadOnlyList<string> Documents,
    IReadOnlyList<string> PainPoints,
    IReadOnlyList<string> Uncertainties,
    IReadOnlyList<AssistantDroppedLineView> DroppedLines,
    IReadOnlyList<AssistantDroppedFieldView> DroppedFields);

/// <summary>
/// The practice `notes`, by the Application and the public functions of the core called as they are (ADR 143, points 4,
/// 5, 9, 10). The step aimed is checked in the reading that writes the prompt; the sheet the model proposes is read as
/// data, never refused whole for one of its values: each simple section, each line of the procedure, is kept or left out
/// with its code, and nothing of it is written here (the review applies it by the route of the sheet).
/// </summary>
public static class AssistantSheetNotes
{
    /// <summary>The field of the step aimed in the bodies, and of its refusals.</summary>
    public const string StepField = "step";

    /// <summary>The field of the version of the sheet copied with the prompt, in the body of the paste.</summary>
    public const string SheetVersionField = "sheet_version";

    public const string DocumentsKey = "documents";
    public const string PainPointsKey = "pain_points";
    public const string UncertaintiesKey = "uncertainties";

    /// <summary>The most texts kept in each list of the reply (documents, pain points, uncertainties), and the longest of them.</summary>
    public const int ListMax = SheetContentReader.ProcedureMax;

    public const int ListTextMax = SheetContentReader.TaskTextMax;

    private const string ValueKey = "value";
    private const string UnitKey = "unit";
    private const string TextKey = "text";
    private const string ToolKey = "tool";
    private const string NatureKey = "nature";

    private static readonly string[] TextKeys = [SheetContentReader.ActorKey, SheetContentReader.PurposeKey, SheetContentReader.ToolsKey, SheetContentReader.FrequencyKey];

    /// <summary>
    /// The checks of the step aimed (ADR 143, point 4), in their order, in the reading that writes the prompt: a live step of
    /// the project (else VALEUR_INVALIDE on `step`); the right to fill its sheet, the rule of the route of the sheet with its
    /// refusal (ACCES_REFUSE); a step whose type admits a sheet (ETAPE_SANS_CONTENU); a step of the map of the route, the
    /// one `&lt;map&gt;` carries (VALEUR_INVALIDE on `step`); notes not empty (VALEUR_INVALIDE on `intent`). The sheet is
    /// then read as its route shows it to the person, its version with it.
    /// </summary>
    public static AssistantNotesTarget Target(ProjectWorkspace workspace, Guid mapId, Guid stepId, MemberRole role, Guid userId)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        var step = workspace.LiveStepOnLiveMap(stepId) ?? throw DomainException.InvalidValue(StepField);
        if (!SheetRights.ViewerOf(workspace, step, role, userId).CanFill)
            throw DomainException.Forbidden();
        SheetQueries.WritableStep(workspace, stepId);
        if (step.MapId != mapId)
            throw DomainException.InvalidValue(StepField);
        var sheet = SheetProjection.Of(workspace, stepId, role, userId);
        if (string.IsNullOrWhiteSpace(sheet.Content.FreeText))
            throw DomainException.InvalidValue("intent");
        // Notes not empty suppose a sheet saved, which the one who may fill it sees as a draft: its version is known.
        var language = SheetQueries.SheetOf(workspace, stepId)?.SourceLanguage ?? workspace.TextLanguage;
        return new AssistantNotesTarget(step.Id, step.Code, step.Label, language, sheet.Version ?? 0, sheet.Status, sheet.Content);
    }

    /// <summary>
    /// The step and the version of the sheet given in a body (ADR 143, point 4): the step required for the practice `notes`
    /// (CHAMP_OBLIGATOIRE), the step and the version refused with any other practice (VALEUR_INVALIDE on their field), so
    /// that no body carries an aim without effect. On the routes of a map, read after the right of the route.
    /// </summary>
    public static void EnsureAim(AssistantIntent intent, AssistantAsk ask)
    {
        ArgumentNullException.ThrowIfNull(ask);
        if (intent == AssistantIntent.Notes)
        {
            if (ask.Step is null)
                throw DomainException.Invalid(ErrorCodes.RequiredField, StepField);
            return;
        }
        if (ask.Step is not null)
            throw DomainException.InvalidValue(StepField);
        if (ask.SheetVersion is not null)
            throw DomainException.InvalidValue(SheetVersionField);
    }

    /// <summary>
    /// The routes of the home page create a project (ADR 143, point 4, review 364 M-3): read after the right of the
    /// administrator, the practice `notes` is refused on `intent`, a step on `step`, a version of a sheet on `sheet_version`.
    /// </summary>
    public static void RefuseAtHome(AssistantAsk ask)
    {
        ArgumentNullException.ThrowIfNull(ask);
        if (Codes.TryParse<AssistantIntent>(ask.Intent, out var intent) && intent == AssistantIntent.Notes)
            throw DomainException.InvalidValue("intent");
        if (ask.Step is not null)
            throw DomainException.InvalidValue(StepField);
        if (ask.SheetVersion is not null)
            throw DomainException.InvalidValue(SheetVersionField);
    }

    /// <summary>
    /// The review of a sheet proposed: the step aimed and its sheet as read with the prompt, the version the reply answers
    /// (the one copied with the prompt when there is one, else the one read), whether the sheet read again changed since the
    /// copy, and what the reading of the sheet proposed keeps and leaves out.
    /// </summary>
    public static AssistantSheetNotesView View(AssistantNotesTarget target, JsonElement sheet, int? copied)
    {
        ArgumentNullException.ThrowIfNull(target);
        var reading = Read(sheet);
        return new AssistantSheetNotesView(target.StepId, target.StepCode, target.StepLabel, copied ?? target.Version, copied is { } version && version != target.Version,
            target.Status, target.Current, reading.Proposed, reading.Documents, reading.PainPoints, reading.Uncertainties, reading.DroppedLines, reading.DroppedFields);
    }

    /// <summary>
    /// Reads the sheet proposed (ADR 143, point 9): each text spaced where a `&lt;` would open a tag; a section of a type the
    /// form does not expect left out; the procedure line by line; then the simple sections together by the reader of a sheet
    /// entered, a section it refuses left out whatever the code and the reading taken again; the lists of texts.
    /// </summary>
    public static AssistantSheetReading Read(JsonElement sheet)
    {
        var dropped = new List<AssistantDroppedFieldView>();
        var fields = new Dictionary<string, SheetFieldValue?>(StringComparer.Ordinal);
        foreach (var key in SheetContentReader.Fields.Select(field => field.Key))
        {
            if (!sheet.TryGetProperty(key, out var value) || value.ValueKind == JsonValueKind.Null)
                continue;
            if (FieldOf(key, value) is { } read)
                fields[key] = read;
            else
                dropped.Add(new AssistantDroppedFieldView(key, ErrorCodes.InvalidValue));
        }
        var (procedure, lines) = Procedure(sheet, dropped);
        var content = Simple(fields, dropped);
        var proposed = new AssistantProposedSheetView(content.Actor, content.Purpose, content.Tools, content.Frequency, content.DurationMinutes, procedure,
            content.LeadTime, content.DurationMinMinutes, content.DurationMaxMinutes);
        return new AssistantSheetReading(proposed, Texts(sheet, DocumentsKey, dropped), Texts(sheet, PainPointsKey, dropped), Texts(sheet, UncertaintiesKey, dropped),
            lines, dropped);
    }

    /// <summary>A simple section as the reader of a sheet takes it: a text, a number, a lead time `{value, unit}`; null for a value of another type.</summary>
    private static SheetFieldValue? FieldOf(string key, JsonElement value)
    {
        if (TextKeys.Contains(key, StringComparer.Ordinal))
            return value.ValueKind == JsonValueKind.String ? new SheetFieldValue(Spaced(value.GetString()), null) : null;
        if (key == SheetContentReader.LeadTimeKey)
        {
            if (value.ValueKind != JsonValueKind.Object)
                return null;
            var number = NumberOf(value, ValueKey, out var numberRead);
            var unit = TextOf(value, UnitKey, out var unitRead);
            return numberRead && unitRead ? new SheetFieldValue(unit, number) : null;
        }
        return value.ValueKind == JsonValueKind.Number && value.TryGetDecimal(out var minutes) ? new SheetFieldValue(null, minutes) : null;
    }

    /// <summary>
    /// The procedure read line by line, each line alone, fifty kept at most: a line left out with its rank from 1 and its
    /// code, CHAMP_OBLIGATOIRE for a line without text (with or without a tool or a nature, checked before the reader, who
    /// would drop it silently or refuse it on its tool), the code of the refusal of the reader, VALEUR_INVALIDE past fifty.
    /// </summary>
    private static (List<ProcedureTask> Kept, List<AssistantDroppedLineView> Dropped) Procedure(JsonElement sheet, List<AssistantDroppedFieldView> fields)
    {
        var kept = new List<ProcedureTask>();
        var dropped = new List<AssistantDroppedLineView>();
        if (!sheet.TryGetProperty(SheetContentReader.ProcedureKey, out var list) || list.ValueKind == JsonValueKind.Null)
            return (kept, dropped);
        if (list.ValueKind != JsonValueKind.Array)
        {
            fields.Add(new AssistantDroppedFieldView(SheetContentReader.ProcedureKey, ErrorCodes.InvalidValue));
            return (kept, dropped);
        }
        var rank = 0;
        foreach (var item in list.EnumerateArray())
        {
            rank++;
            var code = LineCode(item, kept);
            if (code is not null)
                dropped.Add(new AssistantDroppedLineView(rank, code));
        }
        return (kept, dropped);
    }

    /// <summary>Reads one line of the procedure into the lines kept; the code of its refusal, or null when it is kept.</summary>
    private static string? LineCode(JsonElement item, List<ProcedureTask> kept)
    {
        if (item.ValueKind != JsonValueKind.Object)
            return ErrorCodes.InvalidValue;
        var text = TextOf(item, TextKey, out var textRead);
        var tool = TextOf(item, ToolKey, out var toolRead);
        var nature = TextOf(item, NatureKey, out var natureRead);
        if (!textRead || !toolRead || !natureRead)
            return ErrorCodes.InvalidValue;
        if (TextRules.Clean(text) is null)
            return ErrorCodes.RequiredField;
        IReadOnlyList<ProcedureTask> read;
        try
        {
            read = SheetContentReader.Read(new SheetInput(null, [new ProcedureLine(text, tool, nature)], null)).Procedure;
        }
        catch (DomainException refusal)
        {
            return refusal.Code;
        }
        if (read.Count > 0 && kept.Count >= SheetContentReader.ProcedureMax)
            return ErrorCodes.InvalidValue;
        kept.AddRange(read);
        return null;
    }

    /// <summary>
    /// The simple sections read together by the reader of a sheet entered: a refusal that names one of them, whatever its
    /// code, leaves it out, says it, and the reading is taken again without it.
    /// </summary>
    private static SheetContent Simple(Dictionary<string, SheetFieldValue?> fields, List<AssistantDroppedFieldView> dropped)
    {
        while (true)
        {
            try
            {
                return SheetContentReader.Read(new SheetInput(fields, null, null));
            }
            catch (DomainException refusal) when (refusal.Details.TryGetValue("field", out var named) && named is string field && fields.Remove(field))
            {
                dropped.Add(new AssistantDroppedFieldView(field, refusal.Code));
            }
        }
    }

    /// <summary>
    /// A list of texts of the reply (documents, pain points, uncertainties), shown to be entered in the sheet: each text
    /// spaced and cleaned, without its control characters but the line ends and tabs, cut at its bound, once each; an item
    /// that is not a text skipped; a value that is not a list left out and named.
    /// </summary>
    private static List<string> Texts(JsonElement sheet, string key, List<AssistantDroppedFieldView> dropped)
    {
        if (!sheet.TryGetProperty(key, out var list) || list.ValueKind == JsonValueKind.Null)
            return [];
        if (list.ValueKind != JsonValueKind.Array)
        {
            dropped.Add(new AssistantDroppedFieldView(key, ErrorCodes.InvalidValue));
            return [];
        }
        return list.EnumerateArray().Where(item => item.ValueKind == JsonValueKind.String).Select(item => Bounded(item.GetString()!)).OfType<string>()
            .Distinct(StringComparer.Ordinal).Take(ListMax).ToList();
    }

    private static string? Bounded(string text)
    {
        var kept = TextRules.Clean(new string(Spaced(text)!.Where(c => !char.IsControl(c) || c is '\n' or '\t').ToArray()));
        if (kept is null || kept.Length <= ListTextMax)
            return kept;
        // Never between the two halves of a character outside the basic plane.
        var end = char.IsHighSurrogate(kept[ListTextMax - 2]) ? ListTextMax - 2 : ListTextMax - 1;
        return string.Concat(kept.AsSpan(0, end), "…");
    }

    /// <summary>
    /// A text with each `&lt;` followed by an ASCII letter or by `!`, `/`, `?` spaced, so that it is never read as a tag:
    /// the one gesture of the bounded reading of the summaries (ADR 143, point 9), the line ends and the tabs kept.
    /// </summary>
    private static string? Spaced(string? text)
    {
        if (text is null)
            return null;
        var spaced = new StringBuilder(text.Length);
        for (var index = 0; index < text.Length; index++)
        {
            spaced.Append(text[index]);
            if (text[index] == '<' && index + 1 < text.Length && (char.IsAsciiLetter(text[index + 1]) || text[index + 1] is '!' or '/' or '?'))
                spaced.Append(' ');
        }
        return spaced.ToString();
    }

    /// <summary>A text of an object, spaced: null when absent or null; <paramref name="read"/> false for a value of another type.</summary>
    private static string? TextOf(JsonElement item, string name, out bool read)
    {
        read = true;
        if (!item.TryGetProperty(name, out var value) || value.ValueKind == JsonValueKind.Null)
            return null;
        read = value.ValueKind == JsonValueKind.String;
        return read ? Spaced(value.GetString()) : null;
    }

    /// <summary>A number of an object: null when absent or null; <paramref name="read"/> false for a value of another type.</summary>
    private static decimal? NumberOf(JsonElement item, string name, out bool read)
    {
        read = true;
        if (!item.TryGetProperty(name, out var value) || value.ValueKind == JsonValueKind.Null)
            return null;
        if (value.ValueKind == JsonValueKind.Number && value.TryGetDecimal(out var number))
            return number;
        read = false;
        return null;
    }
}
