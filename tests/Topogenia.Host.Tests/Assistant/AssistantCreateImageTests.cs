// AssistantCreateImageTests.cs
// The practice « create » with an image joined: the instruction that reads the writings outside the boxes and the signs on the arrows is given then and only then, to a model called as in the prompt copied, and says where each one goes in the file of a proposal (3.7, lot D).

using System.Text.RegularExpressions;
using Topogenia.Application.Assistant;
using Topogenia.Application.Ports;
using Topogenia.Assistant;

namespace Topogenia.Host.Tests.Assistant;

public sealed class AssistantCreateImageTests
{
    private static readonly AssistantAttachment Photo = new("tableau.jpg", AttachmentKind.Image, "image/jpeg", 3, [1, 2, 3], null);

    private static readonly AssistantAttachment Pdf = new("procedure.pdf", AttachmentKind.Pdf, "application/pdf", 3, [1, 2, 3], null);

    private static readonly AssistantAttachment Word = new("notes.docx", AttachmentKind.Word, "application/vnd.openxmlformats-officedocument.wordprocessingml.document", 3, null, "Notes");

    private static string Instruction => AssistantInstructions.Resource("Instructions.create-image.md");

    private static AssistantPrompt Prompt(AssistantIntent intent, IReadOnlyList<AssistantAttachment> files, IReadOnlyList<AssistantTurn>? history = null) =>
        new(intent, AssistantScope.Map, [AssistantForm.Answer, AssistantForm.Questions, AssistantForm.Proposal], "=== project.json ===\n{}", AssistantSchemaFormat.Package,
            history ?? [], "Facturation", """{"format":"topogenia"}""", [], "Propose la carte de ce tableau.", 16000) { Attachments = files };

    [Fact]
    public void Create_with_an_image_joined_is_given_the_instruction_of_the_annotations_after_its_practice()
    {
        var message = AssistantInstructions.MessageOf(Prompt(AssistantIntent.Create, [Photo]));
        var practice = message.IndexOf(AssistantInstructions.PracticeOf(AssistantIntent.Create)!, StringComparison.Ordinal);
        var image = message.IndexOf(Instruction, StringComparison.Ordinal);
        Assert.True(practice >= 0 && image > practice, "The instruction of an image follows the practice.");
        Assert.True(image < message.IndexOf("</exchange>", StringComparison.Ordinal), "The instruction of an image is inside the exchange.");
        // An image joined to a former request of the conversation is still the source of the process.
        var later = Prompt(AssistantIntent.Create, [], [new AssistantTurn("Voici le tableau.", "{}") { Attachments = [Photo] }]);
        Assert.Contains(Instruction, AssistantInstructions.MessageOf(later), StringComparison.Ordinal);
        // The prompt copied for the AI of the person carries it too.
        Assert.Contains(Instruction, new AssistantInstructions().Render(Prompt(AssistantIntent.Create, [Photo])), StringComparison.Ordinal);
    }

    /// <summary>The rule is the one the page follows to offer the capture: on a map that has steps, an image joined and the practice « create », nothing else.</summary>
    [Fact]
    public void Without_an_image_or_in_another_practice_the_instruction_is_not_given()
    {
        var marker = Instruction[..60];
        Assert.DoesNotContain(marker, AssistantInstructions.MessageOf(Prompt(AssistantIntent.Create, [])), StringComparison.Ordinal);
        Assert.DoesNotContain(marker, AssistantInstructions.MessageOf(Prompt(AssistantIntent.Create, [Pdf, Word])), StringComparison.Ordinal);
        Assert.DoesNotContain(marker, AssistantInstructions.MessageOf(Prompt(AssistantIntent.Ask, [Photo])), StringComparison.Ordinal);
        Assert.DoesNotContain(marker, AssistantInstructions.MessageOf(Prompt(AssistantIntent.Modify, [Photo])), StringComparison.Ordinal);
        Assert.DoesNotContain(marker, AssistantInstructions.MessageOf(Prompt(AssistantIntent.Free, [Photo])), StringComparison.Ordinal);
    }

