// PmapEmptiedFieldTests.cs
// An optional text emptied keeps its manual translations « to review » in the base for a new text (3.6, lot 13, additif point 9): no .pmap copy carries nor counts them while it is empty, and neither an opening nor a duplication brings them back as confirmed (second review of the task 13.20, M-PMAP-6).

using Topogenia.Application.Ports;
using Topogenia.Domain.Documents;
using Topogenia.Domain.Flows;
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

public sealed class PmapEmptiedFieldTests
{
    private static readonly DateTime At = new(2026, 12, 23, 9, 0, 0, DateTimeKind.Utc);

    private static readonly SheetViewer Facilitator = new(true, true);

    private static readonly PmapFiles Format = new();

    private static readonly PmapExtras NoExtras = new([], []);

    /// <summary>A file 1.7 whose every optional text that takes translations has one.</summary>
    private const string File = """
        {
          "format": "topogenia", "version": "1.7",
          "project": { "code": "REL", "name": "Relevés", "language": "fr",
            "description": "Les relevés du matin.", "description_translations": { "en": "The morning readings." } },
          "map": {
            "lanes": [ { "id": "c1", "name": "Atelier" }, { "id": "c2", "name": "Contrôle" } ],
            "steps": [
              { "id": "e1", "lane": "c1", "label": "Mesurer",
                "sheet": { "actor": "Le régleur", "actor_translations": { "en": "The setter" },
                  "purpose": "Relever la cote.", "purpose_translations": { "en": "Take the dimension." },
                  "free_text": "Avant midi.", "free_text_translations": { "en": "Before noon." },
                  "outputs": [ { "id": "d1", "name": "Relevé" } ] } },
              { "id": "e2", "lane": "c2", "label": "Contrôler",
                "sheet": { "uses": [ { "document": "d1", "pain_point": "Le relevé arrive tard.",
                  "action": "Mesurer plus tôt.", "action_translations": { "en": "Measure earlier." } } ] } }
            ],
            "flows": [ { "source": "e1", "target": "e2", "label": "Conforme", "translations": { "en": "Compliant" } } ]
          }
        }
        """;

    private static ProjectWorkspace Opened(PmapProjectBuild built) =>
        new(built.Project.Id, [built.Project, .. built.Changes.Changes.Select(change => change.After!)]);

    /// <summary>Every document the format draws from a project: the whole copy, the one of a map, the view, the print, the one of the assistant, the model of a duplication.</summary>
    private static List<PmapOutlineResult> Copies(ProjectWorkspace workspace) =>
    [
        Format.Outline(workspace, _ => Facilitator, NoExtras), Format.OutlineBranch(workspace, workspace.RootMap.Id, _ => Facilitator, NoExtras),
        Format.OutlineView(workspace, workspace.RootMap.Id, _ => Facilitator), Format.OutlinePrint(workspace, workspace.RootMap.Id, _ => Facilitator),
        Format.Outline(workspace, _ => Facilitator, null), Format.Model(workspace, NoExtras),
    ];

    /// <summary>The projects born from another one: its copy opened again, and its duplicate.</summary>
    private static ProjectWorkspace[] Born(ProjectWorkspace workspace) =>
    [
        Opened(Format.Build(Context(), Format.Read(Format.Write(Copies(workspace)[0].Document, "Test", At), Languages, "ACI"), "COP", "Copie", Inputs())),
        Opened(Format.Build(Context(), Format.Model(workspace, NoExtras).Document, "DUP", "Double", Inputs())),
    ];

