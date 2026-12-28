// PmapWriter.cs
// Writing of a .pmap document in the oldest version that holds it (1.2 to 1.7): readable JSON in the order of the format, the optional properties only when they say something, every live text through the rule of removal, the strings by the table of the format.

using System.Globalization;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using Topogenia.Application.Exchange;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Values;

namespace Topogenia.Interchange.Pmap;

/// <summary>
/// Writes a `.pmap` document (ADR 054) as the 1.x did: two-space indentation, LF line ends and a final LF, UTF-8, the
/// accents and apostrophes as they are (only the characters the table of the format names are escaped: the file is
/// downloaded, never put in a page), the properties in the order of the format (a person or an AI reads it), an optional
/// property only when it carries something (no default value, no empty list). Every live text goes through the rule of
/// removal of the entered texts before anything is written (ADR 128, point 1), the strings are then written again by the
/// table of the format (<see cref="CanonicalText.Normalize"/>, ADR 124), and a file that its reading would refuse for its
/// size is never written (FICHIER_TROP_GROS, the bound of <see cref="OpenPmapCommand.Bounded"/>).
/// </summary>
public static partial class PmapWriter
{
    private static readonly JsonWriterOptions Options = new()
    {
        Indented = true,
        IndentSize = 2,
        NewLine = "\n",
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };

    public static string Write(PmapDocument document, string generatedBy, DateTime generatedAt)
    {
        ArgumentNullException.ThrowIfNull(document);
        document = Live(document);
        // The identifier of an operation is written in a 1.7 only: alone it never raises the version (lot 13 cadrage 5.2).
        if (!PmapAdditions.In(document))
            document = PmapAdditions.Without(document);
        using var stream = new MemoryStream();
        using (var writer = new Utf8JsonWriter(stream, Options))
        {
            writer.WriteStartObject();
            Text(writer, "format", PmapFormat.Name);
            Text(writer, "version", VersionOf(document));
            Text(writer, "generated_by", generatedBy);
            Text(writer, "generated_at", DateTime.SpecifyKind(generatedAt, DateTimeKind.Utc).ToString("yyyy'-'MM'-'dd'T'HH':'mm':'ss'Z'", CultureInfo.InvariantCulture));
            Project(writer, document.Project);
            RuleSet(writer, document.Rules);
            writer.WritePropertyName("map");
            Map(writer, document.Map);
            if (document.Uncertainties.Count > 0)
            {
                writer.WriteStartArray("uncertainties");
                foreach (var text in document.Uncertainties)
                    Value(writer, text);
                writer.WriteEndArray();
            }
            writer.WriteEndObject();
        }
        // The strings by the table of the format whatever the engine, then the bound of the reading: no file is written that
        // the application would refuse to open again.
        return OpenPmapCommand.Bounded(CanonicalText.Normalize(Encoding.UTF8.GetString(stream.ToArray()) + "\n"));
    }

    private static void Project(Utf8JsonWriter writer, PmapProject project)
    {
        writer.WriteStartObject("project");
        Optional(writer, "code", project.Code);
        Text(writer, "name", project.Name);
        Text(writer, "language", project.Language);
        Optional(writer, "description", project.Description);
        Optional(writer, "workday_hours", project.WorkdayHours);
        Optional(writer, "fte_hours_per_month", project.FteHoursPerMonth);
        Optional(writer, "glossary", project.Glossary);
        Translations(writer, project.Translations);
        Translations(writer, "description_translations", project.DescriptionTranslations);
        ToolTranslations(writer, project.ToolTranslations);
        writer.WriteEndObject();
    }

    /// <summary>The comment of presentation of a step or a flow (1.5): its original when it has one, its other lines as translations.</summary>
    private static void Comment(Utf8JsonWriter writer, PmapComment? comment)
    {
        if (comment is null)
            return;
        writer.WriteStartObject("comment");
        Optional(writer, "text", comment.Text);
        Translations(writer, comment.Translations);
        writer.WriteEndObject();
    }

