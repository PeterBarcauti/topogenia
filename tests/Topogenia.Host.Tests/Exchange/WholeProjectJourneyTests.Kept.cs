// WholeProjectJourneyTests.Kept.cs
// What each link of the journey of a whole project leaves out by a written rule (lot 13), applied to what is expected of it, and the comparison of two projects.

using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Topogenia.Host.Tests.Exchange;

public sealed partial class WholeProjectJourneyTests
{
    /// <summary>The one who imports, opens and duplicates here: the author of what comes without its people.</summary>
    private const string Importer = "TEST/admin";

    private static List<string> Rewritten(IEnumerable<string> replies, Func<string, JsonNode?, JsonNode?> given) => [.. replies.Select(reply => Rewritten(reply, given))];

    private static bool Says(JsonNode? value, string text) => value is JsonValue && value.GetValueKind() == System.Text.Json.JsonValueKind.String && value.GetValue<string>() == text;

    /// <summary>
    /// What a package without the people and the frozen content of a milestone leave out (docs/format-topogenia.md, 5): the
    /// members, the one who holds a lane, the one a step is given to, and every author. The importer becomes the only
    /// member and the author of every creation; nobody has changed anything yet. The dates stay.
    /// </summary>
    private static Seen WithoutPeople(Seen seen)
    {
        return seen with
        {
            Settings = Rewritten(seen.Settings, Unnamed), Maps = Rewritten(seen.Maps, Unnamed), Sheets = Rewritten(seen.Sheets, Unnamed),
            Authors = [.. seen.Authors.Select(line => line.Split('|')).Where(line => line[1] != "changed").Select(line => $"{line[0]}|{line[1]}|{Importer}")],
        };

        static JsonNode? Unnamed(string name, JsonNode? value) => name switch
        {
            "actor_user_id" or "assignee_user_id" or "responsible" => null,
            "validated_by" when value is not null => Importer,
            "members" when value is JsonObject member && !Says(member["user_id"], Importer) => LeftOut,
            _ => value,
        };
    }

    /// <summary>
    /// What a project given another name keeps the same: everything but that name and its translations, on its settings, on
    /// its root map, at the head of the trail of every map, in the workbook, and in the count of the texts translated.
    /// </summary>
    private static Seen WithoutName(Seen seen)
    {
        var languages = JsonNode.Parse(seen.Settings[0])!["name_translations"]!.AsObject().Select(pair => pair.Key).ToList();
        return seen with
        {
            Settings = [Rewritten(seen.Settings[0], (name, value) => name is "name" or "name_translations" ? LeftOut : value), .. seen.Settings.Skip(1)],
            Maps = [.. seen.Maps.Select(Unnamed)],
            Texts = [.. seen.Texts.Where(text => JsonNode.Parse(text) is var line && !(Says(line!["type"], "project") && Says(line["field"], "name")))],
            Dates = [.. seen.Dates.Where(line => !OfName(line))],
            Authors = [.. seen.Authors.Where(line => !OfName(line))],
        };

        static bool OfName(string line) => line.StartsWith("Name in ", StringComparison.Ordinal) && line.Contains(" of the project|", StringComparison.Ordinal);

        string Unnamed(string map)
        {
            var shown = JsonNode.Parse(map)!.AsObject();
            var trail = shown["breadcrumb"]![0]!.AsObject();
            foreach (var bearer in Says(shown["id"], "root map") ? [shown, trail] : new[] { trail })
            {
                bearer.Remove("name");
                bearer.Remove("translations");
            }
            var written = shown["languages"]!["written"]!;
            foreach (var language in languages)
                written[language] = written[language]!.GetValue<int>() - 1;
            return shown.ToJsonString(Readable);
        }
    }

    [GeneratedRegex("^CODE-E[0-9]+$")]
    private static partial Regex StepCode();