    [Fact]
    public void A_flow_whose_label_was_emptied_gives_its_translation_to_no_copy_and_none_comes_back_confirmed()
    {
        var (_, origin) = Build(Read(File));
        var flow = origin.All<Flow>().Single();
        Assert.All(Copies(origin), copy => Assert.Contains("Compliant", Format.Write(copy.Document, "Test", At), StringComparison.Ordinal));

        FlowRules.Relabel(origin, Context(), new RelabelFlowRequest(flow.Id, null));

        // The base keeps it « to review » for a new label.
        var kept = Assert.Single(TranslationRules.Of(origin, TranslationObject.Flow, flow.Id)).Value;
        Assert.Equal((null, "Compliant", true), (origin.LiveFlow(flow.Id).Label, kept.Text, kept.Stale));
        Assert.All(Copies(origin), copy =>
        {
            Assert.DoesNotContain("Compliant", Format.Write(copy.Document, "Test", At), StringComparison.Ordinal);
            Assert.Equal((0, 0), (copy.StaleMarks, copy.StaleMarksOfAdditions));
        });
        Assert.All(Born(origin), born =>
        {
            Assert.Null(born.All<Flow>().Single().Label);
            Assert.DoesNotContain(born.All<Translation>(), translation => translation.ObjectType == TranslationObject.Flow);
        });
    }

    /// <summary>
    /// The other optional texts that take translations: the description of the project, the actor, the purpose and the free
    /// text of a sheet, the action of a pain point. Emptied, each keeps its translation in the base and gives it to no copy.
    /// </summary>
    [Fact]
    public void Every_other_optional_text_emptied_gives_its_translation_to_no_copy_and_none_comes_back_confirmed()
    {
        var (_, origin) = Build(Read(File));
        string[] translated = ["The morning readings.", "The setter", "Take the dimension.", "Before noon.", "Measure earlier."];
        Assert.All(translated, text => Assert.Contains(text, Format.Write(Copies(origin)[0].Document, "Test", At), StringComparison.Ordinal));

        SheetWorkflow.Save(origin, Context(), StepOf(origin, "Mesurer").Id, new SheetInput(new Dictionary<string, SheetFieldValue?>
        {
            [SheetContentReader.ActorKey] = new(null, null), [SheetContentReader.PurposeKey] = new(null, null),
        }, null, string.Empty));
        DocumentUses.Use(origin, Context(), StepOf(origin, "Contrôler").Id, origin.All<Document>().Single().Id, new DocumentUseInput(null, null, "Le relevé arrive tard."));
        var described = origin.Project.Description;
        origin.Put(origin.Project with { Description = null });
        TranslationRules.DropAutomaticOnChange(origin, Context(), TranslationObject.Project, origin.ProjectId, TranslationField.Description, described, null);

        // Each is kept « to review » in the base.
        Assert.All(translated, text => Assert.True(origin.All<Translation>().Single(translation => translation.Text == text).Stale, text));
        Assert.All(Copies(origin), copy =>
        {
            var written = Format.Write(copy.Document, "Test", At);
            Assert.All(translated, text => Assert.DoesNotContain(text, written, StringComparison.Ordinal));
            Assert.Equal((0, 0), (copy.StaleMarks, copy.StaleMarksOfAdditions));
        });
        Assert.All(Born(origin), born => Assert.DoesNotContain(born.All<Translation>(), translation => translated.Contains(translation.Text)));
    }

    /// <summary>
    /// A copy written by the 3.5 may give translations to a flow without a label (it wrote them whatever the label). Opened,
    /// they go out in no copy while the label is empty, and the first label typed leaves them « to review », never confirmed.
    /// </summary>
    [Fact]
    public void The_translation_a_file_gives_to_a_flow_without_label_goes_out_in_no_copy_and_waits_to_review_for_a_label()
    {
        var (_, opened) = Build(Read(File.Replace("\"label\": \"Conforme\", ", string.Empty, StringComparison.Ordinal)));
        var flow = opened.All<Flow>().Single();
        Assert.Null(flow.Label);

        Assert.All(Copies(opened), copy => Assert.DoesNotContain("Compliant", Format.Write(copy.Document, "Test", At), StringComparison.Ordinal));
        FlowRules.Relabel(opened, Context(), new RelabelFlowRequest(flow.Id, "Non conforme"));

        var waiting = Assert.Single(TranslationRules.Of(opened, TranslationObject.Flow, flow.Id)).Value;
        Assert.Equal(("en", "Compliant", true), (waiting.Language, waiting.Text, waiting.Stale));
    }
}