    private static void Map(Utf8JsonWriter writer, PmapMap map)
    {
        writer.WriteStartObject();
        writer.WriteStartArray("lanes");
        foreach (var lane in map.Lanes)
        {
            writer.WriteStartObject();
            Text(writer, "id", lane.Id);
            Text(writer, "name", lane.Name);
            Text(writer, "type", lane.Type);
            Optional(writer, "color", lane.Color);
            if (lane.Headcount is { } headcount)
                writer.WriteNumber("headcount", headcount);
            Translations(writer, lane.Translations);
            Mark(writer, lane.NeedsReview);
            writer.WriteEndObject();
        }
        writer.WriteEndArray();
        writer.WriteStartArray("steps");
        foreach (var step in map.Steps)
            Step(writer, step);
        writer.WriteEndArray();
        writer.WriteStartArray("flows");
        foreach (var flow in map.Flows)
        {
            writer.WriteStartObject();
            Text(writer, "source", flow.Source);
            Text(writer, "target", flow.Target);
            Optional(writer, "label", flow.Label);
            Optional(writer, "share", flow.Share);
            Route(writer, flow.Route);
            Translations(writer, flow.Translations);
            Comment(writer, flow.Comment);
            Mark(writer, flow.NeedsReview);
            Notes(writer, flow.Notes);
            writer.WriteEndObject();
        }
        writer.WriteEndArray();
        if (map.Summary is { } summary)
        {
            writer.WriteStartObject("summary");
            Text(writer, "text", summary.Text);
            Translations(writer, summary.Translations);
            writer.WriteEndObject();
        }
        Notes(writer, map.Notes);
        writer.WriteEndObject();
    }

    private static void Step(Utf8JsonWriter writer, PmapStep step)
    {
        writer.WriteStartObject();
        Text(writer, "id", step.Id);
        Text(writer, "lane", step.Lane);
        Text(writer, "label", step.Label);
        Text(writer, "type", step.Type);
        if (step.Column is { } column)
            writer.WriteNumber("column", column);
        if (step.Row > 0)
            writer.WriteNumber("row", step.Row);
        if (step.Automation != Codes.Of(AutomationStatus.Manual))
            Text(writer, "automation", step.Automation);
        Optional(writer, "value_class", step.ValueClass);
        if (step.Volume is { } volume)
        {
            writer.WriteStartObject("volume");
            writer.WriteNumber("quantity", volume.Quantity);
            Text(writer, "period", volume.Period);
            writer.WriteEndObject();
        }
        if (step.Raci.Count > 0)
        {
            writer.WriteStartObject("raci");
            foreach (var (lane, role) in step.Raci)
                Text(writer, lane, role);
            writer.WriteEndObject();
        }
        if (step.SubMap is not null)
        {
            writer.WritePropertyName("sub_map");
            Map(writer, step.SubMap);
        }
        Translations(writer, step.Translations);
        Comment(writer, step.Comment);
        if (step.Sheet is not null)
            Sheet(writer, step.Sheet);
        Mark(writer, step.NeedsReview);
        Notes(writer, step.Notes);
        writer.WriteEndObject();
    }

