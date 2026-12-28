// PmapToolNamesTests.cs
// The names of tools of a project through a .pmap (3.6, lot 13 cadrage 2.5, tasks 13.13 and 13.20): cut at the seven separators the core reads, brought into the project by the opening of its sheets, one witness « to review » counted once however many sheets and lines cite the tool; and the actor of an inserted sheet that follows its lane in the language of the file.

using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Pmap;
using static Topogenia.Interchange.Tests.Pmap.PmapBuildTests;
using static Topogenia.Interchange.Tests.Pmap.PmapReaderTests;
using static Topogenia.Interchange.Tests.Pmap.PmapRulesCopyTests;

namespace Topogenia.Interchange.Tests.Pmap;

public sealed class PmapToolNamesTests
{
    private static readonly DateTime At = new(2026, 12, 24, 9, 0, 0, DateTimeKind.Utc);

    private static readonly SheetViewer Facilitator = new(true, true);

    private static readonly PmapFiles Format = new();

    private static readonly PmapExtras NoExtras = new([], []);

    /// <summary>A sheet that cites two tools joined by the separator given, two lines of its procedure citing the first one.</summary>
    private static string File(string separator, string tools = "") => $$"""
        {
          "format": "topogenia", "version": "1.7", "project": { "name": "Relevés", "language": "fr"{{tools}} },
          "map": {
            "lanes": [ { "id": "c1", "name": "Atelier" } ],
            "steps": [ { "id": "e1", "lane": "c1", "label": "Mesurer", "sheet": {
              "purpose": "Relever les cotes.", "purpose_translations": { "en": "Take the dimensions." }, "tools": "Tableur{{separator}}Balance\u30FBMasse",
              "procedure": [ { "id": "o1", "text": "Noter la cote", "tool": "Tableur" }, { "id": "o2", "text": "Tracer la courbe", "tool": "tableur" } ] } } ],
            "flows": []
          }
        }
        """;

    private const string Translated = """
        , "tool_translations": [ { "name": "Tableur", "translations": { "en": "Spreadsheet" } }, { "name": "Balance\u30FBMasse", "translations": { "en": "Scale" } } ]
        """;

    private static ProjectWorkspace Opened(PmapProjectBuild built) =>
        new(built.Project.Id, [built.Project, .. built.Changes.Changes.Select(change => change.After!)]);

    private static IEnumerable<(string Name, string? English)> Tools(ProjectWorkspace workspace) => workspace.All<ProjectTool>().OrderBy(tool => tool.Name, StringComparer.Ordinal)
        .Select(tool => (tool.Name, TranslationRules.Of(workspace, TranslationObject.Tool, tool.Id, TranslationField.Name).GetValueOrDefault("en")?.Text));

    /// <summary>The seven separators, the ideographic comma first; the middle dot ties the parts of one name and cuts nothing.</summary>
    [Theory]
    [InlineData("\\u3001")]
    [InlineData(", ")]
    [InlineData(";")]
    [InlineData("\\n")]
    [InlineData("\\uFF0C")]
    [InlineData("\\uFF1B")]
    [InlineData("\\uFF64")]
    public void Two_names_of_tools_joined_by_a_separator_are_read_as_two_and_come_back_with_their_translations(string separator)
    {
        // Without a list of names, the sheet alone gives the project its tools.
        Assert.Equal([("Balance\u30FBMasse", null), ("Tableur", null)], Tools(Build(Read(File(separator))).Workspace));

        var origin = Build(Read(File(separator, Translated))).Workspace;
        (string, string?)[] expected = [("Balance\u30FBMasse", "Scale"), ("Tableur", "Spreadsheet")];
        Assert.Equal(expected, Tools(origin));
        var text = Format.Write(Format.Outline(origin, _ => Facilitator, NoExtras).Document, "Test", At);
        Assert.Equal(expected, Tools(Opened(Format.Build(Context(), Format.Read(text, Languages, "ACI"), "COP", "Copie", Inputs()))));
    }

