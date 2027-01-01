// ContentEntries.cs
// sheets.json, documents.json and painpoints.json of the package (spec 7.2): what hangs on the exported steps, the numbers of the rules a sheet cites included (2.5).

using System.Globalization;
using System.Text;
using System.Text.Json.Nodes;
using Topogenia.Domain.Model;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Values;
using Topogenia.Interchange.Json;
using static Topogenia.Interchange.Packages.StructureEntries;

namespace Topogenia.Interchange.Packages;

/// <summary>
/// The sheets, documents and pain points of the exported steps (the dissolved step of an open frame included: its
/// remainder). A list without a natural key is ordered by its fields and, at last, by its canonical text, so that the
/// order never depends on the order in which the database gave the records. Without the rules (the description given to
/// the assistant, consigne 2.06), a sheet writes no number and each frozen version is rewritten without its numbers.
/// </summary>
internal static class ContentEntries
{
    public static JsonObject Sheets(ExportScope scope, People people, bool withoutRules)
    {
        var workspace = scope.Workspace;
        var sheets = workspace.All<StepSheet>()
            .Where(sheet => scope.HasStep(sheet.StepId))
            .OrderBy(sheet => scope.StepCode(sheet.StepId), StringComparer.Ordinal)
            .Select(sheet => (JsonNode)Sheet(scope, people, sheet, withoutRules));
        return new JsonObject { ["sheets"] = new JsonArray([.. sheets]) };
    }

    public static JsonObject Documents(ExportScope scope, People people)
    {
        var painPoints = PainPointCodes(scope);
        var documents = scope.Workspace.All<Document>()
            .Where(document => scope.HasStep(document.StepId))
            .Select(document => (JsonNode)Document(scope, people, painPoints, document));
        return new JsonObject { ["documents"] = new JsonArray([.. OrderedDocuments(documents)]) };
    }

    /// <summary>
    /// What places each document in the package, for the identifier local to the package it is given (format 2.6): its
    /// step, its direction, its creation and its name as it is written, without the dropped characters. Read here, in a
    /// file admitted to read a document (S-5.4-13).
    /// </summary>
    internal static IEnumerable<(Guid Id, string Place, string Tie)> DocumentPlaces(ExportScope scope)
    {
        var painPoints = scope.Workspace.All<PainPoint>().ToDictionary(painPoint => painPoint.Id, painPoint => painPoint.Code);
        var used = scope.Workspace.All<DocumentUse>().Where(use => scope.HasStep(use.StepId)).ToLookup(use => use.DocumentId, use => string.Join('=',
            scope.StepCode(use.StepId), use.WaitHours?.ToString(CultureInfo.InvariantCulture), use.PercentCompleteAccurate?.ToString(CultureInfo.InvariantCulture),
            use.PainPointId is { } painPoint ? painPoints.GetValueOrDefault(painPoint) : null, CanonicalJson.Date(use.CreatedAt),
            scope.Audit(use.CreatedBy, use.UpdatedAt, use.UpdatedBy)));
        return from document in scope.Workspace.All<Document>()
            let step = scope.StepCode(document.StepId)
            where step is not null
            select (document.Id,
                "document|" + step + "/" + Codes.Of(document.Direction) + "/" + CanonicalJson.Date(document.CreatedAt) + "/" + TextRules.Clean(document.Name),
                string.Join('|', Rest(document), scope.Audit(document.CreatedBy, document.UpdatedAt, document.UpdatedBy),
                    string.Join(';', used[document.Id].Order(StringComparer.Ordinal)), scope.TranslationsMark(TranslationObject.Document, document.Id))
                    + ImagesTie(scope, document.Id));
    }

    /// <summary>
    /// The images that cite a document (format 2.7), at the end of what tells it apart; nothing at all without one, so
    /// that the identifiers of a project without a link are those the 3.6 wrote.
    /// </summary>
    private static string ImagesTie(ExportScope scope, Guid documentId) => scope.ImagesMark(documentId) is { Length: > 0 } images ? "|images:" + images : "";

