// TranslatedContentTests.cs
// Every command whose call of the domain reads or writes the translations of a content of the 3.6 declares them: the actor of a sheet that follows its lane (lot 13 cadrage 2.5, task 13.12), the documents and the pain points written again or removed (cadrage 2.4, 3.11).

using System.Runtime.CompilerServices;
using Topogenia.Application.Assistant;
using Topogenia.Application.Dissolutions;
using Topogenia.Application.Documents;
using Topogenia.Application.Exchange;
using Topogenia.Application.Lanes;
using Topogenia.Application.Layout;
using Topogenia.Application.Ports;
using Topogenia.Application.Selection;
using Topogenia.Application.Sheets;
using Topogenia.Application.Steps;
using Topogenia.Application.Translations;

namespace Topogenia.Application.Tests.Commands;

public sealed class TranslatedContentTests
{
    /// <summary>
    /// The commands that rename or translate a lane, or take a step to another lane. Without the sheets the rule finds no
    /// actor and writes nothing, in silence. The workspace of the template holds them today through the view of the map
    /// (<see cref="CommandTemplateTests"/>); the declaration keeps them loaded the day the view reads less. A paste creates
    /// steps without a sheet and « Detail the selection » copies each lane with its name and its translations: neither
    /// makes an actor follow, neither is here.
    /// </summary>
    public static TheoryData<Type> FollowingCommands() => new(
        typeof(UpdateLaneCommand),
        typeof(DeleteLaneCommand),
        typeof(ApplyLayoutCommand),
        typeof(MoveStepsCommand),
        typeof(UpdateStepCommand),
        typeof(TransferBlockCommand),
        typeof(DissolveCommand),
        typeof(ApplyProposalCommand),
        typeof(SaveSheetCommand),
        typeof(InsertPmapCommand),
        typeof(ReplaceDetailCommand),
        typeof(PhotoDetailCommand),
        typeof(ImportTranslationsCommand),
        typeof(TranslateTextCommand));

    [Theory]
    [MemberData(nameof(FollowingCommands))]
    public void Every_command_that_makes_an_actor_follow_its_lane_declares_the_sheets_and_the_translations(Type type)
    {
        var content = ContentOf(type);
        Assert.True(content.HasFlag(WorkspaceContent.Sheets | WorkspaceContent.Translations), $"{type.Name} declares {content}");
    }

    /// <summary>
    /// The commands that write a document or a pain point again, which leaves its translations « to review », or remove one,
    /// which takes them with it; and a proposal, which adds some and translates those there (task 13.15).
    /// </summary>
    public static TheoryData<Type> DocumentCommands() => new(
        typeof(UpdateDocumentCommand),
        typeof(DeleteDocumentCommand),
        typeof(UseDocumentCommand),
        typeof(StopUsingDocumentCommand),
        typeof(ApplyProposalCommand),
        typeof(RemoveRemainderCommand),
        typeof(FinishDissolutionCommand),
        typeof(TranslateTextCommand));

    [Theory]
    [MemberData(nameof(DocumentCommands))]
    public void Every_command_that_writes_again_or_removes_a_document_or_a_pain_point_declares_the_documents_and_the_translations(Type type)
    {
        var content = ContentOf(type);
        Assert.True(content.HasFlag(WorkspaceContent.Documents | WorkspaceContent.Translations), $"{type.Name} declares {content}");
    }

    /// <summary>The content is a constant of the type: an instance without its constructor is enough to read it.</summary>
    private static WorkspaceContent ContentOf(Type type) =>
        (WorkspaceContent)type.GetProperty(nameof(UpdateLaneCommand.Content))!.GetValue(RuntimeHelpers.GetUninitializedObject(type))!;
}
