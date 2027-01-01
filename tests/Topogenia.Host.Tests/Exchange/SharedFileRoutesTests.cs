// SharedFileRoutesTests.cs
// What the project in a shared file reads of the host (lot 7, ADR 129 points 4 and 12), on both databases: the content fingerprint of a package given by its preview, by its preview reduced to the fingerprint (`fingerprint_only`, read up to the manifest only) and by a header of the export, the same for two exports of an unchanged project; the languages of a package that this installation leaves out, named by the preview; a replacement with a stale version refused.

using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Topogenia.Application.Presentation;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Host.Api.Exchange;
using Topogenia.Host.Tests.Api;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Steps;
using Topogenia.Interchange.Packages;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Exchange;

public sealed class SharedFileRoutesTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private static readonly DateTime At = new(2026, 9, 1, 8, 0, 0, DateTimeKind.Utc);

    private async Task<ApiProject> ProjectAsync(EngineKind kind) => await ApiProject.CreateAsync(await hosts.OfAsync(kind));

    /// <summary>The export of a project without the people, as the shared file is written: its reply, bytes and headers.</summary>
    private static async Task<ApiResponse> ExportAsync(ApiProject project)
    {
        using var facilitator = project.Facilitator;
        var reply = await facilitator.PostAsync($"/api/projects/{project.Id}/export", new { without_people = true });
        Assert.True(reply.Status == 200, reply.Body);
        return reply;
    }

    /// <summary>The header of the content fingerprint of an export: 64 lowercase hexadecimal digits, never absent.</summary>
    private static string HashOf(ApiResponse export)
    {
        Assert.True(export.Headers.TryGetValue(ExchangeApi.ContentHashHeader, out var hash), "The export says its content fingerprint.");
        Assert.Matches("^[0-9a-f]{64}$", hash);
        return hash!;
    }

    /// <summary>
    /// The content fingerprint as the format defines it (format 2.4): the SHA-256 of the lines `path sha256` of the entries
    /// of the manifest as it is in the file, each ended by LF, in 64 lowercase hexadecimal digits.
    /// </summary>
    private static string ManifestHash(byte[] package)
    {
        using var archive = new ZipArchive(new MemoryStream(package), ZipArchiveMode.Read);
        using var reader = new StreamReader(archive.GetEntry("manifest.json")!.Open());
        using var manifest = JsonDocument.Parse(reader.ReadToEnd());
        var lines = new StringBuilder();
        foreach (var entry in manifest.RootElement.GetProperty("entries").EnumerateArray())
            lines.Append(entry.GetProperty("path").GetString()).Append(' ').Append(entry.GetProperty("sha256").GetString()).Append('\n');
        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(lines.ToString())));
    }

    private static async Task<JsonElement> PreviewNewAsync(ApiProject project, byte[] package)
    {
        using var admin = project.Admin;
        return (await admin.SendAsync(HttpMethod.Post, $"/api/projects/import/preview?with_members=false&code={ApiProject.NewCode()}", package, null)).Ok();
    }

    private static async Task<JsonElement> PreviewReplacementAsync(ApiProject project, byte[] package)
    {
        using var facilitator = project.Facilitator;
        return (await facilitator.SendAsync(HttpMethod.Post, $"/api/projects/{project.Id}/import/preview?with_members=false", package, null)).Ok();
    }

    private static IReadOnlyList<string?> Languages(JsonElement preview) =>
        [.. preview.GetProperty("ignored_languages").EnumerateArray().Select(language => language.GetString())];

    /// <summary>
    /// A French project with two steps and a flow, written by the writer of the export, without the people: its translations
    /// (object, language), the lines of the comments of its first step and of its flow, and its voices, by language.
    /// </summary>
    private static byte[] Package(string code, IEnumerable<(TranslationObject Object, string Language)> translations, IEnumerable<string> stepComments,
        IEnumerable<string> flowComments, IEnumerable<string> voices)
    {
        var (projectId, mapId, laneId, author) = (Guid.CreateVersion7(), Guid.CreateVersion7(), Guid.CreateVersion7(), Guid.CreateVersion7());
        Step Step(int number, string label) => new(Guid.CreateVersion7(), mapId, laneId, $"{code}-E{number:D3}", label, "fr", StepType.Task, number - 1, 0, null,
            AutomationStatus.Manual, null, At, author, null, null, null, null, 1);
        var (first, second) = (Step(1, "Commander"), Step(2, "Livrer"));
        var flow = new Flow(Guid.CreateVersion7(), mapId, first.Id, second.Id, null, At, author, null, null, null, null, 1);
        List<IRecord> records =
        [
            new Project(projectId, code, "Projet partagé", "fr", null, null, Classification.Internal, null, null, 0, At, author, null, null, null, null, 1),
            new ProcessMap(mapId, projectId, null, "Projet partagé", "fr", At, author, null, null, null, null, 1),
            new Lane(laneId, mapId, code + "-C01", "Acteur 1", "fr", LaneType.Person, null, LaneColors.ForIndex(0), 0, null, At, author, null, null, null, null, 1),
            first, second, flow,
            new ProjectCounter(projectId, CounterKind.Lane, 1), new ProjectCounter(projectId, CounterKind.Step, 2),
        ];
        foreach (var (target, language) in translations)
        {
            var (id, field) = target == TranslationObject.Project ? (projectId, TranslationField.Name) : (first.Id, TranslationField.Label);
            records.Add(new Translation(target, id, field, language, "Texte traduit", TranslationSource.Manual, At, author));
        }
        var options = new PackageOptions(WithoutPeople: true)
        {
            Comments = [.. stepComments.Select(language => new PresentationComment(first.Id, "Commentaire", language, CommentSource.Manual, 1, At, author))],
            FlowComments = [.. flowComments.Select(language => new FlowPresentationComment(flow.Id, "Commentaire", language, CommentSource.Manual, 1, At, author))],
            Voices = [.. voices.Select(language => new PresentationVoice(projectId, language, "Voix", false, 1, At, author))],
        };
        return PackageWriter.Write(new ProjectWorkspace(projectId, records), new Dictionary<Guid, string>(), options, new PackageStamp(At, null));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_preview_gives_the_content_hash_that_the_manifest_of_the_package_gives(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        var package = (await ExportAsync(project)).Bytes;

        var expected = ManifestHash(package);

        Assert.Equal(expected, (await PreviewNewAsync(project, package)).GetProperty("content_sha256").GetString());
        Assert.Equal(expected, (await PreviewReplacementAsync(project, package)).GetProperty("content_sha256").GetString());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Two_exports_of_an_unchanged_project_differ_in_bytes_and_share_their_content_hash(EngineKind kind)
    {
        var project = await ProjectAsync(kind);

        var first = await ExportAsync(project);
        var second = await ExportAsync(project);

        Assert.NotEqual(first.Bytes, second.Bytes);
        Assert.Equal(HashOf(first), HashOf(second));
        Assert.Equal(ManifestHash(second.Bytes), HashOf(second));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_export_says_in_a_header_the_content_hash_that_the_preview_of_its_bytes_gives(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        await project.AddStepAsync(1, "Saisir la demande");

        var export = await ExportAsync(project);

        Assert.Equal(HashOf(export), (await PreviewReplacementAsync(project, export.Bytes)).GetProperty("content_sha256").GetString());
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_change_of_the_project_changes_the_content_hash(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        var before = HashOf(await ExportAsync(project));

        await project.AddStepAsync(1, "Valider la demande");

        Assert.NotEqual(before, HashOf(await ExportAsync(project)));
    }

    /// <summary>
    /// "qq", "xx" and "zz" are configured nowhere: a translation of the project and one of a step in "zz", a line of the
    /// comment of a step in "xx", a line of the comment of a flow in "zz", a voice in "qq"; French is the language of
    /// origin, configured. Each language left out is named once, in ordinal order, by the preview of a new project and by
    /// the preview of a replacement, and nothing is written.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_preview_names_once_each_language_this_installation_leaves_out(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        var package = Package(ApiProject.NewCode(), [(TranslationObject.Project, "zz"), (TranslationObject.Step, "zz"), (TranslationObject.Step, "en")],
            stepComments: ["fr", "xx"], flowComments: ["zz"], voices: ["qq", "fr"]);
        using var admin = project.Admin;
        var projects = (await admin.GetAsync("/api/projects")).Ok().GetArrayLength();

        Assert.Equal(["qq", "xx", "zz"], Languages(await PreviewNewAsync(project, package)));
        Assert.Equal(["qq", "xx", "zz"], Languages(await PreviewReplacementAsync(project, package)));
        Assert.Equal(projects, (await admin.GetAsync("/api/projects")).Ok().GetArrayLength());
    }

    /// <summary>
    /// The project is French: a translation of its name in French is in its language of origin, left out by every entry
    /// (A-2.14-05) and so not counted, but it names no language left out here.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_translation_in_the_language_of_origin_is_no_language_left_out(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        var package = Package(ApiProject.NewCode(), [(TranslationObject.Project, "fr")], stepComments: [], flowComments: [], voices: []);

        var preview = await PreviewNewAsync(project, package);

        Assert.Equal(0, preview.GetProperty("counts").GetProperty("translations").GetInt32());
        Assert.Empty(Languages(preview));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_package_in_the_languages_configured_here_names_none(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        var package = Package(ApiProject.NewCode(), [(TranslationObject.Project, "en"), (TranslationObject.Step, "de")],
            stepComments: ["fr", "en"], flowComments: ["de"], voices: ["en"]);

        var preview = await PreviewNewAsync(project, package);

        Assert.Equal(2, preview.GetProperty("counts").GetProperty("translations").GetInt32());
        Assert.Empty(Languages(preview));
        Assert.Empty(Languages(await PreviewReplacementAsync(project, (await ExportAsync(project)).Bytes)));
    }

    private const string FingerprintOnly = "with_members=false&fingerprint_only=true";

    private static async Task<ApiResponse> FingerprintNewAsync(ApiClient client, byte[] package) =>
        await client.SendAsync(HttpMethod.Post, $"/api/projects/import/preview?{FingerprintOnly}&code={ApiProject.NewCode()}", package, null);

    private static async Task<ApiResponse> FingerprintReplacementAsync(ApiClient client, ApiProject project, byte[] package) =>
        await client.SendAsync(HttpMethod.Post, $"/api/projects/{project.Id}/import/preview?{FingerprintOnly}", package, null);

    /// <summary>The reply of the fingerprint alone: one field, `content_sha256`, nothing else of the preview.</summary>
    private static string? FingerprintOf(ApiResponse reply)
    {
        var body = reply.Ok();
        Assert.Equal(["content_sha256"], body.EnumerateObject().Select(field => field.Name));
        return body.GetProperty("content_sha256").GetString();
    }

    /// <summary>The package with its manifest as it is and every other entry broken (its bytes replaced, its size and hash no longer the ones announced).</summary>
    private static byte[] OtherEntriesBroken(byte[] package)
    {
        using var output = new MemoryStream();
        using (var source = new ZipArchive(new MemoryStream(package), ZipArchiveMode.Read))
        using (var target = new ZipArchive(output, ZipArchiveMode.Create, leaveOpen: true))
        {
            foreach (var entry in source.Entries)
            {
                using var from = entry.Open();
                using var to = target.CreateEntry(entry.FullName).Open();
                if (entry.FullName == "manifest.json")
                    from.CopyTo(to);
                else
                    to.Write("{ broken"u8);
            }
        }
        return output.ToArray();
    }

    /// <summary>The version of the format the manifest of a package says.</summary>
    private static string? FormatOf(byte[] package)
    {
        using var archive = new ZipArchive(new MemoryStream(package), ZipArchiveMode.Read);
        using var manifest = archive.GetEntry("manifest.json")!.Open();
        using var document = JsonDocument.Parse(manifest);
        return document.RootElement.GetProperty("formatVersion").GetString();
    }

    /// <summary>
    /// `fingerprint_only=true` gives the fingerprint of the whole preview, by the same function of the reader, on a
    /// package of a format before the 2.6 (a project without anything the 3.6 adds), on one of the format 2.6 (the sample,
    /// which carries no link of an image and so is not written in 2.7), where it is taken on the entries its own manifest
    /// announces, before any conversion, and on one of the current format (a project with an image linked to a step); for
    /// a new project and for a replacement.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_fingerprint_alone_is_the_content_hash_of_the_whole_preview(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var admin = project.Admin;
        using var facilitator = project.Facilitator;
        var linked = await ProjectAsync(kind);
        using (var author = linked.Facilitator)
        {
            var step = (await linked.AddStepAsync(0, "Commander")).Id;
            var address = $"/api/maps/{linked.RootMapId}/attachments?kind=photo&step_id={step}";
            Assert.Equal(200, (await author.SendAsync(HttpMethod.Post, address, CapturePhotos.Png(40, 30), null, ("X-File-Name", "ecran.png"))).Status);
        }
        byte[][] packages = [(await ExportAsync(project)).Bytes, File.ReadAllBytes(RepositoryPaths.Of("samples", "conges.topogenia")), (await ExportAsync(linked)).Bytes];
        Assert.Equal([false, true, false], packages.Select(package => FormatOf(package) == PackageFormat.VersionWithoutLinks));
        Assert.Equal([false, false, true], packages.Select(package => FormatOf(package) == PackageFormat.Version));
        Assert.True(System.Version.Parse(FormatOf(packages[0])!) < System.Version.Parse(PackageFormat.VersionWithoutLinks), FormatOf(packages[0]));
        foreach (var package in packages)
        {
            var whole = (await PreviewNewAsync(project, package)).GetProperty("content_sha256").GetString();

            Assert.Equal(ManifestHash(package), whole);
            Assert.Equal(whole, FingerprintOf(await FingerprintNewAsync(admin, package)));
            Assert.Equal(whole, FingerprintOf(await FingerprintReplacementAsync(facilitator, project, package)));
        }
    }

    /// <summary>Without the option, or with it false, the preview is the whole one, as before.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Without_the_option_the_preview_is_the_whole_one(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        var package = (await ExportAsync(project)).Bytes;

        var without = await PreviewReplacementAsync(project, package);
        var off = (await facilitator.SendAsync(HttpMethod.Post, $"/api/projects/{project.Id}/import/preview?with_members=false&fingerprint_only=false", package,
            null)).Ok();

        foreach (var preview in new[] { without, off })
        {
            Assert.Equal(project.Code, preview.GetProperty("package_code").GetString());
            Assert.Equal(1, preview.GetProperty("counts").GetProperty("maps").GetInt32());
            Assert.Equal(project.Code + "A", preview.GetProperty("trash_code").GetString());
        }
        Assert.Equal(without.GetRawText(), off.GetRawText());
    }

    /// <summary>
    /// The cost no longer depends on the project: only the manifest is read. A package whose every other entry is broken
    /// is refused by the whole preview, and still gives its fingerprint alone, the one of its manifest.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_fingerprint_alone_decompresses_no_entry_but_the_manifest(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        var package = (await ExportAsync(project)).Bytes;
        var broken = OtherEntriesBroken(package);

        (await facilitator.SendAsync(HttpMethod.Post, $"/api/projects/{project.Id}/import/preview?with_members=false", broken, null)).Refused(400, "PAQUET_INVALIDE");

        Assert.Equal(ManifestHash(package), FingerprintOf(await FingerprintReplacementAsync(facilitator, project, broken)));
    }

    /// <summary>
    /// For what it reads, the fingerprint alone refuses as the whole reading: not an archive, no manifest, a manifest out of
    /// its schema, a version too recent; an option that is neither `true` nor `false`; and the rights of the preview.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_fingerprint_alone_refuses_what_the_reading_refuses_and_keeps_the_rights(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var admin = project.Admin;
        using var facilitator = project.Facilitator;
        using var reader = project.Reader;
        var package = (await ExportAsync(project)).Bytes;

        Assert.Equal("archive", (await FingerprintNewAsync(admin, "not a zip"u8.ToArray())).Refused(400, "PAQUET_INVALIDE").GetProperty("reason").GetString());
        Assert.Equal("entries", (await FingerprintNewAsync(admin, Rezipped(package, manifest => null))).Refused(400, "PAQUET_INVALIDE").GetProperty("reason").GetString());
        Assert.Equal("schema", (await FingerprintNewAsync(admin, Rezipped(package, manifest => Changed(manifest, node => node.Remove("entries")))))
            .Refused(400, "PAQUET_INVALIDE").GetProperty("reason").GetString());
        (await FingerprintReplacementAsync(facilitator, project, Rezipped(package, manifest => Changed(manifest, node => node["formatVersion"] = "9.0"))))
            .Refused(400, "PAQUET_TROP_RECENT");
        Assert.Equal("fingerprint_only", (await facilitator.SendAsync(HttpMethod.Post, $"/api/projects/{project.Id}/import/preview?with_members=false&fingerprint_only=yes",
            package, null)).Refused(400, "VALEUR_INVALIDE").GetProperty("field").GetString());
        Assert.Equal(403, (await FingerprintNewAsync(facilitator, package)).Status);
        Assert.Equal(403, (await FingerprintReplacementAsync(reader, project, package)).Status);
    }

    /// <summary>A manifest changed by <paramref name="change"/>, written again.</summary>
    private static string Changed(string manifest, Action<System.Text.Json.Nodes.JsonObject> change)
    {
        var node = System.Text.Json.Nodes.JsonNode.Parse(manifest)!.AsObject();
        change(node);
        return node.ToJsonString();
    }

    /// <summary>The package with its manifest changed (or left out when the change gives null), every other entry as it is.</summary>
    private static byte[] Rezipped(byte[] package, Func<string, string?> manifest)
    {
        using var output = new MemoryStream();
        using (var source = new ZipArchive(new MemoryStream(package), ZipArchiveMode.Read))
        using (var target = new ZipArchive(output, ZipArchiveMode.Create, leaveOpen: true))
        {
            foreach (var entry in source.Entries)
            {
                using var reader = new StreamReader(entry.Open());
                var text = reader.ReadToEnd();
                var written = entry.FullName == "manifest.json" ? manifest(text) : text;
                if (written is null)
                    continue;
                using var to = new StreamWriter(target.CreateEntry(entry.FullName).Open(), new UTF8Encoding(false));
                to.Write(written);
            }
        }
        return output.ToArray();
    }

    /// <summary>
    /// The route of the replacement (relecture 31, point 4): a replacement sent with a stale version of the project is
    /// refused, CONFLIT_VERSION, and writes nothing; with the current version it is done and the old project waits in the
    /// trash (as `ImportRoutesTests.The_replaced_project_waits_in_the_trash_under_its_derived_code_with_its_audit_events`).
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_replacement_with_a_stale_version_is_refused_and_writes_nothing(EngineKind kind)
    {
        var project = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        var package = (await ExportAsync(project)).Bytes;
        var stale = await project.ProjectVersionAsync();
        (await facilitator.PutAsync($"/api/projects/{project.Id}/classification", new { classification = "confidential" }, stale)).Ok();
        var trash = (await facilitator.GetAsync("/api/trash")).Ok().GetProperty("projects").GetArrayLength();

        (await facilitator.SendAsync(HttpMethod.Post, $"/api/projects/{project.Id}/import?with_members=false", package, stale)).Refused(409, "CONFLIT_VERSION");

        Assert.Equal(project.Code, (await facilitator.GetAsync($"/api/projects/{project.Id}")).Ok().GetProperty("code").GetString());
        Assert.Equal(trash, (await facilitator.GetAsync("/api/trash")).Ok().GetProperty("projects").GetArrayLength());
        var replaced = (await facilitator.SendAsync(HttpMethod.Post, $"/api/projects/{project.Id}/import?with_members=false", package,
            await project.ProjectVersionAsync())).Ok(201);
        Assert.NotEqual(project.Id, replaced.GetProperty("id").GetGuid());
        Assert.Contains((await facilitator.GetAsync("/api/trash")).Ok().GetProperty("projects").EnumerateArray(),
            item => item.GetProperty("id").GetGuid() == project.Id);
    }

    /// <summary>
    /// The cost of the preview that each Ctrl+S of a linked project asks (lot 7, question Q3): a project of 5 000 steps in
    /// ten lanes, 4 990 flows and an English label for each step, imported, exported, then the preview of its replacement
    /// by its own export timed three times, whole, then three times with `fingerprint_only` (H1b). A measure, not a rule:
    /// run on demand, its durations written in the file that
    /// `TOPOGENIA_MEASURE_FILE` names.
    /// </summary>
    [Fact(Explicit = true)]
    public async Task Measure_the_preview_of_the_replacement_of_a_project_of_five_thousand_steps()
    {
        var host = await hosts.OfAsync(EngineKind.Sqlite);
        using var admin = host.As(Logins.Admin);
        var code = ApiProject.NewCode();
        var imported = (await admin.SendAsync(HttpMethod.Post, $"/api/projects/import?with_members=false&code={code}", Large(code), null)).Ok(201);
        var id = imported.GetProperty("id").GetGuid();
        var export = await admin.PostAsync($"/api/projects/{id}/export", new { without_people = true });
        Assert.Equal(200, export.Status);
        var lines = new List<string> { $"package: {export.Bytes.Length} bytes" };
        for (var attempt = 1; attempt <= 3; attempt++)
        {
            var started = System.Diagnostics.Stopwatch.GetTimestamp();
            (await admin.SendAsync(HttpMethod.Post, $"/api/projects/{id}/import/preview?with_members=false", export.Bytes, null)).Ok();
            lines.Add($"preview {attempt}: {System.Diagnostics.Stopwatch.GetElapsedTime(started).TotalMilliseconds:F0} ms");
        }
        for (var attempt = 1; attempt <= 3; attempt++)
        {
            var started = System.Diagnostics.Stopwatch.GetTimestamp();
            (await admin.SendAsync(HttpMethod.Post, $"/api/projects/{id}/import/preview?with_members=false&fingerprint_only=true", export.Bytes, null)).Ok();
            lines.Add($"fingerprint only {attempt}: {System.Diagnostics.Stopwatch.GetElapsedTime(started).TotalMilliseconds:F0} ms");
        }
        if (Environment.GetEnvironmentVariable("TOPOGENIA_MEASURE_FILE") is { Length: > 0 } file)
            await File.WriteAllLinesAsync(file, lines, TestContext.Current.CancellationToken);
    }

    /// <summary>A French project of 5 000 steps in ten lanes of one map, each lane a chain of flows, each step labelled in English too.</summary>
    private static byte[] Large(string code)
    {
        var (projectId, mapId, author) = (Guid.CreateVersion7(), Guid.CreateVersion7(), Guid.CreateVersion7());
        List<IRecord> records =
        [
            new Project(projectId, code, "Grand projet", "fr", null, null, Classification.Internal, null, null, 0, At, author, null, null, null, null, 1),
            new ProcessMap(mapId, projectId, null, "Grand projet", "fr", At, author, null, null, null, null, 1),
            new ProjectCounter(projectId, CounterKind.Lane, 10), new ProjectCounter(projectId, CounterKind.Step, 5000),
        ];
        for (var lane = 0; lane < 10; lane++)
        {
            var laneId = Guid.CreateVersion7();
            records.Add(new Lane(laneId, mapId, $"{code}-C{lane + 1:D2}", $"Acteur {lane + 1}", "fr", LaneType.Person, null, LaneColors.ForIndex(lane), lane, null,
                At, author, null, null, null, null, 1));
            Guid? previous = null;
            for (var column = 0; column < 500; column++)
            {
                var number = lane * 500 + column + 1;
                var step = new Step(Guid.CreateVersion7(), mapId, laneId, $"{code}-E{number:D3}", $"Étape {number}", "fr", StepType.Task, column, 0, null,
                    AutomationStatus.Manual, null, At, author, null, null, null, null, 1);
                records.Add(step);
                records.Add(new Translation(TranslationObject.Step, step.Id, TranslationField.Label, "en", $"Step {number}", TranslationSource.Manual, At, author));
                if (previous is { } source)
                    records.Add(new Flow(Guid.CreateVersion7(), mapId, source, step.Id, null, At, author, null, null, null, null, 1));
                previous = step.Id;
            }
        }
        return PackageWriter.Write(new ProjectWorkspace(projectId, records), new Dictionary<Guid, string>(), new PackageOptions(WithoutPeople: true),
            new PackageStamp(At, null));
    }
}