    /// <summary>
    /// What tells apart two documents of the same place: the rest of what is written of each, its audit, its uses, then
    /// its translations whole (<see cref="DocumentPlaces"/>), so that no identifier of the base decides which one gets
    /// which identifier local to the package.
    /// </summary>
    private static string Rest(Document document) => string.Join("|", TextRules.Clean(document.Location),
        document.LocationType is { } type ? Codes.Of(type) : "", document.WaitHours?.ToString(CultureInfo.InvariantCulture), document.ShareConfirmed ? "1" : "0",
        document.Medium is { } medium ? Codes.Of(medium) : "", document.SourceLanguage);

    /// <summary>What orders the translations of an exported document: its step, its creation, its name as it is written; null when it is not exported.</summary>
    internal static string? DocumentOrder(ExportScope scope, Guid id) =>
        scope.Workspace.Find<Document>(Domain.Model.Document.KeyOf(id)) is { } document && scope.StepCode(document.StepId) is { } step
            ? step + "/" + CanonicalJson.Date(document.CreatedAt) + "/" + TextRules.Clean(document.Name)
            : null;

    /// <summary>
    /// The documents by step, then by creation, then by their canonical text, read on the written nodes (a creation date
    /// written in its fixed form orders as the instant): made again once the live texts are cleaned (constat P0-3C).
    /// </summary>
    private static IEnumerable<JsonNode> OrderedDocuments(IEnumerable<JsonNode> documents) => documents
        .OrderBy(node => (string?)node["step"], StringComparer.Ordinal)
        .ThenBy(node => (string?)node["createdAt"], StringComparer.Ordinal)
        .ThenBy(Text, StringComparer.Ordinal);

    /// <summary>The changes of status of a pain point by their date, then by their canonical text, read on the written nodes.</summary>
    private static IEnumerable<JsonNode> OrderedHistory(IEnumerable<JsonNode> history) => history
        .OrderBy(node => (string?)node["changedAt"], StringComparer.Ordinal)
        .ThenBy(Text, StringComparer.Ordinal);

    /// <summary>
    /// The orders made on texts, made again on a written entry whose live texts were cleaned (constat P0-3C): the documents
    /// of documents.json, the history of each pain point of painpoints.json; any other entry is ordered by codes only.
    /// </summary>
    public static void Reorder(string path, JsonObject entry)
    {
        ArgumentNullException.ThrowIfNull(entry);
        if (path == PackageFormat.Documents && entry["documents"] is JsonArray documents)
            Replace(documents, OrderedDocuments);
        else if (path == PackageFormat.Milestones)
            MilestoneEntries.Reorder(entry);
        else if (path == PackageFormat.PainPoints && entry["painPoints"] is JsonArray painPoints)
        {
            foreach (var history in painPoints.OfType<JsonObject>().Select(painPoint => painPoint["history"]).OfType<JsonArray>())
                Replace(history, OrderedHistory);
        }
        else
            NoteEntries.Reorder(path, entry);
    }

    /// <summary>
    /// The items that follow one another with the same <paramref name="place"/> put in the order of <paramref name="text"/>,
    /// then of their canonical text: the order an entry made on a text, made again where only that text decides.
    /// </summary>
    internal static void ReorderTies(JsonArray array, Func<JsonNode, string> place, Func<JsonNode, string?> text)
    {
        var items = array.OfType<JsonNode>().ToList();
        var ordered = new List<JsonNode>(items.Count);
        for (var start = 0; start < items.Count;)
        {
            var key = place(items[start]);
            var end = start + 1;
            while (end < items.Count && string.Equals(place(items[end]), key, StringComparison.Ordinal))
                end++;
            ordered.AddRange(items.GetRange(start, end - start).OrderBy(text, StringComparer.Ordinal).ThenBy(Text, StringComparer.Ordinal));
            start = end;
        }
        array.Clear();
        foreach (var item in ordered)
            array.Add(item);
    }

    private static void Replace(JsonArray array, Func<IEnumerable<JsonNode>, IEnumerable<JsonNode>> order)
    {
        var items = order([.. array.OfType<JsonNode>()]).ToList();
        array.Clear();
        foreach (var item in items)
            array.Add(item);
    }

    public static JsonObject PainPoints(ExportScope scope, People people)
    {
        var workspace = scope.Workspace;
        var painPoints = workspace.All<PainPoint>()
            .Where(painPoint => painPoint.StepId is null || scope.HasStep(painPoint.StepId))
            .OrderBy(painPoint => painPoint.Code, StringComparer.Ordinal)
            .Select(painPoint => (JsonNode)PainPoint(scope, people, painPoint));
        return new JsonObject { ["painPoints"] = new JsonArray([.. painPoints]) };
    }