    private static void Sheet(Utf8JsonWriter writer, PmapSheet sheet)
    {
        writer.WriteStartObject("sheet");
        Optional(writer, "actor", sheet.Actor);
        Optional(writer, "purpose", sheet.Purpose);
        Optional(writer, "tools", sheet.Tools);
        Optional(writer, "frequency", sheet.Frequency);
        Optional(writer, "duration_minutes", sheet.DurationMinutes);
        Optional(writer, "duration_min_minutes", sheet.DurationMinMinutes);
        Optional(writer, "duration_max_minutes", sheet.DurationMaxMinutes);
        if (sheet.LeadTime is { } lead)
        {
            writer.WriteStartObject("lead_time");
            writer.WriteNumber("value", lead.Value);
            Text(writer, "unit", lead.Unit);
            writer.WriteEndObject();
        }
        if (sheet.Procedure.Count > 0)
        {
            writer.WriteStartArray("procedure");
            foreach (var task in sheet.Procedure)
            {
                writer.WriteStartObject();
                Optional(writer, "id", task.Id);
                Text(writer, "text", task.Text);
                Optional(writer, "tool", task.Tool);
                Optional(writer, "nature", task.Nature);
                Translations(writer, task.Translations);
                writer.WriteEndObject();
            }
            writer.WriteEndArray();
        }
        Optional(writer, "free_text", sheet.FreeText);
        Documents(writer, "outputs", sheet.Outputs);
        Documents(writer, "inputs", sheet.Inputs);
        if (sheet.Uses.Count > 0)
        {
            writer.WriteStartArray("uses");
            foreach (var use in sheet.Uses)
            {
                writer.WriteStartObject();
                Text(writer, "document", use.Document);
                Optional(writer, "wait_hours", use.WaitHours);
                if (use.PercentCompleteAccurate is { } percent)
                    writer.WriteNumber("percent_complete_accurate", percent);
                Optional(writer, "pain_point", use.PainPoint);
                Optional(writer, "pain_point_code", use.PainPointCode);
                Optional(writer, "pain_point_status", use.PainPointStatus);
                Optional(writer, "lost_hours_per_month", use.LostHoursPerMonth);
                Optional(writer, "action", use.Action);
                Optional(writer, "owner", use.Owner);
                Optional(writer, "due_date", use.DueDate?.ToString("yyyy'-'MM'-'dd", CultureInfo.InvariantCulture));
                Translations(writer, "pain_point_translations", use.PainPointTranslations);
                Translations(writer, "action_translations", use.ActionTranslations);
                writer.WriteEndObject();
            }
            writer.WriteEndArray();
        }
        SheetRules(writer, sheet);
        Translations(writer, "actor_translations", sheet.ActorTranslations);
        Translations(writer, "purpose_translations", sheet.PurposeTranslations);
        Translations(writer, "free_text_translations", sheet.FreeTextTranslations);
        writer.WriteEndObject();
    }

    private static void Documents(Utf8JsonWriter writer, string name, IReadOnlyList<PmapDocumentEntry> documents)
    {
        if (documents.Count == 0)
            return;
        writer.WriteStartArray(name);
        foreach (var document in documents)
        {
            writer.WriteStartObject();
            Optional(writer, "id", document.Id);
            Text(writer, "name", document.Name);
            Optional(writer, "location", document.Location);
            if (document.ShareConfirmed)
                writer.WriteBoolean("share_confirmed", true);
            Optional(writer, "wait_hours", document.WaitHours);
            Optional(writer, "medium", document.Medium);
            Translations(writer, document.Translations);
            writer.WriteEndObject();
        }
        writer.WriteEndArray();
    }

    private static void Translations(Utf8JsonWriter writer, IReadOnlyDictionary<string, string> translations) =>
        Translations(writer, "translations", translations);

    /// <summary>The translations of a text under their property, by language in the single order of the codes; nothing without any.</summary>
    private static void Translations(Utf8JsonWriter writer, string name, IReadOnlyDictionary<string, string> translations)
    {
        if (translations.Count == 0)
            return;
        writer.WriteStartObject(name);
        foreach (var (language, text) in translations.OrderBy(pair => pair.Key, StringComparer.Ordinal))
            Text(writer, language, text);
        writer.WriteEndObject();
    }

