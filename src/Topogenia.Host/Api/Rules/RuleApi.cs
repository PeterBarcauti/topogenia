// RuleApi.cs
// The routes of the rule set of a project turned into their requests: read it, preview a file, load it in place of the rule set, remove it; the right checked before the bytes of a file are read (plan 3.5, ADR 118, ADR 125).

using System.Text;
using Topogenia.Application.Ports;
using Topogenia.Application.Commands;
using Topogenia.Application.Queries;
using Topogenia.Application.Rules;

namespace Topogenia.Host.Api.Rules;

/// <summary>
/// Reads the requests of the rule set and runs them. A file of rules is the raw body of its request
/// (`application/octet-stream`), never text nor a JSON envelope: its encoding is judged on its bytes (contract
/// regles-1.0). The right of the request is checked before a byte of it is read, as the insertion of a `.pmap`: a reader
/// or a contributor never makes the server receive the file. The body of a route may hold one MiB more than a document
/// (<see cref="BodyLimit"/>): a file just above the bound of a document is refused by its reader (FICHIER_TROP_GROS),
/// never by the route. The name of the file comes in the header `X-File-Name`, percent-encoded, never in the address that
/// the logs of IIS write (ADR 125, point 3). Each write answers the rule set read again after the command (D14). The load
/// judges its If-Match before the file, after the right: an unreadable version (VERSION_INVALIDE) or, in server mode, a
/// missing one (VERSION_REQUISE) never makes the server receive the file. A stale version is judged on the project under
/// its lock by the template of the command (spec 4.7), before the file is judged.
/// </summary>
public sealed class RuleApi(QueryRunner queries, CommandRunner commands, IRulesDocumentReader reader, ICurrentUser currentUser,
    IVersionRequirement versions)
{
    /// <summary>The limit of the body of the preview and of the load: the bound of a document and one MiB (6 MiB).</summary>
    public const long BodyLimit = RulesDocumentRead.MaxBytes + 1024 * 1024;

    /// <summary>The header that carries the name of the file, percent-encoded in UTF-8 (`encodeURIComponent`).</summary>
    public const string FileNameHeader = "X-File-Name";

    /// <summary>The characters of the header beyond which the name is not read at all.</summary>
    public const int FileNameHeaderMax = 2048;

    private static readonly UTF8Encoding StrictUtf8 = new(encoderShouldEmitUTF8Identifier: false, throwOnInvalidBytes: true);

    /// <summary>`GET /api/projects/{id}/rules`: in the language asked, else in the language of the user.</summary>
    public Task<RulesView> GetAsync(Guid projectId, string? language, CancellationToken cancellationToken) =>
        queries.RunAsync(new GetRulesQuery(projectId, LanguageOf(language)), cancellationToken);

    /// <summary>`POST /api/projects/{id}/rules/preview`: what a load of the file would write, written nowhere.</summary>
    public async Task<RulesPreview> PreviewAsync(Guid projectId, HttpRequest request, string? fileName, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        await DemandAsync(typeof(PreviewRulesQuery), projectId, cancellationToken);
        var upload = await ReceiveAsync(request, FileNameOf(fileName), cancellationToken);
        return await queries.RunAsync(new PreviewRulesQuery(projectId, upload), cancellationToken);
    }

    /// <summary>
    /// `PUT /api/projects/{id}/rules`: the file loaded in place of the rule set, with the version of the project in If-Match;
    /// the right, then the version as the request gives it, then the file.
    /// </summary>
    public async Task<RulesReply> LoadAsync(Guid projectId, HttpRequest request, string? fileName, string? ifMatch, string? language,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        await DemandAsync(typeof(ImportRulesCommand), projectId, cancellationToken);
        var version = ApiInput.Version(ifMatch);
        VersionCheck.EnsureRead(versions);
        var upload = await ReceiveAsync(request, FileNameOf(fileName), cancellationToken);
        var outcome = await commands.RunAsync(ImportRulesCommand.WithVersion(projectId, upload, version), cancellationToken);
        return new RulesReply(outcome.Result, await GetAsync(projectId, language, cancellationToken));
    }

    /// <summary>`DELETE /api/projects/{id}/rules`: the rule set taken away, with the version of the project in If-Match.</summary>
    public async Task<RulesReply> RemoveAsync(Guid projectId, string? ifMatch, string? language, CancellationToken cancellationToken)
    {
        var outcome = await commands.RunAsync(RemoveRulesCommand.WithVersion(projectId, ApiInput.Version(ifMatch)), cancellationToken);
        return new RulesReply(outcome.Result, await GetAsync(projectId, language, cancellationToken));
    }

    /// <summary>The right of the request on the project, checked before a byte of its body is read.</summary>
    private Task DemandAsync(Type request, Guid projectId, CancellationToken cancellationToken) =>
        queries.DemandAsync(request, AccessTarget.Project(projectId), cancellationToken);

    /// <summary>The bytes of the body, then what their reader finds in them.</summary>
    private async Task<RulesUpload> ReceiveAsync(HttpRequest http, string? fileName, CancellationToken cancellationToken)
    {
        var bytes = await BodyBytes.ReadAsync(http, BodyLimit, cancellationToken);
        return new RulesUpload(reader.Read(bytes), fileName);
    }

    /// <summary>The language asked; when none is, the language of the user (the reading of the rule set says which it retained).</summary>
    private string LanguageOf(string? language) =>
        string.IsNullOrEmpty(language) ? currentUser.User?.Language ?? string.Empty : language;

    /// <summary>
    /// The name of the file as the header gives it, percent-decoded as UTF-8: no name when the header is absent or empty,
    /// longer than <see cref="FileNameHeaderMax"/> characters, holds a character out of printable ASCII, a `%` not
    /// followed by two hexadecimal digits, or bytes that are no strict UTF-8 (a lone surrogate among them). The core
    /// cleans the name it receives (ADR 118, point 7): a name never refuses a load.
    /// </summary>
    public static string? FileNameOf(string? header)
    {
        if (string.IsNullOrEmpty(header) || header.Length > FileNameHeaderMax)
            return null;
        var bytes = new List<byte>(header.Length);
        for (var index = 0; index < header.Length; index++)
        {
            var character = header[index];
            if (character is < ' ' or > '~')
                return null;
            if (character != '%')
            {
                bytes.Add((byte)character);
                continue;
            }
            if (index + 2 >= header.Length || !Uri.IsHexDigit(header[index + 1]) || !Uri.IsHexDigit(header[index + 2]))
                return null;
            bytes.Add((byte)((Uri.FromHex(header[index + 1]) << 4) | Uri.FromHex(header[index + 2])));
            index += 2;
        }
        try
        {
            return StrictUtf8.GetString([.. bytes]);
        }
        catch (DecoderFallbackException)
        {
            return null;
        }
    }
}