    /// <summary>
    /// The witness of the translation of a name of tool is one, in the project and in what the file leaves out: neither
    /// the text of the tools of the sheet nor the two lines that cite the tool count it again. The one of a text of the
    /// sheet counts beside it.
    /// </summary>
    [Fact]
    public void A_translation_of_a_tool_to_review_counts_once_however_many_lines_cite_the_tool()
    {
        var origin = Build(Read(File(", ", Translated))).Workspace;
        var tool = ProjectTools.Find(origin, "Tableur")!;
        origin.Put(origin.All<Translation>().Single(translation => translation.ObjectId == tool.Id) with { Stale = true });
        var copy = Format.Outline(origin, _ => Facilitator, NoExtras);
        Assert.Equal((1, 1), (copy.StaleMarks, copy.StaleMarksOfAdditions));

        origin.Put(origin.All<Translation>().Single(translation => translation.Field == TranslationField.Purpose) with { Stale = true });
        copy = Format.Outline(origin, _ => Facilitator, NoExtras);
        Assert.Equal((2, 2), (copy.StaleMarks, copy.StaleMarksOfAdditions));
    }

    /// <summary>A duplication takes no sheet (AR-10), so no name of tool either; the first sheet saved in the duplicate gives it its own.</summary>
    [Fact]
    public void A_duplicate_has_no_sheet_nor_name_of_tool_until_a_sheet_is_saved_in_it()
    {
        var origin = Build(Read(File(", ", Translated))).Workspace;
        var duplicate = Opened(Format.Build(Context(), Format.Model(origin, NoExtras).Document, "DUP", "Double", Inputs()));
        Assert.Empty(duplicate.All<StepSheet>());
        Assert.Empty(Tools(duplicate));

        SheetWorkflow.Save(duplicate, Context(), StepOf(duplicate, "Mesurer").Id,
            new SheetInput(new Dictionary<string, SheetFieldValue?> { [SheetContentReader.ToolsKey] = new("Tableur\u3001Balance", null) }, null, null));
        Assert.Equal([("Balance", null), ("Tableur", null)], Tools(duplicate));
    }

    /// <summary>
    /// A file of another language than the project, its sheet without the translation of its actor (a 1.6, or a 1.7 written
    /// by hand): the save of the sheet reads it in the language of the project and takes nothing from the lane in that
    /// language; once the sheet is in the language of the file, its actor takes what the lane has.
    /// </summary>
    [Theory]
    [InlineData("1.6")]
    [InlineData("1.7")]
    public void The_actor_of_a_sheet_inserted_from_a_file_of_another_language_follows_its_lane(string version)
    {
        var target = Project();
        var english = $$"""
            {
              "format": "topogenia", "version": "{{version}}", "project": { "name": "Readings", "language": "en" },
              "map": {
                "lanes": [ { "id": "l1", "name": "Inspection", "translations": { "fr": "Contrôle" } } ],
                "steps": [ { "id": "s1", "lane": "l1", "label": "Measure", "sheet": { "actor": "Inspection", "purpose": "Take the dimension." } } ],
                "flows": []
              }
            }
            """;

        Format.Detail(Context(), target, Format.ReadInsertion(english, Languages, "ACI").Document, StepOf(target, "Signer").Id, Languages, withSheets: true);

        var sheet = target.All<StepSheet>().Single(found => found.StepId == StepOf(target, "Measure").Id);
        Assert.Equal(("Inspection", "en"), (sheet.Actor, sheet.SourceLanguage));
        var actor = Assert.Single(TranslationRules.Of(target, TranslationObject.Sheet, sheet.Id, TranslationField.Actor)).Value;
        Assert.Equal(("fr", "Contrôle", false), (actor.Language, actor.Text, actor.Stale));
    }

    /// <summary>An English file whose sheet cites the tools given, its line the first one, with the translations of names given.</summary>
    private static string English(string tools, string line, string translated) => $$"""
        {
          "format": "topogenia", "version": "1.7", "project": { "name": "Readings", "language": "en", "tool_translations": [ {{translated}} ] },
          "map": {
            "lanes": [ { "id": "l1", "name": "Workshop" } ],
            "steps": [ { "id": "s1", "lane": "l1", "label": "Measure", "sheet": { "tools": "{{tools}}",
              "procedure": [ { "text": "Note the dimension", "tool": "{{line}}" } ] } } ],
            "flows": []
          }
        }
        """;

