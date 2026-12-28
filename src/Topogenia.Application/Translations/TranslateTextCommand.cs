// TranslateTextCommand.cs
// The entry by hand of the translations of one text of a project (3.6, lot 13, cadrage Q6): any text that bears translations, under the rights of what bears it and the version its reader read.

using Topogenia.Application.Authorization;
using Topogenia.Application.Commands;
using Topogenia.Application.Documents;
using Topogenia.Application.Ports;
using Topogenia.Domain.Documents;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Notes;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Translations;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Translations;

/// <summary>
/// The text to translate, as the texts of the project name it (`type`, `id` and `field` of `GET
/// /api/projects/{id}/translations`; the only or the first field of its type when none is named), and its translations by
/// language: a text writes one, null deletes it, a language not named stays as it is.
/// </summary>
public sealed record TextTranslations(string? Type, Guid Id, string? Field, IReadOnlyDictionary<string, string?>? Translations)
{
    public const string TypeField = "type";
    public const string FieldField = "field";
    public const string TranslationsField = "translations";

    /// <summary>The kind of the object, or VALEUR_INVALIDE on `type`.</summary>
    public TranslationObject Object => Codes.Parse<TranslationObject>(Type, TypeField);

    /// <summary>The field translated, or VALEUR_INVALIDE on `field` for one this kind of object does not bear.</summary>
    public TranslationField TranslatedField
    {
        get
        {
            var type = Object;
            if (string.IsNullOrWhiteSpace(Field))
                return TranslationRules.FieldOf(type);
            var named = Codes.Parse<TranslationField>(Field, FieldField);
            return TranslationRules.Translates(type, named) ? named : throw DomainException.InvalidValue(FieldField);
        }
    }
}

/// <summary>A translation as it stands: its text, whether a person or a machine wrote it, and whether its original changed since.</summary>
public sealed record WrittenTranslation(string Text, TranslationSource Source, bool Stale);

/// <summary>
/// The text after the entry: its original with its language, every translation it has, and the version to send back in
/// `If-Match` with the next entry, the one of the object that bears it (the sheet for an operation).
/// </summary>
public sealed record TranslatedTextView(TranslationObject Type, Guid Id, TranslationField Field, string Language, string? Original,
    IReadOnlyDictionary<string, WrittenTranslation> Translations, int Version, int Written);

