// DanglingKeyImportRoutesTests.cs
// A package whose key names a record it does not hold, sent to the import routes (P.04, lot 2): refused 400 with what names the key, never by the database, and nothing written, for a new project as for a replacement.

using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using Topogenia.Application.Audit;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Host.Tests.Api;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Interchange.Packages;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Exchange;

public sealed class DanglingKeyImportRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private const string Code = "CLEF";

    /// <summary>The code of a step that the package does not hold.</summary>
    private const string Absent = Code + "-E099";

    private const string Manifest = "manifest.json";

    private static readonly DateTime At = new(2026, 9, 1, 8, 0, 0, DateTimeKind.Utc);

    /// <summary>
    /// A small valid package, written by the writer of the export as <see cref="TestPackages.TwoLanguages"/> is: a root map,
    /// its lane, one step, a pain point raised on it and the English translation of its label.
    /// </summary>
    private static byte[] Valid()
    {
        var (project, map, lane, step, author) = (Guid.CreateVersion7(), Guid.CreateVersion7(), Guid.CreateVersion7(), Guid.CreateVersion7(), Guid.CreateVersion7());
        IRecord[] records =
        [
            new Project(project, Code, "Projet aux clés", "fr", null, null, Classification.Internal, null, null, 0, At, author, null, null, null, null, 1),
            new ProcessMap(map, project, null, "Projet aux clés", "fr", At, author, null, null, null, null, 1),
            new Lane(lane, map, Code + "-C01", "Acteur 1", "fr", LaneType.Person, null, LaneColors.ForIndex(0), 0, null, At, author, null, null, null, null, 1),
            new Step(step, map, lane, Code + "-E001", "Commander", "fr", StepType.Task, 0, 0, null, AutomationStatus.Manual, null, At, author, null, null, null, null, 1),
            new PainPoint(Guid.CreateVersion7(), project, step, Code + "-I001", "Relances multiples", "fr", 2m, PainPointStatus.Reported, At, author, null, null, 1),
            new Translation(TranslationObject.Step, step, TranslationField.Label, "en", "Order", TranslationSource.Manual, At, author),
            new ProjectCounter(project, CounterKind.Lane, 1),
            new ProjectCounter(project, CounterKind.Step, 1),
            new ProjectCounter(project, CounterKind.PainPoint, 1),
        ];
        return PackageWriter.Write(new ProjectWorkspace(project, records), new Dictionary<Guid, string>(), new PackageOptions(WithoutPeople: true),
            new PackageStamp(At, null));
    }

    /// <summary>The valid package with one entry changed and announced again in the manifest (size and SHA-256), as the export would write it.</summary>
    private static byte[] Changed(string entry, Action<JsonNode> change)
    {
        var entries = Entries(Valid());
        var index = entries.FindIndex(item => item.Name == entry);
        var node = JsonNode.Parse(entries[index].Content)!;
        change(node);
        var content = Encoding.UTF8.GetBytes(node.ToJsonString());
        entries[index] = (entry, content);
        var manifestIndex = entries.FindIndex(item => item.Name == Manifest);
        var manifest = JsonNode.Parse(entries[manifestIndex].Content)!;
        var announced = manifest["entries"]!.AsArray().Single(item => (string?)item!["path"] == entry)!;
        announced["size"] = content.LongLength;
        announced["sha256"] = Convert.ToHexStringLower(SHA256.HashData(content));
        entries[manifestIndex] = (Manifest, Encoding.UTF8.GetBytes(manifest.ToJsonString()));
        return Zip(entries);
    }

    private static List<(string Name, byte[] Content)> Entries(byte[] package)
    {
        using var archive = new ZipArchive(new MemoryStream(package), ZipArchiveMode.Read);
        return [.. archive.Entries.Select(entry =>
        {
            using var stream = entry.Open();
            using var copy = new MemoryStream();
            stream.CopyTo(copy);
            return (entry.FullName, copy.ToArray());
        })];
    }

    private static byte[] Zip(IEnumerable<(string Name, byte[] Content)> entries)
    {
        using var stream = new MemoryStream();
        using (var archive = new ZipArchive(stream, ZipArchiveMode.Create, leaveOpen: true))
        {
            foreach (var (name, content) in entries)
            {
                using var item = archive.CreateEntry(name).Open();
                item.Write(content);
            }
        }
        return stream.ToArray();
    }

    private static byte[] PainPointOnAbsentStep() =>
        Changed(PackageFormat.PainPoints, node => node["painPoints"]![0]!["step"] = Absent);

    private static byte[] TranslationOfAbsentStep() =>
        Changed(PackageFormat.Translations, node =>
            node["translations"]!.AsArray().Single(translation => (string?)translation!["object"] == "step")!["step"] = Absent);

    /// <summary>The refusal names the key: the entry that holds it and the code it names, which the package does not hold.</summary>
    private static void AssertNamed(ApiResponse reply, string entry)
    {
        var details = reply.Refused(400, "PAQUET_INVALIDE");
        Assert.Equal(("reference", entry), (details.GetProperty("reason").GetString(), details.GetProperty("entry").GetString()));
        Assert.Equal([Absent], details.GetProperty("paths").EnumerateArray().Select(path => path.GetString()));
    }

    /// <summary>The preview and the import of a new project are both refused, and neither a project nor an import is written.</summary>
    private async Task AssertRefusedAsNewAsync(EngineKind kind, byte[] package, string entry)
    {
        using var admin = (await hosts.OfAsync(kind)).As(Logins.Admin);
        var projects = (await admin.GetAsync("/api/projects")).Ok().GetArrayLength();
        var imports = (await admin.GetAsync($"/api/admin/audit?kind={AuditKinds.ProjectImported}")).Ok().GetArrayLength();

        var preview = await admin.SendAsync(HttpMethod.Post, $"/api/projects/import/preview?with_members=false&code={ApiProject.NewCode()}", package, null);
        var import = await admin.SendAsync(HttpMethod.Post, $"/api/projects/import?with_members=false&code={ApiProject.NewCode()}", package, null);

        AssertNamed(preview, entry);
        AssertNamed(import, entry);
        Assert.Equal(projects, (await admin.GetAsync("/api/projects")).Ok().GetArrayLength());
        Assert.Equal(imports, (await admin.GetAsync($"/api/admin/audit?kind={AuditKinds.ProjectImported}")).Ok().GetArrayLength());
    }

    /// <summary>The package before its change is imported whole, its translation kept: each refusal below comes from its one change.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_package_before_its_change_is_imported_with_its_pain_point_and_its_translation(EngineKind kind)
    {
        using var admin = (await hosts.OfAsync(kind)).As(Logins.Admin);

        var preview = (await admin.SendAsync(HttpMethod.Post, $"/api/projects/import/preview?with_members=false&code={ApiProject.NewCode()}", Valid(), null)).Ok();
        var imported = (await admin.SendAsync(HttpMethod.Post, $"/api/projects/import?with_members=false&code={ApiProject.NewCode()}", Valid(), null)).Ok(201);

        Assert.Equal((1, 1), (preview.GetProperty("counts").GetProperty("pain_points").GetInt32(), preview.GetProperty("counts").GetProperty("translations").GetInt32()));
        var map = (await admin.GetAsync($"/api/maps/{imported.GetProperty("root_map_id").GetGuid()}")).Ok().GetProperty("map");
        var step = Assert.Single(map.GetProperty("steps").EnumerateArray());
        Assert.Equal("Order", step.GetProperty("translations").GetProperty("en").GetString());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_package_whose_pain_point_names_an_absent_step_is_refused_with_its_field_and_nothing_is_written(EngineKind kind) =>
        await AssertRefusedAsNewAsync(kind, PainPointOnAbsentStep(), PackageFormat.PainPoints);

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_package_whose_translation_names_an_absent_object_is_refused_the_same_way(EngineKind kind) =>
        await AssertRefusedAsNewAsync(kind, TranslationOfAbsentStep(), PackageFormat.Translations);

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_replacement_by_such_a_package_is_refused_and_the_project_stays(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        var version = await project.ProjectVersionAsync();

        foreach (var (package, entry) in new[] { (PainPointOnAbsentStep(), PackageFormat.PainPoints), (TranslationOfAbsentStep(), PackageFormat.Translations) })
        {
            AssertNamed(await facilitator.SendAsync(HttpMethod.Post, $"/api/projects/{project.Id}/import/preview?with_members=false", package, null), entry);
            AssertNamed(await facilitator.SendAsync(HttpMethod.Post, $"/api/projects/{project.Id}/import?with_members=false", package, version), entry);
        }

        var detail = (await facilitator.GetAsync($"/api/projects/{project.Id}")).Ok();
        Assert.Equal((project.Code, version), (detail.GetProperty("code").GetString(), detail.GetProperty("version").GetInt32()));
        var trash = (await facilitator.GetAsync("/api/trash")).Ok().GetProperty("projects");
        Assert.DoesNotContain(trash.EnumerateArray(), item => item.GetProperty("id").GetGuid() == project.Id);
    }
}