    /// <summary>The route chosen by the user (1.3, ADR 091): its parts that are set, nothing without any.</summary>
    private static void Route(Utf8JsonWriter writer, PmapRoute? route)
    {
        if (route is null || (route.From is null && route.To is null && route.Via is null))
            return;
        writer.WriteStartObject("route");
        Optional(writer, "from", route.From);
        Optional(writer, "to", route.To);
        if (route.Via is { } via)
        {
            writer.WriteStartObject("via");
            if (via.Aisle is { } aisle)
                writer.WriteNumber("aisle", aisle);
            if (via.Column is { } column)
                writer.WriteNumber("column", column);
            Optional(writer, "lane", via.Lane);
            if (via.Row is { } row)
                writer.WriteNumber("row", row);
            Optional(writer, "edge", via.Edge);
            writer.WriteEndObject();
        }
        writer.WriteEndObject();
    }

    /// <summary>
    /// The oldest version that holds what the document carries, so that an older application still opens it: 1.7 with a
    /// note, a mark « to check » or a translation of the 3.6 (<see cref="PmapAdditions.In"/>), 1.6 with a
    /// rule set or a number cited, 1.5 with an addition of a whole copy, 1.4 with a summary or a property of the Makigami,
    /// 1.3 with a route, 1.2 otherwise.
    /// </summary>
    private static string VersionOf(PmapDocument document) =>
        PmapAdditions.In(document) ? PmapFormat.Version
        : CarriesRules(document) ? PmapFormat.VersionWithoutNotes
        : CarriesExtras(document) ? PmapFormat.VersionWithoutRules
        : CarriesSummaries(document.Map) || CarriesMakigami(document.Map) ? PmapFormat.VersionWithoutExtras
        : CarriesRoutes(document.Map) ? PmapFormat.VersionWithoutSummaries : PmapFormat.VersionWithoutRoutes;

    /// <summary>True when the document carries an addition of a whole copy (1.5, ADR 105): a glossary, a comment, the code or the status of a pain point.</summary>
    private static bool CarriesExtras(PmapDocument document) => document.Project.Glossary is not null || CarriesExtras(document.Map);

    private static bool CarriesExtras(PmapMap map) =>
        map.Flows.Any(flow => flow.Comment is not null)
        || map.Steps.Any(step => step.Comment is not null
            || (step.Sheet is { } sheet && sheet.Uses.Any(use => use.PainPointCode is not null || use.PainPointStatus is not null))
            || (step.SubMap is { } subMap && CarriesExtras(subMap)));

    /// <summary>
    /// Whether a step or a document of the map or its sub-maps carries a value class or a medium (1.4, Makigami M1, M3), a
    /// sheet a bound of its duration or a use the action plan of its pain point (1.4, Makigami M5, M7).
    /// </summary>
    private static bool CarriesMakigami(PmapMap map) =>
        map.Steps.Any(step => step.ValueClass is not null
            || (step.Sheet is { } sheet && (sheet.Outputs.Concat(sheet.Inputs).Any(document => document.Medium is not null)
                || sheet.DurationMinMinutes is not null || sheet.DurationMaxMinutes is not null
                || sheet.Uses.Any(use => use.Action is not null || use.Owner is not null || use.DueDate is not null)))
            || (step.SubMap is { } subMap && CarriesMakigami(subMap)));

    /// <summary>True when a map of the document carries a summary (1.4, ADR 094).</summary>
    private static bool CarriesSummaries(PmapMap map) =>
        map.Summary is not null || map.Steps.Any(step => step.SubMap is { } subMap && CarriesSummaries(subMap));

    /// <summary>Whether a flow of a map or of one of its detailed maps carries a route chosen by the user: the version it needs (ADR 091).</summary>
    private static bool CarriesRoutes(PmapMap map) =>
        map.Flows.Any(flow => flow.Route is not null) || map.Steps.Any(step => step.SubMap is { } subMap && CarriesRoutes(subMap));

    private static void Optional(Utf8JsonWriter writer, string name, string? value)
    {
        if (value is not null)
            Text(writer, name, value);
    }