/// <summary>
/// `PUT /api/projects/{id}/translations/{type}/{objectId}` with If-Match (new in 3.6, Contributor): the translations of
/// one text, written by hand under the rules of the core. The attribute lets in whoever may translate something; the right
/// on this text is then the one of what bears it (Q6): a sheet, its operations, the documents its step gives and the pain
/// points written on it, whoever may fill the sheet; a note, whoever may change its text; a name of tool, which holds for the whole
/// project, and every label of the map, of the project and of its summaries, the facilitator alone.
///
/// The right comes before the version (<see cref="EnsureAccess"/>), and the version checked is the one of the bearer, so that
/// nobody translates a text changed since he read it. As every translation it leaves no entry in the operation log (annex B
/// 2.6-43), and names no map.
/// </summary>
[RequiresRole(MemberRole.Contributor)]
public sealed class TranslateTextCommand(Guid projectId, TextTranslations entry, LanguageSettings languages)
    : ProjectCommand<TranslatedTextView>(AccessTarget.Project(projectId))
{
    /// <summary>What every text is read with; the names of tools and what the readers of a validated version keep come with the sheets.</summary>
    public override WorkspaceContent Content => WorkspaceContent.Sheets | WorkspaceContent.Documents | WorkspaceContent.Translations;

    public override Guid? MapOf(ProjectWorkspace workspace) => null;

    public override bool ReadsMapView => false;

    public override TranslatedTextView Execute(ProjectWorkspace workspace, OperationContext context)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(context);
        var (type, id) = (entry.Object, entry.Id);
        var field = entry.TranslatedField;
        if (entry.Translations is null)
            throw DomainException.Invalid(ErrorCodes.RequiredField, TextTranslations.TranslationsField);
        var written = TranslationRules.WriteManual(workspace, context, type, id, field, entry.Translations, languages);
        var original = TranslationRules.Original(workspace, type, id, field);
        var translations = TranslationRules.Of(workspace, type, id, field)
            .ToDictionary(pair => pair.Key, pair => new WrittenTranslation(pair.Value.Text, pair.Value.Source, pair.Value.Stale), StringComparer.Ordinal);
        return new TranslatedTextView(type, id, field, original.Language, original.Text, translations, LiveBearerOf(workspace, type, id)?.Version ?? 0, written);
    }

    /// <summary>
    /// The right on the text, before its version. INTROUVABLE for a bearer absent or in the trash, among those every member
    /// reads with their identifier; ACCES_REFUSE for whoever may not translate it. A sheet, an operation and a name of tool
    /// are named only to who sees a draft: whoever does not fill the sheet is refused ACCES_REFUSE whether the
    /// identifier names something or not, since INTROUVABLE would tell him that a line left the private draft of another.
    /// </summary>
    public override void EnsureAccess(ProjectWorkspace workspace, Guid userId)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        var type = entry.Object;
        var bearer = LiveBearerOf(workspace, type, entry.Id);
        if (bearer is null && type is TranslationObject.Document or TranslationObject.PainPoint or TranslationObject.Note)
            throw DomainException.NotFound();
        if (!MayTranslate(workspace, bearer, userId))
            throw DomainException.Forbidden();
        if (bearer is null)
            throw DomainException.NotFound();
    }

    /// <summary>
    /// The facilitator translates every text; a contributor his own notes and what the sheets he fills bear, never a name of tool,
    /// a label of the map or a pain point raised on no step.
    /// </summary>
    private bool MayTranslate(ProjectWorkspace workspace, IVersionedRecord? bearer, Guid userId) => bearer switch
    {
        MapNote note => NoteRights.Of(Role, userId, note).Edit,
        ProjectTool => SheetRights.CanTranslateTool(Role),
        StepSheet sheet => Fills(workspace, [sheet.StepId], userId),
        PainPoint point => Fills(workspace, DocumentBearers.StepsOf(workspace, point), userId),
        not null when entry.Object == TranslationObject.Document && DocumentBearers.StepOf(workspace, entry.Id) is { } declaredBy => Fills(workspace, [declaredBy], userId),
        _ => Role >= MemberRole.Facilitator,
    };

    /// <summary>Whether the person fills the sheet of one of the steps.</summary>
    private bool Fills(ProjectWorkspace workspace, IReadOnlyList<Guid> steps, Guid userId) => Role >= MemberRole.Facilitator || steps.Any(stepId =>
        workspace.LiveStepOnLiveMap(stepId) is { } step && SheetRights.CanTranslate(SheetRights.ViewerOf(workspace, step, Role, userId)));

    /// <summary>
    /// The record that bears a text and whose version says whether it changed: the object itself, the sheet for one of its
    /// operations, the summary named by its map. Null when it is absent or in the trash, itself or what holds it: a version
    /// is never compared with the one of an object nobody reads any more.
    /// </summary>
    private static IVersionedRecord? LiveBearerOf(ProjectWorkspace workspace, TranslationObject type, Guid id) => type switch
    {
        TranslationObject.Project => id == workspace.ProjectId ? workspace.Project : null,
        TranslationObject.Map => LiveMap(workspace, id),
        TranslationObject.Lane => workspace.Lane(id) is { DeletedAt: null } lane && LiveMap(workspace, lane.MapId) is not null ? lane : null,
        TranslationObject.Step => workspace.LiveStepOnLiveMap(id),
        TranslationObject.Flow => workspace.Flow(id) is { DeletedAt: null } flow && LiveMap(workspace, flow.MapId) is not null ? flow : null,
        TranslationObject.Summary => LiveMap(workspace, id) is not null ? workspace.SummaryOf(id) : null,
        TranslationObject.Sheet => LiveSheet(workspace, workspace.Find<StepSheet>(StepSheet.KeyOf(id))),
        TranslationObject.Operation => LiveSheet(workspace, SheetOfOperation(workspace, id)),
        TranslationObject.Document => DocumentBearers.StepOf(workspace, id) is { } step && workspace.LiveStepOnLiveMap(step) is not null ? workspace.Document(id) : null,
        TranslationObject.PainPoint => PainPointRules.Find(workspace, id) is { } point
            && (point.StepId is not { } raisedOn || workspace.LiveStepOnLiveMap(raisedOn) is not null) ? point : null,
        TranslationObject.Note => workspace.Note(id) is { DeletedAt: null } note && workspace.MapOfNote(note) is { } map && LiveMap(workspace, map) is not null ? note : null,
        TranslationObject.Tool => workspace.Find<ProjectTool>(ProjectTool.KeyOf(id)),
        _ => null,
    };

    private static ProcessMap? LiveMap(ProjectWorkspace workspace, Guid id) => workspace.Map(id) is { DeletedAt: null } map ? map : null;

    private static StepSheet? LiveSheet(ProjectWorkspace workspace, StepSheet? sheet) =>
        sheet is not null && workspace.LiveStepOnLiveMap(sheet.StepId) is not null ? sheet : null;

    private static StepSheet? SheetOfOperation(ProjectWorkspace workspace, Guid operationId) =>
        workspace.Find<SheetOperation>(SheetOperation.KeyOf(operationId)) is { } operation ? workspace.Find<StepSheet>(StepSheet.KeyOf(operation.SheetId)) : null;

    /// <summary>The If-Match of the request on the object that bears the text.</summary>
    public static TranslateTextCommand WithVersion(Guid projectId, TextTranslations entry, LanguageSettings languages, int? version)
    {
        ArgumentNullException.ThrowIfNull(entry);
        return new TranslateTextCommand(projectId, entry, languages)
        {
            Versions = version is { } read ? [VersionCheck.OfFound(read, workspace => LiveBearerOf(workspace, entry.Object, entry.Id))] : [],
        };
    }
}