    /// <summary>The codes of the exported pain points, named by the uses of the documents.</summary>
    private static IReadOnlyDictionary<Guid, string> PainPointCodes(ExportScope scope) =>
        scope.Workspace.All<PainPoint>()
            .Where(painPoint => painPoint.StepId is null || scope.HasStep(painPoint.StepId))
            .ToDictionary(painPoint => painPoint.Id, painPoint => painPoint.Code);

    private static JsonObject Sheet(ExportScope scope, People people, StepSheet sheet, bool withoutRules)
    {
        var workspace = scope.Workspace;
        var node = new JsonObject
        {
            ["step"] = scope.StepCode(sheet.StepId),
            ["status"] = Codes.Of(sheet.Status),
            ["sourceLanguage"] = sheet.SourceLanguage,
        };
        Optional(node, "actor", sheet.Actor);
        Optional(node, "purpose", sheet.Purpose);
        Optional(node, "tools", sheet.Tools);
        if (sheet.Frequency is { } frequency)
            node["frequency"] = Codes.Of(frequency);
        Optional(node, "durationMinutes", sheet.DurationMinutes);
        // The shortest and the longest duration of the draft (2.3, Makigami M5).
        Optional(node, "durationMinMinutes", sheet.DurationMinMinutes);
        Optional(node, "durationMaxMinutes", sheet.DurationMaxMinutes);
        WriteLeadTime(node, sheet.LeadTime, sheet.LeadTimeUnit);
        Optional(node, "freeText", sheet.FreeText);
        Optional(node, "clarificationRequest", sheet.ClarificationRequest);
        // The numbers of the rules the draft cites, in their order (2.5); none written when it cites none.
        if (!withoutRules && sheet.RuleIds is not null)
            node[RulesKey] = new JsonArray([.. RuleIdList.Split(sheet.RuleIds).Select(id => (JsonNode?)JsonValue.Create(id))]);
        people.WriteAudit(node, sheet.CreatedAt, sheet.CreatedBy, sheet.UpdatedAt, sheet.UpdatedBy);
        var procedure = workspace.All<SheetOperation>().Where(task => task.SheetId == sheet.Id).OrderBy(task => task.Position).Select(task =>
        {
            var item = new JsonObject();
            // The identifier of the operation, local to the package (format 2.6): only when a translation names it.
            if (scope.IsNamed(task.Id))
                item["id"] = scope.LocalId(task.Id);
            item["position"] = task.Position;
            item["text"] = task.Text;
            Optional(item, "tool", task.Tool);
            if (task.Nature is { } nature)
                item["nature"] = Codes.Of(nature);
            return (JsonNode)item;
        });
        node["procedure"] = new JsonArray([.. procedure]);
        var versions = workspace.All<StepSheetVersion>().Where(version => version.SheetId == sheet.Id).OrderBy(version => version.VersionNumber).Select(version =>
        {
            var item = new JsonObject
            {
                ["number"] = version.VersionNumber,
                ["content"] = withoutRules ? SheetJson.WithoutRules(version.ContentJson) : version.ContentJson,
                ["validatedAt"] = CanonicalJson.Date(version.ValidatedAt),
            };
            if (version.Frequency is { } validated)
                item["frequency"] = Codes.Of(validated);
            Optional(item, "durationMinutes", version.DurationMinutes);
            WriteLeadTime(item, version.LeadTime, version.LeadTimeUnit);
            people.Write(item, "validatedBy", version.ValidatedBy);
            Deposit(scope, sheet, version, item);
            return (JsonNode)item;
        });
        node["versions"] = new JsonArray([.. versions]);
        return node;
    }