    /// <summary>A decimal without its trailing zeros (15 and not 15.00, whatever the scale an engine kept).</summary>
    private static void Optional(Utf8JsonWriter writer, string name, decimal? value)
    {
        if (value is { } number)
            writer.WriteNumber(name, decimal.Parse(number.ToString("0.############################", CultureInfo.InvariantCulture), CultureInfo.InvariantCulture));
    }

    /// <summary>
    /// The document with every live text through the rule of removal of the entered texts, in every version written (format
    /// 2.5, ADR 128 point 1): <see cref="TextRules.Optional"/> without a bound of length, which only takes characters out.
    /// A required text left empty refuses the writing (CHAMP_OBLIGATOIRE), a tag the removal reveals too
    /// (TEXTE_HTML_INTERDIT), an address is read again by <see cref="DocumentLocation.Parse"/> (ADRESSE_INVALIDE), each
    /// refusal naming its field as the domain names it (`step.label`); an optional text left empty is left out. The codes,
    /// the identifiers, the languages and the texts of a rule are not live texts and are not touched. A refused address
    /// names every document whose address is refused, by its name and the code of its step (audit CYB-02, lot 14 K5).
    /// </summary>
    private static PmapDocument Live(PmapDocument document)
    {
        try
        {
            return Cleaned(document);
        }
        catch (DomainException refusal) when (refusal.Code == ErrorCodes.InvalidAddress)
        {
            throw RefusedDocuments.With(refusal, [.. RefusedIn(document.Map)]);
        }
    }

    private static PmapDocument Cleaned(PmapDocument document) => document with
    {
        Project = document.Project with
        {
            Name = Required(document.Project.Name, "project.name"),
            Description = Optional(document.Project.Description, "project.description"),
            Glossary = Optional(document.Project.Glossary, "project.translationGlossary"),
            Translations = Live(document.Project.Translations),
            DescriptionTranslations = Live(document.Project.DescriptionTranslations),
            ToolTranslations = [.. document.Project.ToolTranslations.Select(tool => new PmapToolName(Required(tool.Name, "tool.name"), Live(tool.Translations)))],
        },
        Map = Live(document.Map),
        Uncertainties = [.. document.Uncertainties.Select(text => Optional(text, "uncertainties")).OfType<string>()],
    };

    private static PmapMap Live(PmapMap map) => map with
    {
        Lanes = [.. map.Lanes.Select(lane => lane with { Name = Required(lane.Name, "lane.name"), Translations = Live(lane.Translations) })],
        Steps = [.. map.Steps.Select(Live)],
        Flows = [.. map.Flows.Select(flow => flow with
        {
            Label = Optional(flow.Label, "flow.label"), Translations = Live(flow.Translations), Comment = Live(flow.Comment), Notes = Live(flow.Notes),
        })],
        Notes = Live(map.Notes),
        Summary = map.Summary is { } summary ? new PmapSummary(Required(summary.Text, "map.summary.text"), Live(summary.Translations)) : null,
    };

    private static PmapStep Live(PmapStep step) => step with
    {
        Label = Required(step.Label, "step.label"),
        Translations = Live(step.Translations),
        Comment = Live(step.Comment),
        Notes = Live(step.Notes),
        SubMap = step.SubMap is { } subMap ? Live(subMap) : null,
        Sheet = step.Sheet is { } sheet ? Live(sheet) : null,
    };

