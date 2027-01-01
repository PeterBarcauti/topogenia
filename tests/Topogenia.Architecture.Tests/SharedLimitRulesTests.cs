// SharedLimitRulesTests.cs
// What the page repeats from the host stays what the host enforces: the ceilings it checks before anything is sent, the ceilings the dialog of the joined images announces (M-26-2), and the one rule that says a project is translated into a language, its sheets and its notes counted with its maps (M-24-1).

using System.Globalization;
using System.Text.RegularExpressions;
using Topogenia.Application.Assistant;
using Topogenia.Domain.Attachments;
using Topogenia.Domain.Notes;
using Topogenia.Domain.Translations;
using Topogenia.Host.Api.Assistant;
using Topogenia.Host.Api.Exchange;
using Topogenia.Host.Api.Translations;

namespace Topogenia.Architecture.Tests;

/// <summary>
/// The page repeats some ceilings of the host because it needs them before any request: a pasted answer read offline, an
/// image reduced in the browser, a workbook opened. No compiler sees both sides; these rules read the constant of the
/// TypeScript as text and compare it with the constant of the C# as it is compiled. The quota of the images of a project
/// is not among them: it counts images the page does not know (milestones, deletions kept), so the host alone judges it.
/// </summary>
public sealed partial class SharedLimitRulesTests
{
    private const string Files = "web/src/features/project/files/";

    private const string Dialog = "web/src/features/map/attachments/AttachmentsDialog.tsx";

    /// <summary>The one file that shows the maps, the sheets and the notes apart: it reads each count on purpose.</summary>
    private const string EachPartApart = "web/src/features/translations/LanguageCoverage.tsx";

    /// <summary>The one file of the rule itself: `isTranslatedInto`, the language shown at the opening and the share of the maps.</summary>
    private const string TheRule = "web/src/shared/state/processLanguage.ts";

    /// <summary>The one file that adds the three parts up, each under the name `counts`.</summary>
    private const string PartsAdded = "web/src/features/translations/OriginLanguage.tsx";

    [GeneratedRegex(@"\bexport const (?<name>\w+) = (?<factors>[0-9_]+(?:\s*\*\s*[0-9_]+)*);")]
    private static partial Regex ExportedNumber();

    [GeneratedRegex(@"\b(?<holder>\w+)\??\.written(?:\?\.)?\[")]
    private static partial Regex CountRead();

    /// <summary>A whole number or a product of whole numbers, each short enough for a size.</summary>
    [GeneratedRegex(@"(?<![\w.*])(?<!\*\s)[0-9][0-9_]{0,11}(?:\s*\*\s*[0-9][0-9_]{0,4}){0,2}(?![\w.])")]
    private static partial Regex WrittenNumber();

    private static string Read(string file) => File.ReadAllText(Path.Combine(RepositoryFiles.Root, file));

    private static long Product(string factors) =>
        factors.Split('*').Aggregate(1L, (product, factor) => product * long.Parse(factor.Replace("_", "", StringComparison.Ordinal).Trim(), CultureInfo.InvariantCulture));

    /// <summary>The whole numbers that a TypeScript text exports under a name, written plain, with separators or as a product.</summary>
    private static long[] Exported(string text, string name) =>
        [.. ExportedNumber().Matches(text).Where(match => match.Groups["name"].Value == name).Select(match => Product(match.Groups["factors"].Value))];

    /// <summary>The whole numbers and the products of whole numbers that a TypeScript text writes, under a name or not.</summary>
    private static IEnumerable<long> Written(string text) => WrittenNumber().Matches(text).Select(match => Product(match.Value));

    /// <summary>
    /// The counts of a language read by hand on the languages of a project: the maps alone, its sheets and its notes
    /// forgotten. Whether a project is translated is asked of `isTranslatedInto`, its lacks of `missingIn`.
    /// </summary>
    private static IEnumerable<string> CountsReadByHand(string file, string text) =>
        file is EachPartApart or TheRule ? []
            : CountRead().Matches(text)
                .Where(match => file != PartsAdded || match.Groups["holder"].Value != "counts")
                .Select(match => $"{file}: {match.Value}");

