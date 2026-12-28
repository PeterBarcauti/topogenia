// DocumentCommands.cs
// The documents of a step and their uses: add, update, delete, tick, untick, the status of a pain point received, and the "Other" window (annex A 1, A 2.11, 2.12, ADR 116).

using System.Collections.ObjectModel;
using Topogenia.Application.Authorization;
using Topogenia.Application.Commands;
using Topogenia.Application.Ports;
using Topogenia.Application.Queries;
using Topogenia.Application.Sheets;
using Topogenia.Domain.Documents;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Documents;

/// <summary>
/// A command on the documents of a step, by the one who may fill its sheet (« Rempl. »). Documents and uses are not
/// undoable (annex B 2.6-38, AR-21): no kind, no log entry. Its reply carries the view of the map of the step: the markers
/// of the steps, the documents carried by the flows and the completeness gauges change with them (1.x: the sheet reloaded
/// the map after each change of the flows, `PanneauFiche.tsx:250`).
/// </summary>
public abstract class StepDocumentCommand<TResult>(Guid stepId) : ProjectCommand<TResult>(AccessTarget.Step(stepId))
{
    /// <summary>
    /// The documents, the uses and the pain points of the project; the sheets for the gauges; the translations, which a
    /// text written again leaves « to review » and a removed one takes with it (3.6, lot 13 cadrage 2.4, 3.11).
    /// </summary>
    public override WorkspaceContent Content => WorkspaceContent.Sheets | WorkspaceContent.Documents | WorkspaceContent.Translations;

    public override Guid? SheetStepId => Target.Id;

    public override Guid? MapOf(ProjectWorkspace workspace)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        return workspace.LiveStep(Target.Id).MapId;
    }

    /// <summary>
    /// The object named under the step belongs to its sheet, before its version is looked at: the right to fill the sheet
    /// of the step says nothing of the object of another one, whose author and date a conflict would tell. In the order of
    /// the rules: a step that may have no sheet says so (ETAPE_SANS_CONTENU), then INTROUVABLE for the object.
    /// </summary>
    protected void EnsureOnSheet(ProjectWorkspace workspace, Func<bool> isThere)
    {
        ArgumentNullException.ThrowIfNull(isThere);
        SheetQueries.WritableStep(workspace, Target.Id);
        if (!isThere())
            throw DomainException.NotFound();
    }

    /// <summary><see cref="EnsureOnSheet"/> for a document that the step itself declared.</summary>
    protected void EnsureOwn(ProjectWorkspace workspace, Guid documentId) =>
        EnsureOnSheet(workspace, () => DocumentBearers.StepOf(workspace, documentId) == Target.Id);
}

/// <summary>`POST /api/steps/{id}/documents` (1.x `POST /api/etapes/{id}/documents`, Rempl.): an output or an external input.</summary>
[RequiresSheetFill]
public sealed class AddDocumentCommand(Guid stepId, DocumentInput input) : StepDocumentCommand<Guid>(stepId)
{
    public override Guid Execute(ProjectWorkspace workspace, OperationContext context) => DocumentEdits.Add(workspace, context, Target.Id, input);
}

/// <summary>`PUT /api/steps/{id}/documents/{docId}` with If-Match (1.x `PUT /api/etapes/{id}/documents/{docId}`, Rempl.).</summary>
[RequiresSheetFill]
public sealed class UpdateDocumentCommand(Guid stepId, Guid documentId, DocumentInput input) : StepDocumentCommand<Guid>(stepId)
{
    public override void EnsureAccess(ProjectWorkspace workspace, Guid userId) => EnsureOwn(workspace, documentId);

    public override Guid Execute(ProjectWorkspace workspace, OperationContext context)
    {
        DocumentEdits.Update(workspace, context, Target.Id, documentId, input);
        return documentId;
    }

    /// <summary>The If-Match of the request on the document.</summary>
    public static UpdateDocumentCommand WithVersion(Guid stepId, Guid documentId, DocumentInput input, int? version) =>
        new(stepId, documentId, input) { Versions = version is { } read ? [VersionCheck.Of<Document>(Document.KeyOf(documentId), read)] : [] };
}

/// <summary>`DELETE /api/steps/{id}/documents/{docId}` with If-Match (1.x `DELETE /api/etapes/{id}/documents/{docId}`, Rempl.): with its uses.</summary>
[RequiresSheetFill]
public sealed class DeleteDocumentCommand(Guid stepId, Guid documentId) : StepDocumentCommand<Guid>(stepId)
{
    public override void EnsureAccess(ProjectWorkspace workspace, Guid userId) => EnsureOwn(workspace, documentId);

