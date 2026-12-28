// ReplayedTranslationsTests.cs
// The translations beside an undo and a redo: every text that takes translations is read, so that one added later is not forgotten, and a flow whose label changes place with its translation loses none of the others.

using System.Runtime.CompilerServices;
using Topogenia.Application.Flows;
using Topogenia.Application.OperationLog;
using Topogenia.Application.Tests.Support;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;

namespace Topogenia.Application.Tests.OperationLog;

public sealed class ReplayedTranslationsTests
{
    [Fact]
    public void Every_text_that_takes_translations_is_read_on_the_record_that_bears_it()
    {
        var read = ChangeSetJson.RecordTypes.Values
            .SelectMany(type => ReplayedTranslations.TextsOf((IRecord)RuntimeHelpers.GetUninitializedObject(type)))
            .Select(text => (text.Type, text.Field)).ToList();
        var translated = Enum.GetValues<TranslationObject>().SelectMany(type => TranslationRules.FieldsOf(type).Select(field => (type, field)));
        Assert.Equal(translated.Order(), read.Order());
    }

    [Fact]
    public void A_record_without_a_translated_text_and_no_record_at_all_have_none()
    {
        Assert.Empty(ReplayedTranslations.TextsOf((IRecord)RuntimeHelpers.GetUninitializedObject(typeof(StepRaci))));
        Assert.Empty(ReplayedTranslations.TextsOf(null));
    }

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    /// <summary>A flow from a step in French to a step in English, « oui », translated by hand into English and by a machine into German.</summary>
    private static (TestProject Project, Guid Flow) LabelledFlow()
    {
        var project = new TestProject();
        var (french, english) = (project.Step(0), project.Step(1));
        project.Database.Add(project.Database.Get<Step>(Step.KeyOf(english)) with { SourceLanguage = "en" });
        var flow = project.Flow(french, english);
        project.Database.Add(project.Database.Get<Flow>(Flow.KeyOf(flow)) with { Label = "oui" });
        Say(project, flow, "en", "yes", TranslationSource.Manual);
        Say(project, flow, "de", "ja", TranslationSource.Auto);
        return (project, flow);
    }

    private static void Say(TestProject project, Guid flow, string language, string text, TranslationSource source) =>
        project.Database.Add(new Translation(TranslationObject.Flow, flow, TranslationField.Label, language, text, source, TestProject.Now, project.Facilitator.Id));

    private static string Shown(TestProject project, Guid flow) => string.Join(" | ", project.Database.All<Translation>().Where(translation => translation.ObjectId == flow)
        .OrderBy(translation => translation.Language, StringComparer.Ordinal).Select(translation => $"{translation.Language} {translation.Text}{(translation.Stale ? " stale" : string.Empty)}")
        .Prepend(project.Database.Get<Flow>(Flow.KeyOf(flow)).Label));

    [Fact]
    public async Task A_flow_reversed_whose_label_became_its_translation_is_undone_and_redone_with_its_other_translations()
    {
        var (project, flow) = LabelledFlow();
        await project.Runner.RunAsync(new ReverseFlowCommand(flow), Token);
        Assert.Equal("yes | de ja | fr oui", Shown(project, flow));

        await project.Runner.RunAsync(new UndoCommand(project.RootMapId), Token);
        Assert.Equal("oui | de ja | en yes", Shown(project, flow));

        await project.Runner.RunAsync(new RedoCommand(project.RootMapId), Token);
        Assert.Equal("yes | de ja | fr oui", Shown(project, flow));
    }

    /// <summary>The former label typed again since the reversal: the undo would leave a translation into the language of the label, so the core refuses it as before.</summary>
    [Fact]
    public async Task A_flow_reversed_whose_former_label_was_typed_again_is_not_undone()
    {
        var (project, flow) = LabelledFlow();
        await project.Runner.RunAsync(new ReverseFlowCommand(flow), Token);
        Say(project, flow, "fr", "d'accord", TranslationSource.Manual);

        var refusal = await Assert.ThrowsAsync<DomainException>(() => project.Runner.RunAsync(new UndoCommand(project.RootMapId), Token));

        Assert.Equal(ErrorCodes.OperationOutdated, refusal.Code);
        Assert.Equal("yes | de ja | fr d'accord", Shown(project, flow));
    }
}
