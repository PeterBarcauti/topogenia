// ProjectTranslationApi.cs
// The routes of the translations of a project turned into their requests: the texts of the workbook, its import in one pass (annex A 1, A 2.14), the entry of one text by hand (3.6).

using Topogenia.Application.Commands;
using Topogenia.Application.Ports;
using Topogenia.Application.Queries;
using Topogenia.Application.Translations;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;

namespace Topogenia.Host.Api.Translations;

/// <summary>
/// A row of the workbook (1.x `LigneTraduite`: `ligne`, `type`, `id`, `original`, `traductions`). Since the 3.6 an object
/// bears several texts (a sheet its purpose and its free text): `field` names the one translated, as the list gives it;
/// left out, the text is the only one of its type, as a workbook of the 3.5 writes it.
/// </summary>
public sealed record TranslationRowBody(int? Line, string? Type, Guid? Id, string? Original, Dictionary<string, string?>? Translations)
{
    public string? Field { get; init; }
}

/// <summary>`PUT /api/projects/{id}/translations` (1.x `ImportTraductions`: `portee`, `lignes`).</summary>
public sealed record ImportTranslationsBody(string? Scope, List<TranslationRowBody>? Rows);

/// <summary>
/// `PUT /api/projects/{id}/translations/{type}/{objectId}` (3.6): the field of the object, as the list names it, the only
/// or the first one of its type when left out, and its translations by language: a text writes one, null deletes it, a
/// language left out stays as it is.
/// </summary>
public sealed record TranslateTextBody(string? Field, Dictionary<string, string?>? Translations);

/// <summary>
/// The texts of the workbook (1.x `ListeTraductions`: `projet_id`, `projet_code`, `portee`, `langues`, `textes`): the
/// project, the scope read, the languages that are the columns of the workbook (annex B 5: the languages of origin of
/// the texts first, then the chosen targets, each run in the order of the configuration, ADR 083), and the texts to
/// translate in reading order; then the comments of presentation of the steps (ADR 099 revised), whose rows of the
/// workbook have the type <see cref="CommentWorkbook.RowType"/> and the step as identifier; then those of the flows
/// (lot J10), whose rows have the type <see cref="FlowCommentWorkbook.RowType"/> and the flow as identifier.
/// </summary>
public sealed record TranslationList(Guid ProjectId, string ProjectCode, string Scope, IReadOnlyList<string> Languages, IReadOnlyList<TranslatableText> Texts)
{
    public IReadOnlyList<CommentText> Comments { get; init; } = [];

    public IReadOnlyList<FlowCommentText> FlowComments { get; init; } = [];
}

/// <summary>
/// The outcome of an import (1.x `ResultatTraductions`: `enregistrees`, `ignorees[ligne, raison]`): the translations retained
/// that changed something (`written`), the rows ignored, and the translations retained already written so (`unchanged`, new
/// in 3.5, F-143); written plus unchanged are the translations retained, one per language of a row, not a number of rows.
/// </summary>
public sealed record TranslationImportReply(int Written, IReadOnlyList<IgnoredRow> Ignored, int Unchanged);

/// <summary>Reads the query string and the body of the translation routes into the requests of the domain and runs them.</summary>
public sealed class ProjectTranslationApi
{
    /// <summary>
    /// The largest body of an import, 32 MiB: the page sends every row of the workbook, its original and every translation
    /// it holds, so that a project whose sheets hold long free texts (20,000 characters each), or whose workbook holds the
    /// eighteen languages, goes far beyond the mebibyte of an ordinary route (independent review of the rights, M-DD-1).
    /// </summary>
    public const long BodyLimit = 32L * 1024 * 1024;

    private readonly CommandRunner commands;
    private readonly QueryRunner queries;
    private readonly LanguageSettings languages;

    public ProjectTranslationApi(CommandRunner commands, QueryRunner queries, LanguageSettings languages)
    {
        this.commands = commands;
        this.queries = queries;
        this.languages = languages;
    }

    /// <summary>
    /// `GET /api/projects/{id}/translations?scope=&amp;languages=`: the scope and the target languages (separated by commas)
    /// are read by the application after the right.
    /// </summary>
    public async Task<TranslationList> ListAsync(Guid projectId, string? scope, string? targets, CancellationToken cancellationToken)
    {
        var chosen = string.IsNullOrWhiteSpace(targets) ? null : targets.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        var workbook = await queries.RunAsync(new GetTranslationsQuery(projectId, scope, languages, chosen), cancellationToken);
        var columns = GetTranslationsQuery.Targets(chosen, languages);
        // The languages of origin of the texts first, the column a translator reads from, then the targets.
        var written = workbook.Texts.Select(text => text.Language).Concat(workbook.Comments.Select(comment => comment.Language))
            .Concat(workbook.FlowComments.Select(comment => comment.Language)).ToHashSet(StringComparer.Ordinal);
        var origins = languages.Languages.Where(written.Contains).ToList();
        var shown = origins.Concat(languages.Languages.Where(language => columns.Contains(language) && !origins.Contains(language))).ToList();
        return new TranslationList(projectId, workbook.ProjectCode, Codes.Of(TranslationCatalog.ParseScope(scope)), shown, workbook.Texts)
        {
            Comments = workbook.Comments, FlowComments = workbook.FlowComments,
        };
    }

    /// <summary>`PUT /api/projects/{id}/translations`: the workbook is read once the right to import it is granted (<see cref="GrantedBody"/>).</summary>
    public async Task<TranslationImportReply> ImportAsync(Guid projectId, HttpRequest request, CancellationToken cancellationToken)
    {
        var body = await GrantedBody.ReadAsync<ImportTranslationsBody>(request, queries, typeof(ImportTranslationsCommand), AccessTarget.Project(projectId), cancellationToken);
        var rows = ApiInput.Required(body.Rows, "rows").Select(Row).ToList();
        var outcome = await commands.RunAsync(new ImportTranslationsCommand(projectId, body.Scope, rows, languages), cancellationToken);
        return new TranslationImportReply(outcome.Result.Written, outcome.Result.Ignored, outcome.Result.Unchanged);
    }

    /// <summary>`PUT /api/projects/{id}/translations/{type}/{objectId}`: the translations of one text written by hand, with the version of what bears it.</summary>
    public async Task<TranslatedTextView> TranslateAsync(Guid projectId, string type, Guid objectId, TranslateTextBody body, string? ifMatch,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(body);
        var entry = new TextTranslations(type, objectId, body.Field, body.Translations);
        return (await commands.RunAsync(TranslateTextCommand.WithVersion(projectId, entry, languages, ApiInput.Version(ifMatch)), cancellationToken)).Result;
    }

    private static TranslationRow Row(TranslationRowBody row) =>
        new(ApiInput.Required(row.Line, "line"), row.Type, ApiInput.Required(row.Id, "id"), row.Original, row.Translations) { Field = row.Field };
}
