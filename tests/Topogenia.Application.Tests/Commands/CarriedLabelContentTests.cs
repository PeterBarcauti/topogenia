// CarriedLabelContentTests.cs
// Every command whose call of the domain carries the label of a flow declares the translations it follows (ADR 119).

using System.Runtime.CompilerServices;
using Topogenia.Application.Assistant;
using Topogenia.Application.Dissolutions;
using Topogenia.Application.Exchange;
using Topogenia.Application.Ports;
using Topogenia.Application.Selection;
using Topogenia.Application.Steps;

namespace Topogenia.Application.Tests.Commands;

public sealed class CarriedLabelContentTests
{
    /// <summary>
    /// The commands whose call of the domain stitches, groups, dissolves, pastes, inserts or applies a proposal: the label a
    /// flow carries follows the language of its source, read in the translations. The workspace of the template loads them
    /// today through the view of the map; the declaration keeps them loaded the day the view reads less.
    /// </summary>
    public static TheoryData<Type> CarryingCommands() => new(
        typeof(DeleteStepCommand),
        typeof(DeleteSelectionCommand),
        typeof(GroupSelectionCommand),
        typeof(DissolveCommand),
        typeof(TransferBlockCommand),
        typeof(PasteCommand),
        typeof(InsertStepCommand),
        typeof(ApplyProposalCommand),
        typeof(InsertPmapCommand),
        typeof(ReplaceDetailCommand),
        typeof(PhotoDetailCommand));

    [Theory]
    [MemberData(nameof(CarryingCommands))]
    public void Every_command_that_carries_a_label_declares_the_translations(Type type)
    {
        // Content is a constant of the type: an instance without its constructor is enough to read it.
        var command = RuntimeHelpers.GetUninitializedObject(type);
        var content = (WorkspaceContent)type.GetProperty("Content")!.GetValue(command)!;
        Assert.True(content.HasFlag(WorkspaceContent.Translations), $"{type.Name} declares {content}");
    }
}