    /// <summary>
    /// What a file .pmap opened again keeps (docs/format-pmap.md): every text in its three languages, the language of the
    /// project first whatever the one it was written in (14.7), so that a text is compared here by its three words. Left
    /// out: the photos and the source of a translation (14.2), the validated versions, each sheet opening as a draft (8),
    /// the voices (ADR 103, point 8), the dates and the authors, the numbers of the steps, given again in reading order (3).
    /// </summary>
    private static Seen AsFile(Seen seen)
    {
        var words = new Dictionary<string, string>(StringComparer.Ordinal);
        var texts = new List<string>();
        foreach (var text in seen.Texts.Select(text => JsonNode.Parse(text)!))
        {
            var said = text["translations"]!.AsObject().Select(pair => (Language: pair.Key, Text: pair.Value!.GetValue<string>()))
                .Append((Language: text["language"]!.GetValue<string>(), Text: text["original"]!.GetValue<string>())).OrderBy(word => word.Language, StringComparer.Ordinal).ToList();
            var three = string.Join(" / ", said.Select(word => $"{word.Language}: {word.Text}"));
            foreach (var (language, word) in said.Where(word => word.Language == "fr" || word.Text == text["original"]!.GetValue<string>()))
                words[word] = three;
            texts.Add($"{text["type"]}|{text["field"]}|{three}");
        }
        return new Seen([.. Rewritten(seen.Settings.Take(2), Opened), "[]"], Rewritten(seen.Maps, Opened), seen.Said, Rewritten(seen.Sheets, Opened), Ordered(texts), [],
            [.. seen.Notes.Select(note => note.Split('|')).Select(note => string.Join('|', [note[0], words[note[1]], .. note[3..]]))], [], seen.Marks, [], []);

        JsonNode? Opened(string name, JsonNode? value) => name switch
        {
            "translations" or "name_translations" or "source_language" or "language" or "pain_point_languages" or "written_at" or "validated" or "from_draft" or "is_draft" => LeftOut,
            // The translations of the documents and of the pain points as the views carry them: compared in the workbook, as every other one.
            "document_translations" or "pain_point_translations" => LeftOut,
            // The photos, and the witness « to review » of a translation: the languages of a note, the count of a project (14.2). The one of a summary is a yes or a no, and stays.
            "attachments" => LeftOut,
            "stale" when value is JsonArray or JsonObject => LeftOut,
            "code" when value is JsonValue && StepCode().IsMatch(value.GetValue<string>()) => LeftOut,
            "status" when Says(value, "validated") => "draft",
            // The value stream says which of its figures come from a draft: all of them now.
            "issues" when value is JsonObject issue && Says(issue["code"], "VALEUR_BROUILLON") => LeftOut,
            _ => value is JsonValue && value.GetValueKind() == System.Text.Json.JsonValueKind.String && words.TryGetValue(value.GetValue<string>(), out var three) ? three : value,
        };
    }

    /// <summary>
    /// What a duplication keeps: what a file does, without any sheet nor what a sheet brings, its documents, its pain
    /// points, its names of tools, the rules it cites and the figures drawn from it (AR-10).
    /// </summary>
    private static Seen AsDuplicate(Seen seen)
    {
        var file = AsFile(seen);
        return file with
        {
            Settings = [file.Settings[0], Rewritten(file.Settings[1], (name, value) => name is "steps" ? LeftOut : value), file.Settings[2]],
            Maps = Rewritten(file.Maps, (name, value) => name is "sheet" or "sheets" or "markers" or "documents" or "value_stream" ? LeftOut : value),
            Sheets = [],
            Texts = [.. file.Texts.Where(text => text.Split('|')[0] is "project" or "lane" or "step" or "flow" or "summary" or "note")],
        };
    }

    /// <summary>Two projects a person cannot tell apart, every difference reported at once.</summary>
    private static void AssertSame(Seen expected, Seen actual) => Assert.Multiple(
        () => Assert.Equal(expected.Settings, actual.Settings),
        () => Assert.Equal(expected.Maps, actual.Maps),
        () => Assert.Equal(expected.Said, actual.Said),
        () => Assert.Equal(expected.Sheets, actual.Sheets),
        () => Assert.Equal(expected.Texts, actual.Texts),
        () => Assert.Equal(expected.Versions, actual.Versions),
        () => Assert.Equal(expected.Notes, actual.Notes),
        () => Assert.Equal(expected.Photos, actual.Photos),
        () => Assert.Equal(expected.Marks, actual.Marks),
        () => Assert.Equal(expected.Dates, actual.Dates),
        () => Assert.Equal(expected.Authors, actual.Authors));
}