    /// <summary>
    /// Without a tile, where the request can only create (a map without a step, a project yet to create), an image is read
    /// as with « create », at the first request as at the next ones (3.7, lot D, review M2); never where the person may
    /// not propose, never in a practice that is not « create », never on a map that has steps.
    /// </summary>
    [Fact]
    public void Without_a_tile_an_image_is_read_as_a_creation_where_nothing_else_can_be_asked()
    {
        var marker = Instruction[..60];
        AssistantTurn[] before = [new AssistantTurn("Voici le tableau.", "{}") { Attachments = [Photo] }];
        // A map without a step: the first request, then a next one whose image was joined before.
        Assert.Contains(Instruction, AssistantInstructions.MessageOf(Prompt(AssistantIntent.Free, [Photo]) with { EmptyMap = true }), StringComparison.Ordinal);
        Assert.Contains(Instruction, AssistantInstructions.MessageOf(Prompt(AssistantIntent.Free, [], before) with { EmptyMap = true }), StringComparison.Ordinal);
        Assert.Contains(Instruction, new AssistantInstructions().Render(Prompt(AssistantIntent.Free, [Photo]) with { EmptyMap = true }), StringComparison.Ordinal);
        // A project yet to create.
        Assert.Contains(Instruction, AssistantInstructions.MessageOf(Prompt(AssistantIntent.Free, [Photo]) with { Scope = AssistantScope.NewProject }), StringComparison.Ordinal);
        Assert.Contains(Instruction, AssistantInstructions.MessageOf(Prompt(AssistantIntent.Free, [], before) with { Scope = AssistantScope.NewProject }), StringComparison.Ordinal);
        // A map that has steps, without a tile: the image may be anything, at the first request as after a former one.
        Assert.DoesNotContain(marker, AssistantInstructions.MessageOf(Prompt(AssistantIntent.Free, [Photo])), StringComparison.Ordinal);
        Assert.DoesNotContain(marker, AssistantInstructions.MessageOf(Prompt(AssistantIntent.Free, [], before)), StringComparison.Ordinal);
        // Another practice chosen on a map without a step is the choice of the person.
        foreach (var intent in new[] { AssistantIntent.Ask, AssistantIntent.Analyze, AssistantIntent.Modify })
            Assert.DoesNotContain(marker, AssistantInstructions.MessageOf(Prompt(intent, [Photo]) with { EmptyMap = true }), StringComparison.Ordinal);
        // Who may not propose creates nothing: no instruction of a creation.
        var reader = Prompt(AssistantIntent.Free, [Photo]) with { EmptyMap = true, Forms = [AssistantForm.Answer, AssistantForm.Questions, AssistantForm.Findings] };
        Assert.DoesNotContain(marker, AssistantInstructions.MessageOf(reader), StringComparison.Ordinal);
        // Without an image, nothing changes.
        Assert.DoesNotContain(marker, AssistantInstructions.MessageOf(Prompt(AssistantIntent.Free, [Pdf]) with { EmptyMap = true }), StringComparison.Ordinal);
    }

    [Fact]
    public void The_instruction_places_each_annotation_in_a_field_the_file_of_a_proposal_holds_and_makes_no_step_of_a_sign()
    {
        var text = Instruction;
        // A note outside the boxes, a sign on an arrow, a doubt: each has its place, named by its field.
        Assert.Contains("`free_text`", text, StringComparison.Ordinal);
        Assert.Contains("`label`", text, StringComparison.Ordinal);
        Assert.Contains("`uncertainties`", text, StringComparison.Ordinal);
        Assert.Contains("never a step", text, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("no text read may be lost", text, StringComparison.OrdinalIgnoreCase);
        // The file of a proposal has no note and no mark to check: the instruction names neither field, which the application would refuse.
        Assert.DoesNotContain("`notes`", text, StringComparison.Ordinal);
        Assert.DoesNotContain("needs_review", text, StringComparison.Ordinal);
        Assert.DoesNotContain("ink_color", text, StringComparison.Ordinal);
        // It names no version of the .pmap: the one of the exchange is said once, by the common instruction.
        Assert.Empty(Regex.Matches(text, @"\.pmap`? \d+\.\d+"));
        Assert.DoesNotContain("<!--", text, StringComparison.Ordinal);
    }
}
