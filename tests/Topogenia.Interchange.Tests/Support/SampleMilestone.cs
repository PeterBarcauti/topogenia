// SampleMilestone.cs
// The milestone « Avant l'atelier » of the samples (3.6, lot 6, ADR 156 point 15): the older state it freezes, where the step of the trash is still live, its frozen content and its header, given to the export of the samples only.

using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Values;
using Topogenia.Interchange.Packages;

namespace Topogenia.Interchange.Tests.Support;

/// <summary>
/// The milestone of the samples, opt-in: <see cref="SampleProject"/> does not change, nor the tests that use it; the tests
/// of the samples give it to the export of samples/ (<see cref="PackageOptions.MilestoneContents"/>). The state it freezes
/// is the sample before the workshop: the step E015 (« Archive the paper » in English), in the trash today, still live
/// with what its deletion took away (its lane C07 and its flow from E004), its sheet validated with a duration, so that
/// every role reads the same workload before, its document, and its pain point I004 (« Lost paper » in English) open with
/// lost hours, with the action plan the sample gives it (action, owner, due date), which the summary sheet reads here;
/// nothing else. Its name is the text each dictionary gives to the photo of the sample: no new text for the milestone.
/// </summary>
public static class SampleMilestone
{
    /// <summary>The identifier of its header in the workspace of the sample, the key of its frozen content.</summary>
    public static readonly Guid Id = new("00000000-0000-0000-0000-00000000a015");

    /// <summary>The French text of its name, the key of every dictionary of the samples, the one of the photo.</summary>
    public const string Name = "Avant l'atelier";

    /// <summary>The number of the code of the step the state before still holds.</summary>
    public const string ArchiveStep = "E015";

    /// <summary>The minutes of a case of that step, on its validated sheet, before.</summary>
    public const decimal Minutes = 5m;

    /// <summary>The hours its pain point loses a month, before.</summary>
    public const decimal LostHours = 1.5m;

    /// <summary>The version validated of the sheet of that step, before.</summary>
    private static readonly Guid VersionId = new("00000000-0000-0000-0000-00000000a016");

    private static readonly IFrozenContents Format = new FrozenContentFormat();

    /// <summary>When the milestone was set: before the step went to the trash (the batch of the trash, minute 95 of the sample).</summary>
    public static DateTime SetAt => SampleProject.At(94);

    /// <summary>The sample written in a language, its contents translated as those of the shipped samples are, or not.</summary>
    private static SampleProject Written(string language, bool translated)
    {
        var sample = new SampleProject(language: language);
        return translated ? sample.WithContentsTranslated() : sample;
    }

    /// <summary>
    /// The sample before the workshop, written in <paramref name="language"/>, a language of <see cref="SampleProjectLanguages"/>,
    /// its contents <paramref name="translated"/> into its second language or not.
    /// </summary>
    public static SampleProject Before(string language, bool translated = true)
    {
        var sample = Written(language, translated);
        var step = sample.Steps[ArchiveStep];
        var batch = sample.Records.OfType<Step>().Single(record => record.Id == step).DeletionBatchId;
        var sheet = sample.Records.OfType<StepSheet>().Single(record => record.StepId == step);
        sample.With(record => record switch
        {
            ISoftDeletable deleted when deleted.DeletionBatchId == batch => deleted.WithDeletion(null, null),
            StepSheet own when own.Id == sheet.Id => own with { Status = SheetStatus.Validated, Frequency = Frequency.PerCase, DurationMinutes = Minutes },
            PainPoint point when point.StepId == step => point with { Status = PainPointStatus.Reported, LostHoursPerMonth = LostHours },
            _ => record,
        });
        var content = new SheetContent(sheet.Actor, null, null, Frequency.PerCase, Minutes, [], null);
        return sample.Add(new StepSheetVersion(VersionId, sheet.Id, 1, SheetJson.Freeze(content), Frequency.PerCase, Minutes, sample.Alice, sheet.CreatedAt)
        {
            SourceLanguage = sheet.SourceLanguage,
        });
    }

    /// <summary>
    /// The sample written in <paramref name="language"/> with the header of its milestone, and the frozen content of the
    /// state before, as the export carries it: the shipped sample, whose contents are translated, now as before. Not
    /// <paramref name="translated"/>, the sample as it was before the 3.6, its milestone frozen in 2.5.
    /// </summary>
    public static (SampleProject Sample, IReadOnlyDictionary<Guid, FrozenContent> Contents) Of(string language, bool translated = true)
    {
        var content = Format.Freeze(new FreezeRequest(Before(language, translated).Workspace(), [], [], []));
        var mark = Format.Mark(content);
        var sample = Written(language, translated);
        var name = SampleProjectLanguages.Of(language).Of(Name);
        sample.Add(new Milestone(Id, sample.Project, name, null, MilestoneKind.Milestone, mark.Sha256, mark.Bytes, SetAt, sample.Alice, null, null, 1));
        return (sample, new Dictionary<Guid, FrozenContent> { [Id] = content });
    }
}
