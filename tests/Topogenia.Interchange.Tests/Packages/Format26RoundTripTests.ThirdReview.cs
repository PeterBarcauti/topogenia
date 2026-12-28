// Format26RoundTripTests.ThirdReview.cs
// The defect the third review of the package 2.6 named (lot 13, M-NEW-1), replayed here: two notes or two documents that only a part of what is written of them tells apart keep the same file, so the same fingerprint, whatever the identifiers an import gives them.

using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Interchange.Packages;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Interchange.Tests.Packages;

public sealed partial class Format26RoundTripTests
{
    /// <summary>The package written, imported under identifiers that grow then under identifiers that come in the reverse order, and written again: the same file each time.</summary>
    private static void AssertSameFileWhateverTheIdentifiers(ReopeningProject project)
    {
        var written = Write(project);
        var files = new PackageFiles(written.Content);
        foreach (var descending in new[] { false, true })
        {
            var (again, contents) = Imported(written.Content, project.Sample, descending);
            var back = Write(again, project.Sample.Logins, new PackageOptions(false) { AttachmentContents = contents }, minutes: 900);
            var others = new PackageFiles(back.Content);
            foreach (var path in files.Paths.Where(path => path.EndsWith(".json", StringComparison.Ordinal) && path != PackageFormat.Manifest))
                Assert.Equal(files.Text(path), others.Text(path));
            Assert.Equal(written.ContentSha256, back.ContentSha256);
        }
        Assert.Equal(written.ContentSha256, Write(project.Sample.ShuffledWorkspace(), project.Sample.Logins, Options(project)).ContentSha256);
    }

    /// <summary>Two notes of the same anchor, rank, instant and text, told apart by what else is written of them, or by their translation alone.</summary>
    [Theory]
    [InlineData("ink")]
    [InlineData("offset")]
    [InlineData("review")]
    [InlineData("translation")]
    [InlineData("translation-to-review")]
    public void Notes_of_the_same_place_and_text_write_the_same_file_whatever_the_identifiers(string difference)
    {
        var project = new ReopeningProject();
        var model = project.StepNote with { Text = "À vérifier", SortOrder = 7, OffsetX = 10, OffsetY = 10, InkColor = NoteInkColor.Red, NeedsReview = false };
        // The identifiers are set against the order of what tells the notes apart.
        var first = model with { Id = Guid.Parse("26500000-0000-0000-0000-0000000000ff") };
        var second = model with { Id = Guid.Parse("26500000-0000-0000-0000-000000000001") };
        var (one, other) = (English(TranslationObject.Note, first.Id, TranslationField.Text, "To check", project),
            English(TranslationObject.Note, second.Id, TranslationField.Text, "To check", project));
        switch (difference)
        {
            case "ink": first = first with { InkColor = NoteInkColor.Black }; break;
            case "offset": first = first with { OffsetX = -40 }; break;
            case "review": first = first with { NeedsReview = true }; break;
            case "translation": one = one with { Text = "Check the timing" }; break;
            default: one = one with { Stale = true }; break;
        }
        project.Sample.Add(first).Add(second).Add(one).Add(other);

        AssertSameFileWhateverTheIdentifiers(project);
    }

    /// <summary>Two documents of the same name and the same fields, told apart by the step that uses them, or by the witness of their translation alone.</summary>
    [Theory]
    [InlineData("use")]
    [InlineData("translation-to-review")]
    public void Documents_of_the_same_name_and_fields_write_the_same_file_whatever_the_identifiers(string difference)
    {
        var project = new ReopeningProject();
        var sample = project.Sample;
        var model = project.Document;
        var first = model with { Id = Guid.Parse("26500000-0000-0000-0000-0000000000ff"), Name = "Bordereau" };
        var second = model with { Id = Guid.Parse("26500000-0000-0000-0000-000000000001"), Name = "Bordereau" };
        var (one, other) = (English(TranslationObject.Document, first.Id, TranslationField.Name, "Slip", project),
            English(TranslationObject.Document, second.Id, TranslationField.Name, "Slip", project));
        sample.Add(first).Add(second);
        if (difference == "use")
        {
            var users = sample.Records.OfType<Step>().Where(step => step.DeletedAt is null && step.MapId == sample.Records.OfType<Step>().Single(found => found.Id == model.StepId).MapId
                && step.Id != model.StepId).OrderBy(step => step.Code, StringComparer.Ordinal).Take(2).ToList();
            Assert.Equal(2, users.Count);
            sample.Add(new DocumentUse(first.Id, users[1].Id, null, null, null, SampleProject.At(96), sample.Alice, null, null));
            sample.Add(new DocumentUse(second.Id, users[0].Id, null, null, null, SampleProject.At(96), sample.Alice, null, null));
        }
        else
            one = one with { Stale = true };
        sample.Add(one).Add(other);

        AssertSameFileWhateverTheIdentifiers(project);
    }
}
