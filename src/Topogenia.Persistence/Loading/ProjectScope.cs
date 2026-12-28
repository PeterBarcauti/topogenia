// ProjectScope.cs
// The queries of the records of one project, composed by joins on the project and never by a list of identifiers (spec 4.3-2).

using Microsoft.EntityFrameworkCore;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;

namespace Topogenia.Persistence.Loading;

/// <summary>
/// Every table of a project reached from the project itself: the maps by their project, the lanes, steps, flows and
/// frames by their map, the roles, sheets and documents by their step, and so on. Each query is a join (an `EXISTS` on
/// the parent query), so no list of identifiers is ever sent and no limit of parameters applies, whatever the size of
/// the project (spec 4.3-2). Nothing is tracked: the records go into a workspace.
/// </summary>
internal sealed class ProjectScope
{
    private readonly AppDbContext context;
    private readonly Guid projectId;

    public ProjectScope(AppDbContext context, Guid projectId)
    {
        this.context = context;
        this.projectId = projectId;
    }

    public IQueryable<Project> Project => Of<Project>().Where(project => project.Id == projectId);

    public IQueryable<ProjectCounter> Counters => Of<ProjectCounter>().Where(counter => counter.ProjectId == projectId);

    public IQueryable<DeletionBatch> Batches => Of<DeletionBatch>().Where(batch => batch.ProjectId == projectId);

    public IQueryable<ProcessMap> Maps => Of<ProcessMap>().Where(map => map.ProjectId == projectId);

    public IQueryable<Lane> Lanes => Of<Lane>().Where(lane => Maps.Any(map => map.Id == lane.MapId));

    public IQueryable<Step> Steps => Of<Step>().Where(step => Maps.Any(map => map.Id == step.MapId));

    public IQueryable<Flow> Flows => Of<Flow>().Where(flow => Maps.Any(map => map.Id == flow.MapId));

    public IQueryable<StepRaci> Roles => Of<StepRaci>().Where(role => Steps.Any(step => step.Id == role.StepId));

    public IQueryable<Dissolution> Dissolutions => Of<Dissolution>().Where(dissolution => Maps.Any(map => map.Id == dissolution.MapId));

    public IQueryable<DissolutionStep> DissolutionSteps =>
        Of<DissolutionStep>().Where(step => Dissolutions.Any(dissolution => dissolution.Id == step.DissolutionId));

    public IQueryable<DissolutionObject> DissolutionObjects =>
        Of<DissolutionObject>().Where(item => Dissolutions.Any(dissolution => dissolution.Id == item.DissolutionId));

    public IQueryable<StepSheet> Sheets => Of<StepSheet>().Where(sheet => Steps.Any(step => step.Id == sheet.StepId));

    public IQueryable<SheetOperation> SheetOperations => Of<SheetOperation>().Where(operation => Sheets.Any(sheet => sheet.Id == operation.SheetId));

    public IQueryable<StepSheetVersion> SheetVersions => Of<StepSheetVersion>().Where(version => Sheets.Any(sheet => sheet.Id == version.SheetId));

    /// <summary>The translations deposited for the validated versions of the project (lot 13, cadrage 2.6).</summary>
    public IQueryable<StepSheetVersionTranslation> VersionTranslations =>
        Of<StepSheetVersionTranslation>().Where(deposit => SheetVersions.Any(version => version.Id == deposit.VersionId));

    /// <summary>The names of tools of the project (lot 13, cadrage 2.5, Q3).</summary>
    public IQueryable<ProjectTool> Tools => Of<ProjectTool>().Where(tool => tool.ProjectId == projectId);

    /// <summary>The notes of the maps of the project, live and deleted (lot 13, cadrage 2.7).</summary>
    public IQueryable<MapNote> Notes => Of<MapNote>().Where(note => note.ProjectId == projectId);

    /// <summary>The headers of the attachments of the maps of the project, live and deleted (lot 13, cadrage 2.10).</summary>
    public IQueryable<MapAttachment> Attachments => Of<MapAttachment>().Where(attachment => attachment.ProjectId == projectId);

    public IQueryable<Document> Documents => Of<Document>().Where(document => Steps.Any(step => step.Id == document.StepId));

    public IQueryable<DocumentUse> Uses => Of<DocumentUse>().Where(use => Documents.Any(document => document.Id == use.DocumentId));

    public IQueryable<PainPoint> PainPoints => Of<PainPoint>().Where(painPoint => painPoint.ProjectId == projectId);

    public IQueryable<PainPointStatusChange> PainPointHistory =>
        Of<PainPointStatusChange>().Where(change => PainPoints.Any(painPoint => painPoint.Id == change.PainPointId));