    /// <summary>
    /// What the format 2.6 adds to a validated version (lot 13, cadrage 2.6): its language when it is not the one of its
    /// sheet today, and the translations deposited for it, by field, by rank of the operation in its frozen procedure,
    /// then by language. An export the version 3.5 reads writes neither and counts the translations.
    /// </summary>
    private static void Deposit(ExportScope scope, StepSheet sheet, StepSheetVersion version, JsonObject item)
    {
        var deposited = scope.DepositOf(version.Id)
            .OrderBy(line => line.Field).ThenBy(line => line.OperationRank).ThenBy(line => line.Language, StringComparer.Ordinal).ToList();
        if (scope.Compatible)
        {
            scope.Leave(left => left with { Translations = left.Translations + deposited.Count });
            return;
        }
        if (!string.Equals(version.SourceLanguage, sheet.SourceLanguage, StringComparison.Ordinal))
        {
            item[VersionLanguageKey] = version.SourceLanguage;
            scope.Mark26();
        }
        if (deposited.Count == 0)
            return;
        scope.Mark26();
        item[DepositKey] = new JsonArray([.. deposited.Select(line =>
        {
            var node = new JsonObject { ["field"] = Codes.Of(line.Field) };
            if (line.OperationRank != StepSheetVersionTranslation.NoOperation)
                node["operationRank"] = line.OperationRank;
            node["language"] = line.Language;
            node["text"] = line.Text;
            node["source"] = Codes.Of(line.Source);
            if (line.Stale)
                node["stale"] = true;
            return (JsonNode)node;
        })]);
    }

    /// <summary>The key of the language of a validated version (format 2.6), absent when it is the one of its sheet.</summary>
    public const string VersionLanguageKey = "sourceLanguage";

    /// <summary>The key of the translations deposited for a validated version (format 2.6).</summary>
    public const string DepositKey = "translations";

    private static JsonObject Document(ExportScope scope, People people, IReadOnlyDictionary<Guid, string> painPoints, Document document)
    {
        var node = new JsonObject();
        // The identifier of the document, local to the package (format 2.6): only when a translation names it, or the
        // header of an attachment cites it (format 2.7).
        if (scope.IsNamed(document.Id))
            node["id"] = scope.LocalId(document.Id);
        node["step"] = scope.StepCode(document.StepId);
        node["direction"] = Codes.Of(document.Direction);
        node["name"] = document.Name;
        node["shareConfirmed"] = document.ShareConfirmed;
        node["sourceLanguage"] = document.SourceLanguage;
        Optional(node, "location", document.Location);
        if (document.LocationType is { } type)
            node["locationType"] = Codes.Of(type);
        Optional(node, "waitHours", document.WaitHours);
        if (document.Medium is { } medium)
            node["medium"] = Codes.Of(medium);
        people.WriteAudit(node, document.CreatedAt, document.CreatedBy, document.UpdatedAt, document.UpdatedBy);
        var uses = scope.Workspace.All<DocumentUse>()
            .Where(use => use.DocumentId == document.Id && scope.HasStep(use.StepId))
            .Select(use =>
            {
                var item = new JsonObject { ["step"] = scope.StepCode(use.StepId) };
                Optional(item, "waitHours", use.WaitHours);
                if (use.PercentCompleteAccurate is { } percent)
                    item["percentCompleteAccurate"] = percent;
                Optional(item, "painPoint", use.PainPointId is { } id ? painPoints.GetValueOrDefault(id) : null);
                people.WriteAudit(item, use.CreatedAt, use.CreatedBy, use.UpdatedAt, use.UpdatedBy);
                return item;
            })
            .OrderBy(item => (string?)item["step"], StringComparer.Ordinal);
        node["uses"] = new JsonArray([.. uses.Select(item => (JsonNode)item)]);
        return node;
    }

    private static JsonObject PainPoint(ExportScope scope, People people, PainPoint painPoint)
    {
        var node = new JsonObject
        {
            ["code"] = painPoint.Code,
            ["description"] = painPoint.Description,
            ["sourceLanguage"] = painPoint.SourceLanguage,
            ["status"] = Codes.Of(painPoint.Status),
        };
        Optional(node, "step", scope.StepCode(painPoint.StepId));
        Optional(node, "lostHoursPerMonth", painPoint.LostHoursPerMonth);
        // The action plan (2.3, Makigami M7): the due date as a day, `yyyy-MM-dd`.
        Optional(node, "action", painPoint.Action);
        Optional(node, "owner", painPoint.Owner);
        Optional(node, "dueDate", painPoint.DueDate?.ToString("yyyy'-'MM'-'dd", System.Globalization.CultureInfo.InvariantCulture));
        people.WriteAudit(node, painPoint.CreatedAt, painPoint.CreatedBy, painPoint.UpdatedAt, painPoint.UpdatedBy);
        var history = scope.Workspace.All<PainPointStatusChange>()
            .Where(change => change.PainPointId == painPoint.Id)
            .Select(change =>
            {
                var item = new JsonObject { ["statusAfter"] = Codes.Of(change.StatusAfter), ["changedAt"] = CanonicalJson.Date(change.ChangedAt) };
                if (change.StatusBefore is { } before)
                    item["statusBefore"] = Codes.Of(before);
                Optional(item, "comment", change.Comment);
                people.Write(item, "changedBy", change.ChangedBy);
                return (JsonNode)item;
            });
        node["history"] = new JsonArray([.. OrderedHistory(history)]);
        return node;
    }

