// AttachmentContents26.cs
// The binary entries of the package 2.6 (lot 13, cadrage 5.2) against what cites them: each content cited once present, none present uncited, each one an image of the type, the size and the size in pixels its headers say.

using System.Text.Json.Nodes;
using Topogenia.Application.Exchange;
using Topogenia.Domain.Attachments;

namespace Topogenia.Interchange.Packages;

/// <summary>
/// The guard of the contents of attachments of a package, one function for the writing and the reading so that the two
/// never differ. A content is cited by a header of attachments.json, or by a header of the frozen content of a milestone
/// (<c>content.attachments</c>): the contents present are exactly the contents cited (a missing or a foreign one is
/// PAQUET_INVALIDE, reason <c>entries</c>, on its binary entry). Each content is read by the pure reader of image
/// headers: its first bytes are those of a PNG, a JPEG or a WebP, its sides are within 32 768 pixels, and its size in
/// bytes, its type and its size in pixels are those of every header that cites it (otherwise reason <c>image</c>): a
/// program renamed as an image, an image larger than it says, a header that lies never enter. The name of the entry
/// against the SHA-256 of its bytes is the reader's (reason <c>hash</c>).
/// </summary>
internal static class AttachmentContents26
{
    /// <summary>The reason of a content that is no image of the type and the size its headers say.</summary>
    public const string ImageReason = "image";

    /// <summary>What the entries of a package cite, by mark: the headers of the project, then those of each frozen content of a milestone.</summary>
    public static IReadOnlyDictionary<string, IReadOnlyList<CitedContent>> CitedBy(IReadOnlyDictionary<string, JsonObject> content)
    {
        ArgumentNullException.ThrowIfNull(content);
        var cited = new List<CitedContent>();
        if (content.TryGetValue(PackageFormat.Attachments, out var attachments))
            cited.AddRange(NoteEntries.Cited(attachments, new ImportJson(PackageFormat.Attachments)));
        if (content.TryGetValue(PackageFormat.Milestones, out var milestones))
        {
            var json = new ImportJson(PackageFormat.Milestones);
            foreach (var milestone in json.Items(milestones, "milestones"))
            {
                if (milestone["content"]?["attachments"] is JsonObject frozen)
                    cited.AddRange(NoteEntries.Cited(frozen, json));
            }
        }
        return cited.GroupBy(item => item.Sha256, StringComparer.Ordinal)
            .ToDictionary(group => group.Key, group => (IReadOnlyList<CitedContent>)[.. group], StringComparer.Ordinal);
    }

    /// <summary>Refuses the package whose contents present are not exactly the contents cited, or one of them is not the image its headers say.</summary>
    public static void Ensure(IReadOnlyDictionary<string, JsonObject> content, IReadOnlyDictionary<string, byte[]> contents)
    {
        ArgumentNullException.ThrowIfNull(contents);
        var cited = CitedBy(content);
        if (cited.Keys.Order(StringComparer.Ordinal).FirstOrDefault(mark => !contents.ContainsKey(mark)) is { } missing)
            throw PackageReader.Invalid("entries", PackageFormat.ContentPath(missing));
        if (contents.Keys.Order(StringComparer.Ordinal).FirstOrDefault(mark => !cited.ContainsKey(mark)) is { } foreign)
            throw PackageReader.Invalid("entries", PackageFormat.ContentPath(foreign));
        foreach (var (mark, bytes) in contents.OrderBy(pair => pair.Key, StringComparer.Ordinal))
        {
            if (!IsImageOf(bytes, cited[mark]))
                throw PackageReader.Invalid(ImageReason, PackageFormat.ContentPath(mark));
        }
    }

    /// <summary>Whether the bytes are an image within the bounds, of the size, the type and the size in pixels each header that cites it says.</summary>
    private static bool IsImageOf(byte[] bytes, IReadOnlyList<CitedContent> headers)
    {
        if (bytes.LongLength is < 1 or > AttachmentRules.ContentBytesMax || ImageHeaders.Read(bytes) is not { IsWithinBounds: true } image)
            return false;
        return headers.All(header => header.Bytes == bytes.LongLength && header.MediaType == image.MediaType
            && header.WidthPx == image.WidthPx && header.HeightPx == image.HeightPx);
    }
}