    /// <summary>The file inserted under a step of the French project: the text of the tools of the sheet built, and the tool of its line.</summary>
    private static (string? Tools, string? Line) Inserted(ProjectWorkspace target, string file, LanguageSettings? languages = null)
    {
        languages ??= Languages;
        Format.Detail(Context(), target, Format.ReadInsertion(file, languages, "ACI").Document, StepOf(target, "Signer").Id, languages, withSheets: true);
        var sheet = target.All<StepSheet>().Single(found => found.StepId == StepOf(target, "Measure").Id);
        return (sheet.Tools, Assert.Single(SheetQueries.OperationsOf(target, sheet.Id)).Tool);
    }

    /// <summary>
    /// A name of tool belongs to the project, in its language (decision of 24/12/2026, ADR 163, point 5): a file of another
    /// language gives it the name it has in the language of the project, its own one becoming the translation, whatever the
    /// case the sheet cites it in. A tool the file does not translate into that language keeps its name, and gets no translation.
    /// </summary>
    [Fact]
    public void The_tool_of_a_file_of_another_language_is_named_in_the_language_of_the_project_and_keeps_its_own_name_as_a_translation()
    {
        var target = Project();
        var three = Languages with { Languages = ["fr", "en", "ja"] };

        var cited = Inserted(target, English("Gauge; spreadsheet", "Spreadsheet",
            """{ "name": "Spreadsheet", "translations": { "fr": "Tableur" } }, { "name": "Gauge", "translations": { "ja": "\u30B2\u30FC\u30B8" } }"""), three);

        Assert.Equal(("Gauge, Tableur", "Tableur"), cited);
        Assert.Equal([("Gauge", null), ("Tableur", "Spreadsheet")], Tools(target));
        Assert.Equal("\u30B2\u30FC\u30B8", TranslationRules.Of(target, TranslationObject.Tool, ProjectTools.Find(target, "Gauge")!.Id, TranslationField.Name)["ja"].Text);
    }

    /// <summary>A file that translates no tool into the language of the project: the text of its tools stays as it was written, to the separator.</summary>
    [Fact]
    public void A_file_of_another_language_without_a_translation_of_its_tools_into_the_one_of_the_project_keeps_their_names()
    {
        var target = Project();

        Assert.Equal(("Gauge; Spreadsheet", "Spreadsheet"), Inserted(target, English("Gauge; Spreadsheet", "Spreadsheet", "")));

        Assert.Equal([("Gauge", null), ("Spreadsheet", null)], Tools(target));
    }

    /// <summary>
    /// A tool the project has under the name the file gives in its language: the same tool, whatever the case, with the
    /// translation the project has already, or the name of the file when it has none. The project then takes English as
    /// its language of origin, as far as its tools are concerned, without two tools of one name.
    /// </summary>
    [Theory]
    [InlineData(null, "Spreadsheet")]
    [InlineData("Worksheet", "Worksheet")]
    public void A_tool_the_project_has_under_the_translated_name_is_the_same_tool_and_keeps_its_translation(string? before, string after)
    {
        var target = Project();
        SheetWorkflow.Save(target, Context(), StepOf(target, "Signer").Id,
            new SheetInput(new Dictionary<string, SheetFieldValue?> { [SheetContentReader.ToolsKey] = new("Tableur", null) }, null, null));
        var tool = Assert.Single(target.All<ProjectTool>());
        if (before is not null)
            TranslationRules.WriteManual(target, Context(), TranslationObject.Tool, tool.Id, new Dictionary<string, string?> { ["en"] = before }, Languages);

        // The sheet cites the tool as the project writes it, not as the file does.
        Assert.Equal(("Tableur", "Tableur"), Inserted(target, English("Spreadsheet", "Spreadsheet", """{ "name": "Spreadsheet", "translations": { "fr": "tableur" } }""")));

        Assert.Equal(tool.Id, Assert.Single(target.All<ProjectTool>()).Id);
        Assert.Equal([("Tableur", after)], Tools(target));
    }