    /// <summary>The key of the numbers of the rules a sheet cites, in sheets.json (2.5).</summary>
    public const string RulesKey = "rules";

    /// <summary>
    /// Whether the written sheets.json holds a number of a rule (2.5): on a draft, or in the frozen content of a validated
    /// version, whose numbers <see cref="SheetJson.TryThaw"/> reads (format 4, rule 2): a 3.4 refuses that key.
    /// </summary>
    public static bool CarriesRules(byte[] sheets)
    {
        ArgumentNullException.ThrowIfNull(sheets);
        if (JsonNode.Parse(sheets) is not { } root || root["sheets"] is not JsonArray list)
            return false;
        return list.OfType<JsonObject>().Any(sheet => sheet.ContainsKey(RulesKey) || (sheet["versions"] is JsonArray versions
            && versions.OfType<JsonObject>().Any(version => version["content"]?.GetValue<string>() is { } content
                && SheetJson.TryThaw(content) is { Content.RuleIds.Count: > 0 })));
    }

    /// <summary>The lead time of a sheet or of a version (format 2.1, spec 14.7): <c>{ "value", "unit" }</c>, when present.</summary>
    private static void WriteLeadTime(JsonObject node, decimal? value, LeadTimeUnit? unit)
    {
        if (value is { } number && unit is { } code)
            node["leadTime"] = new JsonObject { ["value"] = CanonicalJson.Number(number), ["unit"] = Codes.Of(code) };
    }

    /// <summary>
    /// Whether the written sheets.json holds the shortest or the longest duration of a sheet (Makigami M5), on a draft or in
    /// the frozen content of a version, which only the format 2.3 holds: the version 3.0 would freeze the content again
    /// without them and refuse it.
    /// </summary>
    public static bool CarriesDurationBounds(byte[] sheets)
    {
        ArgumentNullException.ThrowIfNull(sheets);
        if (JsonNode.Parse(sheets) is not { } root)
            return false;
        if (HasKey(root, "durationMinMinutes") || HasKey(root, "durationMaxMinutes"))
            return true;
        return root["sheets"] is JsonArray list && list.OfType<JsonObject>().Any(sheet => sheet["versions"] is JsonArray versions
            && versions.OfType<JsonObject>().Any(version => version["content"]?.GetValue<string>() is { } content
                && (content.Contains("\"duration_min_minutes\"", StringComparison.Ordinal) || content.Contains("\"duration_max_minutes\"", StringComparison.Ordinal))));
    }

    /// <summary>Whether the written painpoints.json holds the action plan of a pain point (Makigami M7), which only the format 2.3 holds.</summary>
    public static bool CarriesActionPlans(byte[] painPoints)
    {
        ArgumentNullException.ThrowIfNull(painPoints);
        return JsonNode.Parse(painPoints) is { } root && (HasKey(root, "action") || HasKey(root, "owner") || HasKey(root, "dueDate"));
    }

    /// <summary>
    /// An address of a document given back by the rule of an address once the dropped characters are taken out (constat
    /// P0-3A): null when nothing is left, ADRESSE_INVALIDE on the field when what is left is no address (two backslashes
    /// alone). It lives in this file, which reads the documents, so that the address is read in one place.
    /// </summary>
    internal static string? CleanedLocation(string text, string field) => DocumentLocation.Parse(text, field)?.Address;

    /// <summary>The canonical text of a node, the last key of an order without a natural key.</summary>
    internal static string Text(JsonNode node) => Encoding.UTF8.GetString(CanonicalJson.Write(node));
}
