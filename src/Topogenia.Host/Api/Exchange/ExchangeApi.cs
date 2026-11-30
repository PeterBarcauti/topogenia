// ExchangeApi.cs
// The routes of the exchange package turned into their requests: the export of a project, the preview and the import, whose options and right are checked before the package is read (spec 7, 3.6).

using Topogenia.Application.Exchange;
using Topogenia.Domain.Errors;

namespace Topogenia.Host.Api.Exchange;

/// <summary>
/// `POST /api/projects/{id}/export`: <c>without_people</c> is required (spec 5.4: an absent field is an error, never a
/// silent default); the interface checks it by default (AR-34). <c>with_milestones</c> is optional and true when absent
/// (3.5, ADR 127: the default decided for the milestones, which the interface always sends).
/// </summary>
public sealed record ExportPackageBody(bool? WithoutPeople, bool? WithMilestones = null);

/// <summary>
/// Reads the bodies of the exchange routes and runs their requests. An import carries the package itself as its body
/// (`application/octet-stream`, 100 MB at most, refused before it is read, spec 5.4) and its options in the query string,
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

    public Task<ExportedPackage> ExportAsync(Guid projectId, ExportPackageBody body, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(body);
        return export.RunAsync(projectId, ApiInput.Required(body.WithoutPeople, "without_people"), body.WithMilestones ?? true, cancellationToken);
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
