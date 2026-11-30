// ContentMarks.cs
// The two fingerprints of the format 2.5 (ADR 128): the mark of the frozen content of a milestone, made on its kept texts without reading their JSON, and the content fingerprint of a package, made on its manifest as it is in the file.

using System.Text;
using System.Text.Json;
using Topogenia.Application.Ports;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Milestones;

namespace Topogenia.Interchange.Packages;

/// <summary>
/// The mark of a frozen content (format 2.3) and the content fingerprint of a package (format 2.4), each a single function
/// for the writing and the reading, so that the two can never differ.
/// </summary>
public static class ContentMarks
{
    /// <summary>The documents of a frozen content in the order of the format; the last one, rules.json, is the only optional one.</summary>
    public static IReadOnlyList<string> Documents { get; } =
        [PackageFormat.Project, PackageFormat.Maps, PackageFormat.Sheets, PackageFormat.Documents, PackageFormat.PainPoints, PackageFormat.Translations, PackageFormat.Rules];

    /// <summary>The versions of the format a frozen content may follow: those that write milestones.</summary>
    public static IReadOnlyList<string> ContentVersions { get; } = [PackageFormat.Version];

    private static readonly UTF8Encoding Strict = new(encoderShouldEmitUTF8Identifier: false, throwOnInvalidBytes: true);

    /// <summary>
    /// The mark of a content from its texts alone, never by reading their JSON (format 2.3): the SHA-256 of the lines
    /// <c>name sha256</c>, LF, of its documents in the order of the format whatever the order given, and the sum of their
    /// UTF-8 bytes. A name unknown or given twice, a required document absent, a text empty or that does not encode (a lone
    /// surrogate) refuse with PAQUET_INVALIDE, reason <c>hash</c>, on milestones.json; a version later than those of this
    /// reader with PAQUET_TROP_RECENT, an unknown one with PAQUET_INVALIDE, reason <c>format</c>.
    /// </summary>
    public static ContentMark Mark(FrozenContent content)
    {
        ArgumentNullException.ThrowIfNull(content);
        EnsureVersion(content.FormatVersion);
        ArgumentNullException.ThrowIfNull(content.Documents);
        var byName = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var document in content.Documents)
        {
            if (document is null || !Documents.Contains(document.Path, StringComparer.Ordinal) || string.IsNullOrEmpty(document.Content)
                || !byName.TryAdd(document.Path, document.Content))
                throw Fault();
        }
        if (Documents.Take(Documents.Count - 1).Any(name => !byName.ContainsKey(name)))
            throw Fault();
        var lines = new StringBuilder();
        long bytes = 0;
        foreach (var name in Documents.Where(byName.ContainsKey))
        {
            var encoded = Encoded(byName[name]);
            bytes += encoded.LongLength;
            lines.Append(name).Append(' ').Append(PackageWriter.Sha256(encoded)).Append('\n');
        }
        return new ContentMark(PackageWriter.Sha256(Encoding.UTF8.GetBytes(lines.ToString())), bytes);
    }

    /// <summary>
    /// The content fingerprint of a package (format 2.4): the SHA-256 of the lines <c>path sha256</c>, LF, of the entries
    /// of its manifest in their order, read from the bytes of the manifest as they are in the archive, before any
    /// conversion; it does not depend on <c>exportedAt</c>. The manifest is one that the reader has already checked.
    /// </summary>
    public static string PackageFingerprint(byte[] manifest)
    {
        ArgumentNullException.ThrowIfNull(manifest);
        using var document = JsonDocument.Parse(manifest);
        var lines = new StringBuilder();
        foreach (var entry in document.RootElement.GetProperty("entries").EnumerateArray())
            lines.Append(entry.GetProperty("path").GetString()).Append(' ').Append(entry.GetProperty("sha256").GetString()).Append('\n');
        return PackageWriter.Sha256(Encoding.UTF8.GetBytes(lines.ToString()));
    }

    private static byte[] Encoded(string text)
    {
        try
        {
            return Strict.GetBytes(text);
        }
        catch (EncoderFallbackException)
        {
            throw Fault();
        }
    }

    private static void EnsureVersion(string? version)
    {
        if (version is not null && ContentVersions.Contains(version, StringComparer.Ordinal))
            return;
        if (Version.TryParse(version, out var parsed) && parsed > Version.Parse(PackageFormat.Version))
            throw new DomainException(ErrorCodes.PackageTooRecent, RefusalKind.Invalid, new Dictionary<string, object?>
            {
                ["version"] = version,
                ["supported"] = PackageFormat.Version,
            });
        throw PackageReader.Invalid("format", PackageFormat.Milestones);
    }

    private static DomainException Fault() => PackageReader.Invalid("hash", PackageFormat.Milestones);
}
