// ExchangeApi.cs
// The routes of the exchange package turned into their requests: the export of a project, the preview and the import, whose options and right are checked before the package is read (spec 7, 3.6).

using System.Globalization;
using System.Text.Json.Serialization;
using Topogenia.Application.Exchange;
using Topogenia.Application.Ports;
using Topogenia.Domain.Errors;

namespace Topogenia.Host.Api.Exchange;

/// <summary>
/// `POST /api/projects/{id}/export`: <c>without_people</c> is required (spec 5.4: an absent field is an error, never a
/// silent default); the interface checks it by default (AR-34). <c>with_milestones</c> is optional and true when absent
/// (3.5, ADR 127: the default decided for the milestones, which the interface always sends). <c>compatible_35</c> is
/// optional and false when absent (3.6, lot 13, Q4): the format is then the oldest that holds the whole project.
/// </summary>
public sealed record ExportPackageBody(bool? WithoutPeople, bool? WithMilestones = null, [property: JsonPropertyName("compatible_35")] bool? Compatible35 = null)
{
    /// <summary>The choices of the export; CHAMP_OBLIGATOIRE without <c>without_people</c>.</summary>
    public ExportChoices Choices() => new(ApiInput.Required(WithoutPeople, "without_people"), WithMilestones ?? true, Compatible35 ?? false);
}

/// <summary>
/// Reads the bodies of the exchange routes and runs their requests. An import carries the package itself as its body
/// (`application/octet-stream`, 120 MiB at most since the format 2.6 carries the contents of the attachments, refused before it is read, spec 5.4) and its options in the query string,
/// all required: <c>with_members</c> (`true` or `false`) and, for a new project, <c>code</c> when the code of the package is
/// taken (ADR 052). The options, then the right of the request, are checked before the body is read (audit 3.2.0): a
/// request refused for either never makes the server receive the package.
/// </summary>
public sealed class ExchangeApi(PackageExport export, PackageImport import)
{
    /// <summary>The limit of the body of an import of a package (spec 5.4).</summary>
    public const long PackageLimit = Topogenia.Interchange.Packages.PackageLimits.DefaultArchive;

    /// <summary>The media type of a package sent to the import routes, as the contract describes it (ADR 052, D09).</summary>
    public const string PackageMediaType = "application/octet-stream";

    /// <summary>The media type of an exported package.</summary>
    public const string ExportMediaType = "application/zip";

    /// <summary>
    /// The header of the reply of an export that gives the content fingerprint of its package (lot 7, ADR 129 point 4):
    /// the one the preview of the same bytes gives, so that the page compares without reading the archive.
    /// </summary>
    public const string ContentHashHeader = "X-Package-Content-Sha256";

    /// <summary>The header of the reply of an export that gives the version of the format of its package, `2.1` to `2.7` (lot 13, cadrage 5.2; 3.7, lot A).</summary>
    public const string FormatVersionHeader = "X-Package-Format-Version";

    /// <summary>
    /// The header of the reply of an export that counts, by kind, what the package leaves out because its format does not
    /// carry it (lot 13, Q4): never dropped silently, zero everywhere for the standard export.
    /// </summary>
    public const string LeftOutHeader = "X-Package-Left-Out";

    public Task<ExportedPackage> ExportAsync(Guid projectId, ExportPackageBody body, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(body);
        return export.RunAsync(projectId, body.Choices(), cancellationToken);
    }

    /// <summary>`POST /api/projects/{id}/export/left-out`: what the export of the same body would leave out, before it is confirmed.</summary>
    public Task<ExportLeftOutView> LeftOutAsync(Guid projectId, ExportPackageBody body, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(body);
        return export.LeftOutAsync(projectId, body.Choices(), cancellationToken);
    }

    /// <summary>The value of <see cref="LeftOutHeader"/>: the kinds in the order and under the names of the body of the count.</summary>
    public static string LeftOutValue(PackageLeftOut left)
    {
        ArgumentNullException.ThrowIfNull(left);
        return string.Create(CultureInfo.InvariantCulture,
            $"translations={left.Translations}, stale_marks={left.StaleMarks}, notes={left.Notes}, attachments={left.Attachments}, review_marks={left.ReviewMarks}, tools={left.Tools}, milestones={left.Milestones}");
    }

    public Task<ImportPreview> PreviewAsync(HttpRequest request, string? code, string? withMembers, CancellationToken cancellationToken) =>
        import.PreviewAsync(Body(request), Code(code), Flag(withMembers, "with_members"), cancellationToken);

    /// <summary>
    /// `fingerprint_only` (lot 7, ADR 129): absent or `false`, the whole preview; `true`, its content fingerprint alone, the
    /// package read up to its manifest; VALEUR_INVALIDE otherwise. The options of the preview are checked the same.
    /// </summary>
    public static bool FingerprintOnly(string? text) => text is not null && Flag(text, "fingerprint_only");

    public Task<PackageFingerprint> FingerprintAsync(HttpRequest request, string? withMembers, CancellationToken cancellationToken)
    {
        _ = Flag(withMembers, "with_members");
        return import.FingerprintAsync(Body(request), cancellationToken);
    }

    public Task<PackageFingerprint> ReplacementFingerprintAsync(Guid projectId, HttpRequest request, string? withMembers, CancellationToken cancellationToken)
    {
        _ = Flag(withMembers, "with_members");
        return import.ReplacementFingerprintAsync(projectId, Body(request), cancellationToken);
    }

    public Task<ImportedProject> ImportAsync(HttpRequest request, string? code, string? withMembers, CancellationToken cancellationToken) =>
        import.ImportAsync(Body(request), Code(code), Flag(withMembers, "with_members"), cancellationToken);

    public Task<ImportPreview> PreviewReplacementAsync(Guid projectId, HttpRequest request, string? withMembers, CancellationToken cancellationToken) =>
        import.PreviewReplacementAsync(projectId, Body(request), Flag(withMembers, "with_members"), cancellationToken);

    /// <summary>The replacement reads the If-Match of the replaced project (spec 5.3), as its move to the trash does.</summary>
    public Task<ImportedProject> ReplaceAsync(Guid projectId, HttpRequest request, string? withMembers, string? ifMatch,
        CancellationToken cancellationToken) =>
        import.ReplaceAsync(projectId, Body(request), Flag(withMembers, "with_members"), ApiInput.Version(ifMatch), cancellationToken);

    /// <summary>The reader of the package, called once the right is granted.</summary>
    private static Func<CancellationToken, Task<byte[]>> Body(HttpRequest request)
    {
        ArgumentNullException.ThrowIfNull(request);
        return token => BodyBytes.ReadAsync(request, PackageLimit, token);
    }

    /// <summary>A flag of the query string: `true` or `false`, CHAMP_OBLIGATOIRE when absent, VALEUR_INVALIDE otherwise.</summary>
    private static bool Flag(string? text, string field) => text switch
    {
        null or "" => throw DomainException.Invalid(ErrorCodes.RequiredField, field),
        "true" => true,
        "false" => false,
        _ => throw DomainException.InvalidValue(field),
    };

    private static string? Code(string? code) => string.IsNullOrEmpty(code) ? null : code;
}
