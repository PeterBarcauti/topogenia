// PmapCommentLanguageTests.cs
// The language of a comment of presentation in a copy and in a duplication (independent review, m-Z1-1): a line written in another language than the file is a translation of the comment, never its text, which the opening would take for a line in the language of the project.

using System.Text.Json.Nodes;
using Topogenia.Application.Ports;
using Topogenia.Application.Presentation;
using Topogenia.Domain.Model;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Pmap;
using static Topogenia.Interchange.Tests.Pmap.PmapBuildTests;
using static Topogenia.Interchange.Tests.Pmap.PmapReaderTests;
using static Topogenia.Interchange.Tests.Pmap.PmapRulesCopyTests;

namespace Topogenia.Interchange.Tests.Pmap;

public sealed class PmapCommentLanguageTests
{
    private static readonly DateTime At = new(2026, 12, 24, 9, 0, 0, DateTimeKind.Utc);

    private static readonly PmapFiles Format = new();

    /// <summary>A file in English without a translation, inserted in the project in French: its steps keep its language.</summary>
    private const string InEnglish = """
        {
          "format": "topogenia", "version": "1.7",
          "project": { "name": "Checks", "language": "en" },
          "map": {
            "lanes": [ { "id": "c1", "name": "Buyer" } ],
            "steps": [ { "id": "e1", "lane": "c1", "label": "Check the price", "column": 0 }, { "id": "e2", "lane": "c1", "label": "Sign", "column": 1 } ],
            "flows": [ { "source": "e1", "target": "e2" } ]
          }
        }
        """;

    /// <summary>The project in French with the file in English inserted under one of its steps, and the comments given to its first step and to the flow that leaves it.</summary>
    private static (ProjectWorkspace Workspace, PmapExtras Extras) Commented(params (string Language, string Text)[] lines)
    {
        var workspace = Project();
        Format.Detail(Context(), workspace, Format.ReadInsertion(InEnglish, Languages, "ACI").Document, StepOf(workspace, "Comparer les devis").Id, Languages, withSheets: true);
        var step = StepOf(workspace, "Check the price");
        Assert.Equal("en", step.SourceLanguage);
        var flow = workspace.All<Flow>().Single(one => one.SourceStepId == step.Id);
        return (workspace, new PmapExtras(
            [.. lines.Select(line => new PresentationComment(step.Id, line.Text, line.Language, CommentSource.Manual, 1, At, Creator))],
            [.. lines.Select(line => new FlowPresentationComment(flow.Id, line.Text, line.Language, CommentSource.Manual, 1, At, Creator))]));
    }

    /// <summary>The lines of the comment of the step and of the comment of the flow in a project built, in the order of their languages.</summary>
    private static (List<(string, string)> OfStep, List<(string, string)> OfFlow) LinesOf(PmapProjectBuild built) =>
        ([.. built.Comments.OrderBy(line => line.Language, StringComparer.Ordinal).Select(line => (line.Language, line.Text))],
            [.. built.FlowComments.OrderBy(line => line.Language, StringComparer.Ordinal).Select(line => (line.Language, line.Text))]);

    private static PmapProjectBuild Built(IPmapDocument document) => Format.Build(Context(), document, "COP", "Copie", Inputs());

    [Fact]
    public void A_comment_written_in_the_language_of_an_inserted_step_only_keeps_its_language_when_the_project_is_duplicated()
    {
        var (workspace, extras) = Commented(("en", "We check the price."));

        var (ofStep, ofFlow) = LinesOf(Built(Format.Model(workspace, extras).Document));

        Assert.Equal([("en", "We check the price.")], ofStep);
        Assert.Equal([("en", "We check the price.")], ofFlow);
    }

    [Fact]
    public void Its_copy_writes_it_as_a_translation_and_opens_again_with_its_language()
    {
        var (workspace, extras) = Commented(("en", "We check the price."));

        var file = Format.Write(Format.Outline(workspace, _ => new(true, true), extras).Document, "Test", At);

        var said = CommentsIn(JsonNode.Parse(file)!["map"]!).ToList();
        Assert.Equal(2, said.Count);
        Assert.All(said, comment => Assert.Equal("""{"translations":{"en":"We check the price."}}""", comment.ToJsonString()));
        var (ofStep, ofFlow) = LinesOf(Built(Format.Read(file, Languages, "ACI")));
        Assert.Equal([("en", "We check the price.")], ofStep);
        Assert.Equal([("en", "We check the price.")], ofFlow);
    }

    /// <summary>The line in the language of the file stays its text, and the one of the step its translation, as every other text of the file.</summary>
    [Fact]
    public void A_comment_that_has_a_line_in_the_language_of_the_project_keeps_its_two_lines()
    {
        var (workspace, extras) = Commented(("en", "We check the price."), ("fr", "On vérifie le prix."));

        var file = Format.Write(Format.Outline(workspace, _ => new(true, true), extras).Document, "Test", At);

        Assert.All(CommentsIn(JsonNode.Parse(file)!["map"]!), comment => Assert.Equal("On vérifie le prix.", comment["text"]!.GetValue<string>()));
        foreach (var document in new[] { Format.Model(workspace, extras).Document, Format.Read(file, Languages, "ACI") })
        {
            var (ofStep, ofFlow) = LinesOf(Built(document));
            Assert.Equal([("en", "We check the price."), ("fr", "On vérifie le prix.")], ofStep);
            Assert.Equal(ofStep, ofFlow);
        }
    }

    /// <summary>The comments of a map of a file and of the maps below it.</summary>
    private static IEnumerable<JsonNode> CommentsIn(JsonNode map) =>
        map["steps"]!.AsArray().SelectMany(step => (step!["sub_map"] is { } detail ? CommentsIn(detail) : []).Concat(step["comment"] is { } comment ? [comment] : []))
            .Concat((map["flows"]?.AsArray() ?? []).Select(flow => flow!["comment"]).OfType<JsonNode>());
}