    /// <summary>The photos of the indicators of the project (Makigami M8, plan 3.1).</summary>
    public IQueryable<StreamSnapshot> Snapshots => Of<StreamSnapshot>().Where(snapshot => snapshot.ProjectId == projectId);

    /// <summary>The header of the rule set of the project, one at most (plan 3.5, ADR 118).</summary>
    public IQueryable<RuleSet> RuleSets => Of<RuleSet>().Where(set => set.ProjectId == projectId);

    /// <summary>The business rules of the project (plan 3.5, ADR 118).</summary>
    public IQueryable<Rule> Rules => Of<Rule>().Where(rule => rule.ProjectId == projectId);

    /// <summary>The summaries of the maps of the project, one per map at most (plan 3.1, lot R).</summary>
    public IQueryable<MapSummary> Summaries => Of<MapSummary>().Where(summary => Maps.Any(map => map.Id == summary.MapId));

    /// <summary>
    /// The translations of the project, of its maps, lanes, steps and flows (the objects of 1.x `translation`), of the
    /// summaries of its maps, and of the objects of the 3.6 (lot 13, cadrage 2.1): its sheets, operations, documents, pain
    /// points, notes and names of tools.
    /// </summary>
    public IQueryable<Translation> Translations => Of<Translation>().Where(translation =>
        (translation.ObjectType == TranslationObject.Project && translation.ObjectId == projectId)
        || (translation.ObjectType == TranslationObject.Map && Maps.Any(map => map.Id == translation.ObjectId))
        || (translation.ObjectType == TranslationObject.Lane && Lanes.Any(lane => lane.Id == translation.ObjectId))
        || (translation.ObjectType == TranslationObject.Step && Steps.Any(step => step.Id == translation.ObjectId))
        || (translation.ObjectType == TranslationObject.Flow && Flows.Any(flow => flow.Id == translation.ObjectId))
        || (translation.ObjectType == TranslationObject.Summary && Maps.Any(map => map.Id == translation.ObjectId))
        || (translation.ObjectType == TranslationObject.Sheet && Sheets.Any(sheet => sheet.Id == translation.ObjectId))
        || (translation.ObjectType == TranslationObject.Operation && SheetOperations.Any(operation => operation.Id == translation.ObjectId))
        || (translation.ObjectType == TranslationObject.Document && Documents.Any(document => document.Id == translation.ObjectId))
        || (translation.ObjectType == TranslationObject.PainPoint && PainPoints.Any(painPoint => painPoint.Id == translation.ObjectId))
        || (translation.ObjectType == TranslationObject.Note && Notes.Any(note => note.Id == translation.ObjectId))
        || (translation.ObjectType == TranslationObject.Tool && Tools.Any(tool => tool.Id == translation.ObjectId)));

    public IQueryable<ProjectMember> Members => Of<ProjectMember>().Where(member => member.ProjectId == projectId);

    /// <summary>The users that the members of the project name.</summary>
    public IQueryable<AppUser> MemberUsers => Of<AppUser>().Where(user => Members.Any(member => member.UserId == user.Id));

    /// <summary>The entries of the operation log of the project.</summary>
    public IQueryable<OperationLogEntry> OperationLog => Of<OperationLogEntry>().Where(entry => entry.ProjectId == projectId);

    /// <summary>The audit events about the project.</summary>
    public IQueryable<AuditEvent> Audit => Of<AuditEvent>().Where(item => item.ProjectId == projectId);

    /// <summary>The headers of the milestones of the project (3.5, ADR 120), never their frozen contents.</summary>
    public IQueryable<Milestone> Milestones => Of<Milestone>().Where(milestone => milestone.ProjectId == projectId);

    /// <summary>The contents of attachments the milestones of the project cite by their mark (lot 13, cadrage 2.10).</summary>
    public IQueryable<MilestoneAttachment> MilestoneAttachments =>
        Of<MilestoneAttachment>().Where(citation => Milestones.Any(milestone => milestone.Id == citation.MilestoneId));

    /// <summary>
    /// The records without version of type <typeparamref name="T"/> that belong to the project, or null for a type that
    /// has none: what a unit may write once it holds the lock of the project (<see cref="Writing.UnversionedCheck"/>, ADR 030).
    /// </summary>
    public IQueryable<T>? Unversioned<T>()
        where T : class, IRecord =>
        new IQueryable[]
        {
            Counters, Batches, DissolutionSteps, DissolutionObjects, SheetOperations, SheetVersions, VersionTranslations, PainPointHistory, OperationLog, Audit,
            RuleSets, Rules, MilestoneAttachments,
        }
            .OfType<IQueryable<T>>().FirstOrDefault();

    private IQueryable<T> Of<T>()
        where T : class => context.Set<T>().AsNoTracking();
}