    public override Guid Execute(ProjectWorkspace workspace, OperationContext context)
    {
        DocumentEdits.Delete(workspace, Target.Id, documentId);
        return documentId;
    }

    /// <summary>The If-Match of the request on the deleted document (spec 5.3, ADR 045 revised).</summary>
    public static DeleteDocumentCommand WithVersion(Guid stepId, Guid documentId, int? version) =>
        new(stepId, documentId) { Versions = version is { } read ? [VersionCheck.Of<Document>(Document.KeyOf(documentId), read)] : [] };
}

/// <summary>
/// `PUT /api/steps/{id}/uses/{docId}` (1.x `PUT /api/etapes/{id}/usages/{docId}`, Rempl.): ticks or updates the use, with
/// its pain point raised on the producing step. The If-Match on an existing use, absent in 1.x, follows A-2.16-05.
/// </summary>
[RequiresSheetFill]
public sealed class UseDocumentCommand(Guid stepId, Guid documentId, DocumentUseInput input) : StepDocumentCommand<DocumentUseResult>(stepId)
{
    public override DocumentUseResult Execute(ProjectWorkspace workspace, OperationContext context) =>
        DocumentUses.Use(workspace, context, Target.Id, documentId, input);

    /// <summary>The If-Match of the request on the use of the document by the step.</summary>
    public static UseDocumentCommand WithVersion(Guid stepId, Guid documentId, DocumentUseInput input, int? version) =>
        new(stepId, documentId, input)
        {
            Versions = version is { } read ? [VersionCheck.Of<DocumentUse>(DocumentUse.KeyOf(documentId, stepId), read)] : [],
        };
}

/// <summary>
/// `DELETE /api/steps/{id}/uses/{docId}` (1.x `DELETE /api/etapes/{id}/usages/{docId}`, Rempl.): unticks, idempotent, with
/// If-Match on the use: 0 for a use the client did not read; a use already unticked is the state asked, whatever version
/// was read (AR-107), a use ticked again since is a conflict (ADR 045 revised).
/// </summary>
[RequiresSheetFill]
public sealed class StopUsingDocumentCommand(Guid stepId, Guid documentId) : StepDocumentCommand<Guid>(stepId)
{
    public override Guid Execute(ProjectWorkspace workspace, OperationContext context)
    {
        DocumentUses.StopUsing(workspace, Target.Id, documentId);
        return documentId;
    }

    /// <summary>The If-Match of the request on the use of the document by the step.</summary>
    public static StopUsingDocumentCommand WithVersion(Guid stepId, Guid documentId, int? version) =>
        new(stepId, documentId)
        {
            Versions = version is { } read ? [VersionCheck.OfErasure<DocumentUse>(DocumentUse.KeyOf(documentId, stepId), read)] : [],
        };
}

/// <summary>
/// `PUT /api/steps/{id}/pain-points/{painPointId}/status` with If-Match on the pain point (3.4, ADR 116, Rempl.): the status
/// of a pain point chosen on the sheet of the step that receives the document, the step of the route. The code is one of
/// the seven of the list (VALEUR_INVALIDE on `status`); the rule is the one of the core, `PainPointRules.ChangeStatus`, and
/// the right the one of every document of the sheet. Like every write of a sheet, it is not undoable (no kind, no log
/// entry) and the audit does not trace it: the history of the pain point, one record appended, is its trace.
/// </summary>
[RequiresSheetFill]
public sealed class ChangePainPointStatusCommand(Guid stepId, Guid painPointId, string? status) : StepDocumentCommand<Guid>(stepId)
{
    /// <summary>The pain point whose status is chosen.</summary>
    public Guid PainPointId => painPointId;

    /// <summary>
    /// INTROUVABLE, before its version is looked at, for a pain point whose status is not chosen on the sheet of this step, or
    /// raised on a step in the trash, as the core refuses it: its receiving step may live on, its version is told to nobody.
    /// </summary>
    public override void EnsureAccess(ProjectWorkspace workspace, Guid userId) =>
        EnsureOnSheet(workspace, () => PainPointRules.Find(workspace, painPointId) is { StepId: { } raisedOn } point
            && workspace.LiveStepOnLiveMap(raisedOn) is not null && DocumentBearers.StepsOf(workspace, point).Contains(Target.Id));

    public override Guid Execute(ProjectWorkspace workspace, OperationContext context)
    {
        PainPointRules.ChangeStatus(workspace, context, Target.Id, painPointId, Codes.Parse<PainPointStatus>(status, PainPointRules.StatusField));
        return painPointId;
    }

