// EmptyLabelTranslationTests.cs
// A flow whose label was emptied keeps its manual translations « to review » for a new label (lot 13, arbitration of m4): neither the package, nor the frozen content of a milestone written by the same entries, nor a .pmap copy carries them while the label is empty.

using System.Text.Json.Nodes;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Interchange.Packages;
using Topogenia.Interchange.Pmap;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Interchange.Tests.Packages;

public sealed class EmptyLabelTranslationTests
{
    /// <summary>The sample with a manual English translation on a labelled flow of the root map, its label emptied or kept, and the codes of its two ends.</summary>
    private static (SampleProject Sample, string Source, string Target) Sample(bool emptied)
    {
        var sample = new SampleProject();
        var workspace = sample.Workspace();
        var flow = workspace.FlowsOf(sample.RootMap).First(flow => flow.Label is not null);
        var (source, target) = (workspace.Step(flow.SourceStepId)!.Code, workspace.Step(flow.TargetStepId)!.Code);
        sample.Add(new Translation(TranslationObject.Flow, flow.Id, TranslationField.Label, "en", "if so", TranslationSource.Manual, SampleProject.At(95),
            sample.Alice) { Stale = emptied });
        if (emptied)
            sample.With(record => record is Flow labelled && labelled.Id == flow.Id ? labelled with { Label = null } : record);
        return (sample, source, target);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void The_translations_of_a_flow_are_carried_only_while_it_has_a_label(bool emptied)
    {
        var (sample, source, target) = Sample(emptied);

        var entries = PackageWriter.Entries(sample.Workspace(), new Dictionary<Guid, string>(), new PackageOptions(WithoutPeople: true));
        var translations = JsonNode.Parse(entries.Single(entry => entry.Path == PackageFormat.Translations).Content)!["translations"]!.AsArray();
        var inPackage = translations.Any(item => (string?)item!["object"] == Codes.Of(TranslationObject.Flow) && (string?)item["language"] == "en"
            && (string?)item["flow"]?["source"] == source && (string?)item["flow"]?["target"] == target);
        var copied = PmapOutline.Of(sample.Workspace(), new PmapOutlineOptions(false)).Document.Map.Flows
            .Single(flow => flow.Source == source && flow.Target == target);

        Assert.Equal(!emptied, inPackage);
        Assert.Equal(!emptied, copied.Translations.ContainsKey("en"));
    }
}