    [Theory]
    [InlineData(Files + "captureResponse.ts", "MAP_NOTES_MAX", (long)MapNoteRules.MaxPerMap)]
    [InlineData(Files + "captureResponse.ts", "FILE_NOTES_MAX", (long)MapNoteRules.MaxPerProject)]
    [InlineData("web/src/features/map/model/notes.ts", "NOTE_MAX", (long)MapNoteRules.TextMax)]
    [InlineData("web/src/features/map/model/notes.ts", "NOTE_OFFSET_MAX", (long)MapNoteRules.OffsetMax)]
    [InlineData(Files + "captureImage.ts", "ATTACHMENT_BYTES_MAX", AttachmentRules.ContentBytesMax)]
    [InlineData(Files + "captureImage.ts", "ATTACHMENT_SIDE_MAX", (long)AttachmentRules.DimensionMax)]
    [InlineData(Files + "captureImage.ts", "PHOTO_SIDE_MAX", (long)CapturePhotoRules.SideMax)]
    [InlineData(Files + "captureImage.ts", "PHOTO_PIXELS_MAX", CapturePhotoRules.PixelsMax)]
    [InlineData(Files + "captureImage.ts", "PHOTO_BYTES_MAX", AssistantPanelApi.BodyLimit)]
    [InlineData("web/src/features/translations/model/workbookRows.ts", "ROWS_MAX", (long)TranslationImport.MaxRows)]
    [InlineData(Files + "collection.ts", "OPENED_BYTES_MAX", PmapApi.OpeningLimit)]
    [InlineData("web/src/features/map/panels/insertPmapForm.ts", "INSERTED_BYTES_MAX", PmapApi.OpeningLimit)]
    public void The_page_repeats_the_ceiling_that_the_host_enforces(string file, string name, long enforced) =>
        Assert.Equal([enforced], Exported(Read(file), name));

    /// <summary>
    /// A workbook of translations is read by the page under the ceiling of an opened file, and its texts are then sent as
    /// JSON, longer than the compressed workbook: the host takes at least as much, else it would refuse what the page took.
    /// </summary>
    [Fact]
    public void The_host_takes_the_translations_of_every_workbook_that_the_page_opens() =>
        Assert.InRange(ProjectTranslationApi.BodyLimit, PmapApi.OpeningLimit, long.MaxValue);

    /// <summary>
    /// The filling of a detail from a photo sends the answer with the photos it was read on (3.7, lot B): its body takes
    /// what a capture (the photos) and an opening (the file) take together, 42 MiB, else photos that passed the reading
    /// would be refused with their answer at the last click.
    /// </summary>
    [Fact]
    public void The_filling_of_a_detail_from_a_photo_takes_the_photos_of_a_capture_and_the_file_of_an_opening_together()
    {
        Assert.Equal(AssistantCaptureApi.BodyLimit + PmapApi.OpeningLimit, PhotoDetailApi.BodyLimit);
        Assert.Equal(42L * 1024 * 1024, PhotoDetailApi.BodyLimit);
        Assert.Equal((32L * 1024 * 1024, 10L * 1024 * 1024), (AssistantCaptureApi.BodyLimit, PmapApi.OpeningLimit));
    }

    [Fact]
    public void The_quota_of_the_images_of_a_project_is_not_repeated_in_the_page()
    {
        var repeated = RepositoryFiles.Enumerate(["web/src/app", "web/src/features", "web/src/shared"], ".ts", ".tsx")
            .Where(file => Written(File.ReadAllText(file)).Contains(AttachmentRules.VolumeBytesMax))
            .Select(RepositoryFiles.Relative);
        Assert.Empty(repeated);
    }

