// PmapApi.cs
// The routes of the .pmap files turned into their requests: the copy of a project, the opening of a file, the preview of a collection, the duplication (ADR 054, ADR 114).

using System.Globalization;
using Topogenia.Application.Commands;
using Topogenia.Application.Exchange;
using Topogenia.Application.Ports;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Values;
using Topogenia.Host.Errors;

namespace Topogenia.Host.Api.Exchange;

/// <summary>
/// `POST /api/projects/import-pmap`: the file as a text in the JSON body (A-4-54), the code and the name entered at the
/// opening, and, for a proposal of the assistant, its map of origin, whose steps carry their sheets and translations (ADR 082).
/// </summary>
public sealed record OpenPmapBody(string? Content, string? Code, string? Name, Guid? OriginMapId = null);

/// <summary>`POST /api/projects/import-collection/preview`: the text of the collection (ADR 114).</summary>
public sealed record PreviewCollectionBody(string? Content);

/// <summary>`POST /api/projects/{id}/duplicate`: the code and the name of the copy, those of the source when absent (A-1.2-21).</summary>
public sealed record DuplicateProjectBody(string? Code, string? Name);

/// <summary>
/// Reads the bodies of the `.pmap` routes and runs their requests. The opening takes a JSON body of 10 MB at most, refused
/// before it is read (A-4-22: the 1.x read 8 million characters before it checked them), and read after its right; the
/// preview of a collection (ADR 114) the same, the messages of the faults of its processes in the language of the user.
/// </summary>
public sealed class PmapApi(PmapCopyExport copy, MapPmapExport mapCopy, UserRunner runner, IPmapFormat format, ErrorMessages messages,
    ICurrentUser currentUser, LanguageSettings languages)
{
    /// <summary>The limit of the body of the opening of a file (A-4-22, spec 5.4).</summary>
    public const long OpeningLimit = 10L * 1024 * 1024;

    /// <summary>The header that reports sub-maps left out of a copy beyond 12 levels, or of a duplication beyond the walks of the domain (A-2.17-47).</summary>
    public const string WarningHeader = "X-Pmap-Warning";

    /// <summary>The value of <see cref="WarningHeader"/> for a copy cut at the limit of the depth, so that the entry points name no code of the domain (F-150).</summary>
    public const string DepthTruncatedWarning = WarningCodes.PmapDepthTruncated;

    /// <summary>
    /// The header that counts, by kind, what the text of a copy or a duplication leaves behind (3.6, lot 13, Q4, additif
    /// point 8): the images, the witnesses « to review » and, for a copy « compatible 3.5 », the additions of the 3.6.
    /// </summary>
    public const string LeftOutHeader = "X-Pmap-Left-Out";

    /// <summary>
    /// The copy, with its sheets when <c>with_sheets</c> is `true` (AR-93: off by default) and in the format of the 3.5 when
    /// <c>compatible_35</c> is `true` (lot 13, Q4: off by default); another value is VALEUR_INVALIDE.
    /// </summary>
    public Task<PmapCopy> CopyAsync(Guid projectId, string? withSheets, string? compatible35, CancellationToken cancellationToken) =>
        copy.RunAsync(projectId, Option(withSheets, "with_sheets"), Option(compatible35, CompatibleOption), cancellationToken);

    /// <summary>`GET /api/projects/{id}/pmap/left-out`: what the copy of the same options would leave out, before it is confirmed.</summary>
    public Task<PmapLeftOutView> LeftOutAsync(Guid projectId, string? withSheets, string? compatible35, CancellationToken cancellationToken) =>
        copy.LeftOutAsync(projectId, Option(withSheets, "with_sheets"), Option(compatible35, CompatibleOption), cancellationToken);

    /// <summary>The value of <see cref="LeftOutHeader"/>: the kinds in the order and under the names of the body of the count.</summary>
    public static string LeftOutValue(PmapLeftOutView left)
    {
        ArgumentNullException.ThrowIfNull(left);
        return string.Create(CultureInfo.InvariantCulture,
            $"attachments={left.Attachments}, stale_marks={left.StaleMarks}, notes={left.Notes}, review_marks={left.ReviewMarks}, translations={left.Translations}");
    }

    /// <summary>The option « Compatible 3.5 » of the query string of the copies.</summary>
    private const string CompatibleOption = "compatible_35";

    private static bool Option(string? text, string field) => text switch
    {
        null or "" or "false" => false,
        "true" => true,
        _ => throw DomainException.InvalidValue(field),
    };

    /// <summary>
    /// The copy of one map and of the maps below it, with their sheets as the user sees them: what an image carries (plan
    /// 3.1, L7), the source of a .bpmn (`purpose=bpmn`), of the view in BPMN 2.0 (`purpose=view`, no event, ADR 106), or of
    /// the sheets of the project as PDF (`purpose=pdf`, without place nor comment, ADR 113).
    /// </summary>
    public Task<PmapCopy> MapCopyAsync(Guid mapId, string? purpose, string? compatible35, CancellationToken cancellationToken) => mapCopy.RunAsync(mapId, purpose switch
    {
        null or "copy" => MapCopyPurpose.Copy,
        "bpmn" => MapCopyPurpose.Bpmn,
        "view" => MapCopyPurpose.View,
        "pdf" => MapCopyPurpose.Pdf,
        _ => throw DomainException.InvalidValue("purpose"),
    }, Option(compatible35, CompatibleOption), cancellationToken);

    /// <summary>
    /// The opening of a file: its JSON body read only once the right is granted (audit 3.2.0), what the user alone decides
    /// of it (an administrator); the map of origin of a proposal, named in the body, is checked when the command runs, with
    /// the whole right again. A body that is not JSON is REQUETE_INVALIDE, as the binding of a body says it.
    /// </summary>
    public async Task<PmapOpened> OpenAsync(HttpRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        if (!request.HasJsonContentType())
            throw new DomainException(ErrorCodes.InvalidRequest, RefusalKind.Invalid);
        await runner.DemandAsync(new OpenPmapCommand(format, null, null, null), cancellationToken);
        var body = await request.ReadFromJsonAsync<OpenPmapBody>(cancellationToken) ?? throw new DomainException(ErrorCodes.InvalidRequest, RefusalKind.Invalid);
        return await runner.RunAsync(new OpenPmapCommand(format, body.Content, body.Code, body.Name, body.OriginMapId), cancellationToken);
    }

    /// <summary>
    /// The preview of a collection (ADR 114 point 4): its JSON body read only once the right of the administrator is
    /// granted, as the opening of a file it precedes; nothing written. Each fault of a process gets its message in the
    /// language of the user, as the details of FICHIER_INVALIDE get theirs.
    /// </summary>
    public async Task<CollectionPreview> PreviewCollectionAsync(HttpRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        if (!request.HasJsonContentType())
            throw new DomainException(ErrorCodes.InvalidRequest, RefusalKind.Invalid);
        await runner.DemandAsync(new PreviewCollectionQuery(format, null), cancellationToken);
        var body = await request.ReadFromJsonAsync<PreviewCollectionBody>(cancellationToken) ?? throw new DomainException(ErrorCodes.InvalidRequest, RefusalKind.Invalid);
        var preview = await runner.RunAsync(new PreviewCollectionQuery(format, body.Content), cancellationToken);
        var language = currentUser.User?.Language ?? languages.DefaultLanguage;
        return preview with
        {
            Processes = [.. preview.Processes.Select(process => process with
            {
                Faults = [.. process.Faults.Select(fault => fault with { Message = RefusalWords.Told(messages, fault.Code, language, fault.Values) })],
            })],
        };
    }

    public Task<PmapOpened> DuplicateAsync(Guid projectId, DuplicateProjectBody body, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(body);
        return runner.RunAsync(new DuplicateProjectCommand(format, projectId, body.Code, body.Name), cancellationToken);
    }
}
