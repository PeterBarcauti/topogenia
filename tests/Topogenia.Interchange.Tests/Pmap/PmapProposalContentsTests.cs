// PmapProposalContentsTests.cs
// The contents of the 3.6 a .pmap 1.7 gives a proposal (lot 13 task 13.15): every note, mark and translation the reader keeps reaches the state wanted; a name of tool or its translation that holds a separator is a fault of the file; what the opening of a file leaves to the lane and to an absent label.

using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Proposals;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;
using Topogenia.Interchange.Pmap;
using static Topogenia.Interchange.Tests.Pmap.PmapBuildTests;
using static Topogenia.Interchange.Tests.Pmap.PmapReaderTests;

namespace Topogenia.Interchange.Tests.Pmap;

public sealed class PmapProposalContentsTests
{
    private static string File(string toolTranslations = """[ { "name": "Tableur", "translations": { "en": "Spreadsheet" } } ]""", string lane = "") => $$"""
        {
          "format": "topogenia", "version": "1.7",
          "project": { "name": "Relevés", "language": "fr", "description": "Les relevés.", "description_translations": { "en": "The records." }, "tool_translations": {{toolTranslations}} },
          "map": {
            "notes": [ { "text": "Légende", "ink_color": "teal", "needs_review": true, "translations": { "en": "Legend" } } ],
            "lanes": [ { "id": "c1", "name": "Atelier", "needs_review": true{{lane}} } ],
            "steps": [
              { "id": "e1", "lane": "c1", "label": "Mesurer", "needs_review": true, "notes": [ { "text": "Délai", "offset": { "x": -30, "y": 45 } } ],
                "sheet": { "actor": "Atelier", "actor_translations": { "en": "The shop" }, "purpose": "Relever.", "purpose_translations": { "en": "Record." },
                  "free_text": "Voir.", "free_text_translations": { "en": "See." }, "tools": "Tableur",
                  "procedure": [ { "id": "01900000-0000-7000-8000-000000000001", "text": "Contrôler", "translations": { "en": "Check" } }, { "text": "Ranger" } ],
                  "outputs": [ { "id": "d1", "name": "Relevé", "translations": { "en": "Record" } } ], "inputs": [ { "name": "Plan", "translations": { "en": "Drawing" } } ] } },
              { "id": "e2", "lane": "c1", "label": "Valider",
                "sheet": { "uses": [ { "document": "d1", "pain_point": "Tard.", "pain_point_translations": { "en": "Late." }, "action": "Avancer.", "action_translations": { "en": "Advance." } } ] } }
            ],
            "flows": [ { "source": "e1", "target": "e2", "needs_review": true, "notes": [ { "text": "Par le chariot" } ], "translations": { "en": "Kept" } } ]
          }
        }
        """;

    private static string? English(IReadOnlyDictionary<string, string> translations) => translations.GetValueOrDefault("en");

    [Fact]
    public void The_state_wanted_holds_every_note_mark_and_translation_of_the_file()
    {
        var format = new PmapFiles();
        var desired = format.Desired(format.Read(File(), Languages, "ACI"));

        Assert.Equal(("Les relevés.", "The records.", "Spreadsheet"), (desired.ProjectDescription, English(desired.ProjectDescriptionTranslations), English(desired.ToolTranslations["TABLEUR"])));
        static string Said(DesiredNote note) => $"{note.Text}|{note.InkColor}|{note.NeedsReview}|{note.OffsetX}|{note.OffsetY}|{English(note.Translations)}";
        Assert.Equal(["Légende|other|True|||Legend"], desired.Notes.Select(Said));
        Assert.Equal(["Délai||False|-30|45|"], desired.Steps[0].Notes.Select(Said));
        Assert.Equal(["Par le chariot||False|||"], desired.Flows[0].Notes.Select(Said));
        Assert.Equal((true, true, false, true), (desired.Lanes[0].NeedsReview, desired.Steps[0].NeedsReview, desired.Steps[1].NeedsReview, desired.Flows[0].NeedsReview));
        var sheet = desired.Steps[0].Sheet!;
        Assert.Equal(["The shop", "Record.", "See.", "Check", null, "Record", "Drawing"],
            [English(sheet.ActorTranslations), English(sheet.PurposeTranslations), English(sheet.FreeTextTranslations), .. sheet.ProcedureTranslations.Select(English),
                English(sheet.Outputs.Single().Translations), English(sheet.Inputs.Single().Translations)]);
        Assert.Equal(["01900000-0000-7000-8000-000000000001", null], sheet.Input.Procedure!.Select(line => line!.Id));
        var use = desired.Steps[1].Sheet!.Uses.Single();
        Assert.Equal(("Late.", "Advance."), (English(use.PainPointTranslations), English(use.ActionTranslations)));
    }

    /// <summary>S-PUB-1: the preview of a file already says what its opening would refuse.</summary>
    [Theory]
    [InlineData(",")]
    [InlineData(";")]
    [InlineData("\\n")]
    [InlineData("\\u3001")]
    [InlineData("\\uFF0C")]
    [InlineData("\\uFF1B")]
    [InlineData("\\uFF64")]
    public void A_name_of_tool_or_its_translation_that_holds_a_separator_is_a_fault_of_the_file(string separator)
    {
        var translation = Assert.Single(Faults(File($$"""[ { "name": "Tableur", "translations": { "en": "Sheet{{separator}}book" } } ]""")));
        Assert.Equal(("project.tool_translations[0].translations.en", ErrorCodes.InvalidValue), (translation.Path, translation.Code));
        var name = Assert.Single(Faults(File($$"""[ { "name": "Tableur{{separator}}Balance", "translations": { "en": "Spreadsheet" } } ]""")));
        Assert.Equal(("project.tool_translations[0].name", ErrorCodes.InvalidValue), (name.Path, name.Code));
    }

    [Fact]
    public void A_slash_and_the_middle_dot_of_the_katakana_are_letters_of_a_name_of_tool()
    {
        var read = Read(File("""[ { "name": "Entrée / sortie", "translations": { "en": "In / out\u30FBput" } } ]"""));
        Assert.Equal(["Entrée / sortie"], read.Project.ToolTranslations.Select(tool => tool.Name));
    }

    /// <summary>
    /// I-1 and I-2 at the opening of a file written by hand: the actor that is the name of its lane has the translation of
    /// the lane, whatever the file says of the actor; what the file says of a label it does not give waits « to review ».
    /// </summary>
    [Fact]
    public void A_file_opened_gives_the_actor_the_translation_of_its_lane_and_keeps_to_review_the_one_of_an_absent_label()
    {
        var (_, workspace) = Build(Read(File(lane: """, "translations": { "en": "Workshop" }""")));

        var sheet = workspace.All<StepSheet>().Single(sheet => sheet.Actor is not null);
        Assert.Equal("Workshop", TranslationRules.Of(workspace, TranslationObject.Sheet, sheet.Id, TranslationField.Actor)["en"].Text);
        var label = TranslationRules.Of(workspace, TranslationObject.Flow, workspace.All<Flow>().Single().Id)["en"];
        Assert.Equal(("Kept", TranslationSource.Manual, true), (label.Text, label.Source, label.Stale));
    }
}