    [Theory]
    [InlineData("const VOLUME = 60 * 1024 * 1024;", true)]
    [InlineData("const V = 60 * 1_024 * 1_024;", true)]
    [InlineData("if (size > 62_914_560) refuse();", true)]
    [InlineData("export const A = 10 * 1024 * 1024;", false)]
    public void A_quota_written_as_a_product_or_as_a_number_is_found(string text, bool found) =>
        Assert.Equal(found, Written(text).Contains(AttachmentRules.VolumeBytesMax));

    /// <summary>
    /// M-26-2: the dialog announced the side and the weight of a photo of a board (16 384 px, 40 MB before it is reduced)
    /// for an image the host refuses above 10 MB and takes up to 32 768 px.
    /// </summary>
    [Fact]
    public void The_dialog_of_the_joined_images_announces_their_own_ceilings()
    {
        var text = Read(Dialog);
        Assert.Contains("ATTACHMENT_SIDE_MAX", text, StringComparison.Ordinal);
        Assert.Contains("ATTACHMENT_BYTES_MAX", text, StringComparison.Ordinal);
        Assert.DoesNotContain("PHOTO_SIDE_MAX", text, StringComparison.Ordinal);
        Assert.DoesNotContain("PHOTO_BYTES_MAX", text, StringComparison.Ordinal);
    }

    [Fact]
    public void No_screen_reads_by_hand_whether_a_project_is_translated()
    {
        var offenders = RepositoryFiles.Enumerate(["web/src/app", "web/src/features", "web/src/shared"], ".ts", ".tsx")
            .Where(file => !file.Contains(".test.", StringComparison.Ordinal))
            .SelectMany(file => CountsReadByHand(RepositoryFiles.Relative(file), File.ReadAllText(file)));
        Assert.Empty(offenders);
    }

    /// <summary>The three readings of M-24-1 as they were written, and what the three exempted files may write.</summary>
    [Theory]
    [InlineData("web/src/app/ProcessLanguageMenu.tsx", "translated: others.filter((code) => (languages.written[code] ?? 0) > 0),", true)]
    [InlineData("web/src/features/map/state/actions/translations.ts", "(map.languages.written[language] ?? 0) > 0", true)]
    [InlineData(PartsAdded, "return coverage.total - (coverage.written[language] ?? 0);", true)]
    [InlineData("web/src/features/map/panels/Any.tsx", "languages?.written?.[code]", true)]
    [InlineData("web/src/features/map/panels/Any.tsx", "counts.written[code]", true)]
    [InlineData(PartsAdded, "counts.total - (counts.written[language] ?? 0)", false)]
    [InlineData(EachPartApart, "counts.written[language]", false)]
    [InlineData(TheRule, "(counts?.written[language] ?? 0) > 0", false)]
    [InlineData("web/src/shared/state/Any.ts", "(languages.written[code] ?? 0) > 0", true)]
    [InlineData("web/src/features/map/nodes/Pictos.tsx", "shownText(description, written?.[id], language)", false)]
    [InlineData("web/src/app/ProcessLanguageMenu.tsx", "others.filter((code) => isTranslatedInto(languages, code))", false)]
    public void A_count_read_by_hand_is_found(string file, string text, bool found) =>
        Assert.Equal(found, CountsReadByHand(file, text).Any());

    [Theory]
    [InlineData("export const A = 500;", 500L)]
    [InlineData("export const A = 32_768;", 32_768L)]
    [InlineData("export const A = 10 * 1024 * 1024;", 10_485_760L)]
    public void A_ceiling_is_read_as_it_is_written(string text, long value) => Assert.Equal([value], Exported(text, "A"));

    [Theory]
    [InlineData("const A = 500;")]
    [InlineData("export const A = B * 1024;")]
    [InlineData("export const AB = 500;")]
    public void A_ceiling_that_cannot_be_read_is_not_taken_for_one(string text) => Assert.Empty(Exported(text, "A"));
}
