// PackageExporter.cs
// Adapter of the port of the export: the package written by PackageWriter, its file named by the rule of the 1.x export.

using System.Text;
using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Files;

namespace Topogenia.Interchange.Packages;

/// <summary><see cref="IPackageExporter"/> on <see cref="PackageWriter"/> (ADR 051).</summary>
public sealed class PackageExporter : IPackageExporter
{
    public IReadOnlySet<Guid> UsersNamedBy(ProjectWorkspace workspace) => PackageWriter.UsersNamedBy(workspace);

    public byte[] Write(PackageRequest request)
    {
        ArgumentNullException.ThrowIfNull(request);
        return PackageWriter.Write(request.Workspace, request.Logins, OptionsOf(request), new PackageStamp(request.ExportedAt, request.ExportedBy));
    }

    /// <summary>The package and its content fingerprint (format 2.4), in one writing: the fingerprint is that of the manifest the writer makes.</summary>
    public WrittenPackage WriteWithFingerprint(PackageRequest request)
    {
        ArgumentNullException.ThrowIfNull(request);
        return PackageWriter.Written(request.Workspace, request.Logins, OptionsOf(request), new PackageStamp(request.ExportedAt, request.ExportedBy), PackageLimits.Default);
    }

    /// <summary>The options of the writer for a request: everything the application keeps beside the workspace, as it gives it.</summary>
    public static PackageOptions OptionsOf(PackageRequest request)
    {
        ArgumentNullException.ThrowIfNull(request);
        return new PackageOptions(request.WithoutPeople)
        {
            BaselineProjectCode = request.BaselineProjectCode, Comments = request.Comments, FlowComments = request.FlowComments,
            Voices = request.Voices, MilestoneContents = request.MilestoneContents,
            AttachmentContents = request.AttachmentContents, Compatible35 = request.Compatible35,
        };
    }

    /// <summary>
    /// The entries without the people, the translations, the photos nor the source of a target state (ADR 095, P3d),
    /// without what is kept beside the workspace, which the writer is not given here: the comments of presentation
    /// (ADR 099), the voices of the project (ADR 103) and the milestones (ADR 120); and without any number of a rule nor the
    /// rule set (consigne 2.06): each frozen version is described without its numbers. The description keeps the shape of
    /// the format 2.5: nothing the format 2.6 adds (notes, attachments, identifiers, marks) is described.
    /// </summary>
    public IReadOnlyList<PackageText> Describe(ProjectWorkspace workspace)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        return PackageWriter.Entries(workspace, new Dictionary<Guid, string>(), new PackageOptions(WithoutPeople: true) { WithoutRules = true, Compatible35 = true })
            .Where(entry => entry.Path != PackageFormat.Translations)
            .Select(entry => new PackageText(entry.Path,
                Encoding.UTF8.GetString(entry.Path == PackageFormat.Project ? SnapshotEntries.Without(entry.Content) : entry.Content)))
            .ToList();
    }

    public string FileName(Project project, DateTime exportedAt)
    {
        ArgumentNullException.ThrowIfNull(project);
        return ExportFileName.Of(project.Code, project.Name, exportedAt, PackageFormat.Extension);
    }
}
