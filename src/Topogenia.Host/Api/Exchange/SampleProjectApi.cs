// SampleProjectApi.cs
// The fictitious sample project offered in desktop mode: a package of the samples, embedded in the host and imported by the chain of every import (spec 6.1, 7.3), written in the language of the interface when the host embeds one in it, else in its fallback language (ADR 145), under the first free code once its own is taken (ADR 111).

using Microsoft.Extensions.Options;
using Topogenia.Application.Commands;
using Topogenia.Application.Exchange;
using Topogenia.Application.Ports;
using Topogenia.Application.Projects;
using Topogenia.Domain.Errors;
using Topogenia.Host.Composition;
using Topogenia.Host.Errors;

namespace Topogenia.Host.Api.Exchange;

/// <summary>
/// `POST /api/desktop/sample-project`: the desktop mode only (INTROUVABLE in server mode, like the command « Quit »), then
/// the import of a new project from a package of `samples/` (one source: the project file embeds the file itself), by
/// <see cref="PackageImport"/> as a package sent by the user: right of the administrator, checks of the package, the audit
/// event of an import. The sample stays offered once projects exist (ADR 111 point 6): the preview of the import says
/// whether the code of the package is free; when it is not (a live project or one in the trash holds it), the sample takes
/// the first free code of the rule of the trash (<see cref="FreeProjectCodeQuery"/>: CONGES, then CONGEA, CONGEB…), and the
/// reply names its root map, which the interface opens. The package holds no people (exported without them, AR-34), so
/// none is taken: the user is its only facilitator. A language has its sample when the host embeds a package named after it
/// (<see cref="ResourcePrefix"/> and the code of the language, one line per package in the project file of the host);
/// the effective language of the user (profile, else browser, else the default, AR-51) gets its own, any other the one
/// of the fallback language of the host (<see cref="ErrorMessages.FallbackLanguage"/>, ADR 145): a sample shown through
/// its translation would be locked (ADR 083). Each sample is translated whole into a second language, its sheets included.
/// </summary>
public sealed class SampleProjectApi(PackageImport import, UserRunner users, ICurrentUser currentUser, IOptions<ProductOptions> options)
{
    /// <summary>The start of the name of a sample package in the resources of the host, followed by the code of its language.</summary>
    public const string ResourcePrefix = "Samples/sample-project.";

    public async Task<ImportedProject> CreateAsync(CancellationToken cancellationToken)
    {
        if (options.Value.Mode != HostMode.Desktop)
            throw DomainException.NotFound();
        var package = Package(ResourceOf(currentUser.User?.Language));
        var preview = await import.PreviewAsync(package, null, false, cancellationToken);
        var code = preview.CodeState == CodeState.Free ? null : await users.RunAsync(new FreeProjectCodeQuery(preview.PackageCode), cancellationToken);
        return await import.ImportAsync(package, code, false, cancellationToken);
    }

    /// <summary>The bytes of a sample package, as the repository holds it.</summary>
    public static byte[] Package(string resource)
    {
        using var stream = typeof(SampleProjectApi).Assembly.GetManifestResourceStream(resource)
            ?? throw new InvalidOperationException("The sample package is not embedded in the host.");
        using var content = new MemoryStream();
        stream.CopyTo(content);
        return content.ToArray();
    }

    /// <summary>The resource of the sample written in a language when the host embeds one, else that of the fallback language.</summary>
    private static string ResourceOf(string? language) =>
        typeof(SampleProjectApi).Assembly.GetManifestResourceNames().Contains(ResourcePrefix + language, StringComparer.Ordinal)
            ? ResourcePrefix + language
            : ResourcePrefix + ErrorMessages.FallbackLanguage;
}