    /// <summary>The If-Match of the request on the pain point, never on the use that carries it.</summary>
    public static ChangePainPointStatusCommand WithVersion(Guid stepId, Guid painPointId, string? status, int? version) =>
        new(stepId, painPointId, status) { Versions = version is { } read ? [VersionCheck.Of<PainPoint>(PainPoint.KeyOf(painPointId), read)] : [] };
}

/// <summary>An output of the "Other" window, whether the step already uses it, and the translations of its name by language (3.6, lot 13).</summary>
public sealed record AvailableOutputView(Document Document, bool Used, IReadOnlyDictionary<string, TextTranslationView> Translations);

/// <summary>What the translations need of the documents, their identifiers and their step: the files that translate never read a document nor where it lies.</summary>
internal static class DocumentBearers
{
    /// <summary>The step that declared a document, whose sheet gives the right on its name; null for a document absent.</summary>
    public static Guid? StepOf(ProjectWorkspace workspace, Guid documentId) => workspace.Document(documentId)?.StepId;

    /// <summary>
    /// The steps on whose sheet a pain point is written and its status chosen (<see cref="PainPointRules.ChangeStatus"/>): those
    /// that receive the document whose use carries it, never the one that gives the document; else the step it is raised on.
    /// </summary>
    public static IReadOnlyList<Guid> StepsOf(ProjectWorkspace workspace, PainPoint point)
    {
        var carriers = workspace.All<DocumentUse>().Where(use => use.PainPointId == point.Id && workspace.LiveStepOnLiveMap(use.StepId) is not null)
            .Select(use => use.StepId).Distinct().ToList();
        return carriers.Count > 0 ? carriers : point.StepId is { } raisedOn ? [raisedOn] : [];
    }

    /// <summary>The documents a sheet shows: those its step receives, then those it gives.</summary>
    public static IEnumerable<Guid> ShownIn(IEnumerable<ProposedInput> inputs, IEnumerable<StepOutput> outputs) =>
        inputs.Select(input => input.Document.Id).Concat(outputs.Select(output => output.Document.Id));
}

/// <summary>The outputs of one step of the map, for the "Other" window.</summary>
public sealed record AvailableOutputsView(Step Producer, IReadOnlyList<AvailableOutputView> Documents);

/// <summary>
/// `GET /api/steps/{id}/documents/available` (1.x `GET /api/etapes/{id}/documents/disponibles`, Lecteur): the "Other"
/// window, the outputs of the other steps of the map grouped by step. It reads the documents and their translations only,
/// never the map view.
/// </summary>
[RequiresRole(MemberRole.Reader)]
public sealed class GetAvailableDocumentsQuery(Guid stepId) : ProjectQuery<IReadOnlyList<AvailableOutputsView>>(AccessTarget.Step(stepId))
{
    public override WorkspaceContent Content => WorkspaceContent.Documents | WorkspaceContent.Translations;

    public override IReadOnlyList<AvailableOutputsView> Read(ProjectWorkspace workspace, QueryContext context)
    {
        var outputs = DocumentFlows.OtherOutputs(workspace, Target.Id);
        var translations = SheetTranslationProjection.DocumentsOf(workspace, outputs.SelectMany(output => output.Documents).Select(output => output.Document.Id));
        return [.. outputs.Select(output => new AvailableOutputsView(output.Producer, [.. output.Documents.Select(found =>
            new AvailableOutputView(found.Document, found.Used, translations.GetValueOrDefault(found.Document.Id) ?? ReadOnlyDictionary<string, TextTranslationView>.Empty))]))];
    }
}

/// <summary>
/// The document that a step declared, as every member reads it on the sheet of the step (Lecteur): one of its outputs or
/// of its external inputs, the step live on a live map; INTROUVABLE otherwise, a document of another step or of another
/// project not told from a missing one. Read by « Open the folder » of the desktop mode (ADR 104), which writes nothing;
/// it reads the documents only, never the map view.
/// </summary>
[RequiresRole(MemberRole.Reader)]
public sealed class GetStepDocumentQuery(Guid stepId, Guid documentId) : ProjectQuery<Document>(AccessTarget.Step(stepId))
{
    public override WorkspaceContent Content => WorkspaceContent.Documents;

    /// <summary>The documents of the step are those its sheet shows as its own (<see cref="DocumentFlows"/>): its outputs, then its inputs without a producer.</summary>
    public override Document Read(ProjectWorkspace workspace, QueryContext context) =>
        DocumentFlows.OutputsOf(workspace, Target.Id).Select(output => output.Document)
            .Concat(DocumentFlows.InputsOf(workspace, Target.Id).Where(input => input.Producer is null).Select(input => input.Document))
            .FirstOrDefault(document => document.Id == documentId) ?? throw DomainException.NotFound();
}
