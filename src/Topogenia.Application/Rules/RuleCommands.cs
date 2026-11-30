// RuleCommands.cs
// The load of a file of business rules in place of the rule set of a project, and its removal: settings of the project, checked on its version, outside the operation log, audited without a text (plan 3.5, ADR 118, ADR 125).

using Topogenia.Application.Audit;
using Topogenia.Application.Authorization;
using Topogenia.Application.Commands;
using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Domain.Rules;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Application.Rules;

/// <summary>
/// `PUT /api/projects/{id}/rules`: the file loaded in place of the rule set of the project, all or nothing, because the
/// source makes law (<see cref="RuleSetRules.Replace"/>); a file without rule takes the rule set away, and the audit still
/// says a load. Animateur, with If-Match on the project (D06), as the glossary of the translations: it touches no map and
/// is no operation of a map, so it cannot be undone by Ctrl+Z (ADR 118, ADR 125). A file refused by its reader or by the
/// core writes nothing. The workspace holds the rule set besides the structure; no sheet is read.
/// </summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class ImportRulesCommand(Guid projectId, RulesUpload upload) : ProjectCommand<RuleSetChange>(AccessTarget.Project(projectId))
{
    public override WorkspaceContent Content => WorkspaceContent.Rules;

    public override string? AuditKind => AuditKinds.RulesImported;

    public override string? AuditDetails(ChangeSet changes) => AuditTrail.RulesImportedDetails(changes);

    public override Guid? MapOf(ProjectWorkspace workspace) => null;

    public override RuleSetChange Execute(ProjectWorkspace workspace, OperationContext context)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        ArgumentNullException.ThrowIfNull(upload);
        return RuleSetRules.Replace(workspace, context, upload.ContentFor(workspace.ProjectId), upload.FileName);
    }

    /// <summary>The If-Match of the request on the project.</summary>
    public static ImportRulesCommand WithVersion(Guid projectId, RulesUpload upload, int? version) =>
        new(projectId, upload) { Versions = ProjectVersion.Of(projectId, version) };
}

/// <summary>
/// `DELETE /api/projects/{id}/rules`: the rule set of the project taken away, its rules then its header
/// (<see cref="RuleSetRules.Remove"/>); the sheets keep the numbers they cite, which become unknown. Animateur, with
/// If-Match on the project, outside the operation log, like the load. Without a rule set nothing changes: neither the
/// version of the project nor an audit event.
/// </summary>
[RequiresRole(MemberRole.Facilitator)]
public sealed class RemoveRulesCommand(Guid projectId) : ProjectCommand<RuleSetChange>(AccessTarget.Project(projectId))
{
    public override WorkspaceContent Content => WorkspaceContent.Rules;

    public override string? AuditKind => AuditKinds.RulesRemoved;

    public override string? AuditDetails(ChangeSet changes) => AuditTrail.RulesRemovedDetails(changes);

    public override Guid? MapOf(ProjectWorkspace workspace) => null;

    public override RuleSetChange Execute(ProjectWorkspace workspace, OperationContext context) => new(0, 0, RuleSetRules.Remove(workspace));

    /// <summary>The If-Match of the request on the project.</summary>
    public static RemoveRulesCommand WithVersion(Guid projectId, int? version) =>
        new(projectId) { Versions = ProjectVersion.Of(projectId, version) };
}

/// <summary>The version of the project the client read, the one a load and a removal are checked on.</summary>
internal static class ProjectVersion
{
    public static IReadOnlyList<VersionCheck> Of(Guid projectId, int? version) =>
        version is { } read ? [VersionCheck.Of<Project>(Project.KeyOf(projectId), read)] : [];
}