    /// <summary>
    /// Two tools the file translates alike, or one it translates by the name of another, stay two tools under their own
    /// names: one name for both would lose one of them, and OUTILS_TRADUCTION_DOUBLON would refuse the project afterwards.
    /// </summary>
    [Fact]
    public void Two_tools_of_a_file_translated_alike_stay_two_tools_under_their_own_names()
    {
        var target = Project();

        var cited = Inserted(target, English("Scale, Weighbridge, Gauge, Jauge, Spreadsheet", "Scale", """
            { "name": "Scale", "translations": { "fr": "Balance" } }, { "name": "Weighbridge", "translations": { "fr": "balance" } },
            { "name": "Gauge", "translations": { "fr": "Jauge" } }, { "name": "Spreadsheet", "translations": { "fr": "Tableur" } }
            """));

        Assert.Equal(("Scale, Weighbridge, Gauge, Jauge, Tableur", "Scale"), cited);
        Assert.Equal([("Gauge", null), ("Jauge", null), ("Scale", null), ("Tableur", "Spreadsheet"), ("Weighbridge", null)], Tools(target));
    }

    /// <summary>
    /// A tool of the list of the file that none of its sheets cites is not written (ADR 163, point 5): it takes no name
    /// from a tool a sheet does cite, whether it is translated alike or bears that name itself.
    /// </summary>
    [Theory]
    [InlineData("""{ "name": "Weighbridge", "translations": { "fr": "Balance" } }""")]
    [InlineData("""{ "name": "Balance", "translations": { "ja": "\u79E4" } }""")]
    public void A_tool_no_sheet_of_the_file_cites_does_not_keep_the_one_cited_from_its_name(string uncited)
    {
        var target = Project();
        var three = Languages with { Languages = ["fr", "en", "ja"] };

        var cited = Inserted(target, English("Scale", "Scale", """{ "name": "Scale", "translations": { "fr": "Balance" } }, """ + uncited), three);

        Assert.Equal(("Balance", "Balance"), cited);
        Assert.Equal([("Balance", "Scale")], Tools(target));
        // Nothing of the tool left out: neither its name nor its translations go to the tool that took the name.
        var kept = TranslationRules.Of(target, TranslationObject.Tool, Assert.Single(target.All<ProjectTool>()).Id, TranslationField.Name);
        Assert.Equal(["en"], kept.Keys);
    }

    /// <summary>The names that several tools of an English file would share in the language given, each with its tools: `Balance: Scale, Weighbridge`.</summary>
    private static string[] Shared(string file, string project) =>
        [.. Format.ReadInsertion(file, Languages, "ACI").Document.SharedTools("en", project).Select(shared => $"{shared.Name}: {string.Join(", ", shared.Tools)}")];

    /// <summary>
    /// The names two tools of a file would share are said, with those tools (ADR 163, point 5): translated alike whatever the
    /// case, translated by the name of another, or by the name another gets back because its own translation is taken. A
    /// file in the language of the project gives none, its tools being named in it already, nor does a tool no sheet cites.
    /// </summary>
    [Fact]
    public void The_names_two_tools_of_a_file_would_share_are_said_with_those_tools()
    {
        const string Alike = """{ "name": "Scale", "translations": { "fr": "Balance" } }, { "name": "Weighbridge", "translations": { "fr": "balance" } }""";
        var file = English("Weighbridge, Scale, Gauge, Jauge", "scale", Alike + """, { "name": "Gauge", "translations": { "fr": "Jauge" } }""");
        Assert.Equal(["balance: Weighbridge, Scale", "Jauge: Gauge, Jauge"], Shared(file, "fr"));
        Assert.Empty(Shared(file, "en"));

        Assert.Empty(Shared(English("Scale, Gauge", "Scale", Alike), "fr"));

        // `Reader` would be `Probe`, which keeps its own name because `Sensor` is translated like it.
        const string Chain = """
            { "name": "Reader", "translations": { "fr": "Probe" } }, { "name": "Probe", "translations": { "fr": "Sonde" } },
            { "name": "Sensor", "translations": { "fr": "Sonde" } }, { "name": "Gauge", "translations": { "fr": "Jauge" } }
            """;
        Assert.Equal(["Sonde: Probe, Sensor", "Probe: Reader, Probe"], Shared(English("Reader, Probe, Sensor, Gauge", "Probe", Chain), "fr"));
        var target = Project();
        Assert.Equal(("Reader, Probe, Sensor, Jauge", "Probe"), Inserted(target, English("Reader, Probe, Sensor, Gauge", "Probe", Chain)));
        Assert.Equal([("Jauge", "Gauge"), ("Probe", null), ("Reader", null), ("Sensor", null)], Tools(target));
    }
}