    private static PmapSheet Live(PmapSheet sheet) => sheet with
    {
        Actor = Optional(sheet.Actor, "sheet.actor"),
        Purpose = Optional(sheet.Purpose, "sheet.purpose"),
        Tools = Optional(sheet.Tools, "sheet.tools"),
        FreeText = Optional(sheet.FreeText, "sheet.freeText"),
        Procedure = [.. sheet.Procedure.Select(task => task with
        {
            Text = Required(task.Text, "sheet.procedure.text"), Tool = Optional(task.Tool, "sheet.procedure.tool"), Translations = Live(task.Translations),
        })],
        ActorTranslations = Live(sheet.ActorTranslations),
        PurposeTranslations = Live(sheet.PurposeTranslations),
        FreeTextTranslations = Live(sheet.FreeTextTranslations),
        Outputs = [.. sheet.Outputs.Select(Live)],
        Inputs = [.. sheet.Inputs.Select(Live)],
        Uses = [.. sheet.Uses.Select(use => use with
        {
            PainPoint = use.PainPoint is null ? null : Required(use.PainPoint, "painPoint.description"),
            Action = Optional(use.Action, "painPoint.action"),
            Owner = Optional(use.Owner, "painPoint.owner"),
            PainPointCode = Optional(use.PainPointCode, "painPoint.code"),
            PainPointTranslations = Live(use.PainPointTranslations),
            ActionTranslations = Live(use.ActionTranslations),
        })],
    };

    /// <summary>A document of a sheet: its name, and its address read again once cleaned, as a link is read.</summary>
    private static PmapDocumentEntry Live(PmapDocumentEntry document) => document with
    {
        Name = Required(document.Name, "document.name"),
        Location = Location(document.Location),
        Translations = Live(document.Translations),
    };

    /// <summary>An address read again once cleaned, as a link is read (ADRESSE_INVALIDE on <c>document.location</c>).</summary>
    private static string? Location(string? location) => DocumentLocation.Parse(Optional(location, "document.location"), "document.location")?.Address;

    /// <summary>
    /// The documents of a map and of its sub-maps whose address the writing refuses, in the order of the map, each by its
    /// name and the identifier of its step, which is the code of the step in a project.
    /// </summary>
    private static IEnumerable<IReadOnlyDictionary<string, object?>> RefusedIn(PmapMap map) => map.Steps.SelectMany(step =>
        (step.Sheet is { } sheet ? sheet.Outputs.Concat(sheet.Inputs).Where(IsRefused).Select(entry => RefusedDocuments.Named(entry.Name, step.Id)) : [])
        .Concat(step.SubMap is { } subMap ? RefusedIn(subMap) : []));

    /// <summary>Whether the address of the document is refused by the rule of the writing, any other refusal of its text left to that writing.</summary>
    private static bool IsRefused(PmapDocumentEntry document)
    {
        try
        {
            _ = Location(document.Location);
            return false;
        }
        catch (DomainException refusal)
        {
            return refusal.Code == ErrorCodes.InvalidAddress;
        }
    }

    /// <summary>A comment of presentation (1.5): its lines cleaned; none when nothing is left.</summary>
    private static PmapComment? Live(PmapComment? comment)
    {
        if (comment is null)
            return null;
        var cleaned = new PmapComment(Optional(comment.Text, "comment.text"), Live(comment.Translations));
        return cleaned.Text is null && cleaned.Translations.Count == 0 ? null : cleaned;
    }

    /// <summary>The translations of an object, each cleaned; one left empty is left out.</summary>
    private static Dictionary<string, string> Live(IReadOnlyDictionary<string, string> translations)
    {
        var kept = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var (language, text) in translations)
        {
            if (Optional(text, "translation.text") is { } cleaned)
                kept[language] = cleaned;
        }
        return kept;
    }

    private static string Required(string text, string field) => TextRules.Required(text, field, int.MaxValue);

    private static string? Optional(string? text, string field) => TextRules.Optional(text, field, int.MaxValue);

    /// <summary>A string written after its check: a surrogate without its pair, in a name or in a value, is never written (ADR 124, point 5).</summary>
    private static void Text(Utf8JsonWriter writer, string name, string value) => writer.WriteString(Whole(name), Whole(value));

    private static void Value(Utf8JsonWriter writer, string value) => writer.WriteStringValue(Whole(value));

    private static string Whole(string text) =>
        CanonicalText.HoldsLoneSurrogate(text) ? throw new ArgumentException("A string of the document holds a surrogate without its pair.", nameof(text)) : text;
}
