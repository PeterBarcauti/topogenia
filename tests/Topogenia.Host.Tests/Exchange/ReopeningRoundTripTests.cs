// ReopeningRoundTripTests.cs
// The content of the 3.6 through the whole host on a real base (lot 13, tasks 13.16 and 13.21): a project with a validated sheet translated, notes, photos and names of tools is exported then imported, imported twice, exported again under the same fingerprint, kept by a milestone opened again and by a target state, copied as a .pmap 1.7 opened again and duplicated (task 13.20); nothing is lost on the way.

using System.Globalization;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Topogenia.Application.Commands;
using Topogenia.Application.Milestones;
using Topogenia.Application.Ports;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Host.Api.Exchange;
using Topogenia.Host.Tests.Api;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Milestones;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Host.Users;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Exchange;

public sealed partial class ReopeningRoundTripTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static readonly byte[] Board = CapturePhotos.Png(1600, 900);

    private static readonly byte[] Sketch = CapturePhotos.Png(800, 600);

    private static string Sha(byte[] content) => Convert.ToHexStringLower(SHA256.HashData(content));

    /// <summary>
    /// What a project holds of the content of the 3.6, written so that two projects of two codes and of other identifiers
    /// compare: its notes by their anchor, its photos by their content, its names of tools, its translations by the text
    /// they translate, the translations deposited of its validated versions, and the bytes of each content.
    /// </summary>
    private sealed record Held(IReadOnlyList<string> Notes, IReadOnlyList<string> Attachments, IReadOnlyList<string> Tools, IReadOnlyList<string> Translations,
        IReadOnlyList<string> Deposits, IReadOnlyList<string> Contents);

    private static async Task<ProjectWorkspace> WorkspaceAsync(ApiHost host, Guid projectId)
    {
        await using var scope = host.Services.CreateAsyncScope();
        return (await scope.ServiceProvider.GetRequiredService<IWorkspaceStore>().LoadAsync(projectId, WorkspaceContent.All, Token))!;
    }

    /// <summary>Writes records in the base, in place of the ones of the same key, with the contents of the photos they cite, as one request does.</summary>
    private static async Task SaveAsync(ApiHost host, Guid projectId, IReadOnlyList<IRecord> records, IReadOnlyDictionary<string, byte[]>? contents)
    {
        var present = await WorkspaceAsync(host, projectId);
        await using var scope = host.Services.CreateAsyncScope();
        var services = scope.ServiceProvider;
        RecordChange Written(IRecord record) => record is Translation translation && present.Find<Translation>(translation.Key) is { } former
            ? new RecordChange(ChangeKind.Modified, former, record)
            : new RecordChange(ChangeKind.Created, null, record);
        await services.GetRequiredService<IUnitOfWork>().RunAsync(async token =>
        {
            await services.GetRequiredService<IWorkspaceStore>().SaveAsync(new ChangeSet([.. records.Select(Written)]), token);
            if (contents is not null)
                await services.GetRequiredService<IMilestoneContentStore>().AddAttachmentsAsync(projectId, contents, token);
            return true;
        }, Token);
    }

    /// <summary>The number of a code of the project, without the code of the project that begins it.</summary>
    private static string Local(string code) => code[(code.IndexOf('-', StringComparison.Ordinal) + 1)..];

    private static async Task<Held> HeldAsync(ApiHost host, Guid projectId)
    {
        var workspace = await WorkspaceAsync(host, projectId);
        var steps = workspace.All<Step>().ToDictionary(step => step.Id, step => Local(step.Code));
        var sheets = workspace.All<StepSheet>().ToDictionary(sheet => sheet.Id, sheet => steps[sheet.StepId]);
        var notes = workspace.All<MapNote>().Where(note => note.DeletedAt is null).ToDictionary(note => note.Id, note => note.Text);
        var tools = workspace.All<ProjectTool>().ToDictionary(tool => tool.Id, tool => tool.Name);
        var operations = workspace.All<SheetOperation>().ToDictionary(operation => operation.Id, operation => $"{sheets[operation.SheetId]}#{operation.Position}");
        string Translated(Translation translation) => translation.ObjectType switch
        {
            TranslationObject.Note => notes.GetValueOrDefault(translation.ObjectId, "?"),
            TranslationObject.Tool => tools.GetValueOrDefault(translation.ObjectId, "?"),
            TranslationObject.Sheet => sheets.GetValueOrDefault(translation.ObjectId, "?"),
            TranslationObject.Operation => operations.GetValueOrDefault(translation.ObjectId, "?"),
            TranslationObject.Step => steps.GetValueOrDefault(translation.ObjectId, "?"),
            _ => string.Empty,
        };
        var attachments = workspace.All<MapAttachment>().Where(attachment => attachment.DeletedAt is null).ToList();
        IReadOnlyDictionary<string, byte[]> contents;
        await using (var scope = host.Services.CreateAsyncScope())
        {
            contents = await scope.ServiceProvider.GetRequiredService<IMilestoneContentStore>()
                .ReadAttachmentsAsync(projectId, [.. attachments.Select(attachment => attachment.ContentSha256).Distinct(StringComparer.Ordinal)], Token);
        }
        var versions = workspace.All<StepSheetVersion>().ToDictionary(version => version.Id, version => $"{sheets[version.SheetId]}v{version.VersionNumber}");
        static IReadOnlyList<string> Sorted(IEnumerable<string> lines) => [.. lines.Order(StringComparer.Ordinal)];
        return new Held(
            Sorted(notes.Keys.Select(id => workspace.All<MapNote>().Single(note => note.Id == id)).Select(note => string.Create(CultureInfo.InvariantCulture,
                $"{(note.MapId is not null ? "map" : note.StepId is { } step ? "step " + steps[step] : "flow")}|{note.Text}|{note.SourceLanguage}|{note.OffsetX}|{note.OffsetY}|{note.SortOrder}|{note.NeedsReview}|{note.InkColor}"))),
            Sorted(attachments.Select(attachment => string.Create(CultureInfo.InvariantCulture,
                $"{attachment.Name}|{attachment.Kind}|{attachment.MediaType}|{attachment.ContentSha256}|{attachment.ContentBytes}|{attachment.WidthPx}x{attachment.HeightPx}"))),
            Sorted(tools.Values),
            Sorted(workspace.All<Translation>().Select(translation =>
                $"{translation.ObjectType}|{Translated(translation)}|{translation.Field}|{translation.Language}|{translation.Text}|{translation.Source}|{translation.Stale}")),
            Sorted(workspace.All<StepSheetVersionTranslation>().Select(row =>
                $"{versions[row.VersionId]}|{row.Field}|{row.OperationRank}|{row.Language}|{row.Text}|{row.Source}|{row.Stale}")),
            Sorted(contents.Select(content => $"{content.Key}|{Sha(content.Value)}|{content.Value.Length}")));
    }

    private static void AssertSame(Held expected, Held actual)
    {
        Assert.Equal(expected.Notes, actual.Notes);
        Assert.Equal(expected.Attachments, actual.Attachments);
        Assert.Equal(expected.Tools, actual.Tools);
        Assert.Equal(expected.Translations, actual.Translations);
        Assert.Equal(expected.Deposits, actual.Deposits);
        Assert.Equal(expected.Contents, actual.Contents);
    }

    /// <summary>
    /// A project with a validated sheet of two operations, the two names of tools its save gave the project, every text
    /// translated into English, those of the sheet typed; then, written in the base as the gestures of the 3.6 write them
    /// (their routes come with the tasks 13.22 and after): three notes (on the map, on the step with an offset, to
    /// review), two photos of the map of which two cite one content, the translations of a note and of a name of tool,
    /// one of them to review, and a second validated version so that the first one keeps its translations deposited.
    /// <paramref name="before"/> is run on the project while it holds nothing yet that only the format 2.6 carries: its
    /// steps, their translations of the 3.5 and its validated sheet, whose names of tools have no translation.
    /// </summary>
    private async Task<(ApiProject Project, Held Held)> ProjectAsync(EngineKind kind, Func<ApiProject, Task>? before = null)
    {
        var host = await hosts.OfAsync(kind);
        var project = await ApiProject.CreateAsync(host);
        var step = await StepSheets.StepAsync(project, 0, "Mesurer");
        using var facilitator = project.Facilitator;
        object Sheet(string purpose) => new
        {
            fields = new
            {
                actor = new { value = "Régleur" }, purpose = new { value = purpose }, tools = new { value = "Pied à coulisse, Tableur" },
                duration_minutes = new { number = 20 }, frequency = new { value = "per_case" },
            },
            procedure = new object[] { new { text = "Relever la cote", tool = (string?)"Pied à coulisse" }, new { text = "Noter l'écart", tool = (string?)null } },
        };
        var saved = (await facilitator.PutAsync($"/api/steps/{step}/sheet", Sheet("Mesurer la pièce"), await StepSheets.ReadVersionAsync(facilitator, step))).Ok();
        (await facilitator.PostAsync($"/api/steps/{step}/sheet/validate", null, StepSheets.VersionOf(saved))).Ok();
        Assert.True(await ProjectTranslations.TranslateTheMapsAsync(facilitator, project.Id, "en") > 0);
        if (before is not null)
            await before(project);
        Assert.True(await ProjectTranslations.TranslateAllAsync(facilitator, project.Id, "en") > 0);
        // The translations of the sheet and of its operations typed in place of the automatic ones of the workbook, which a new text would remove.
        var drafted = await WorkspaceAsync(host, project.Id);
        var sheet = drafted.All<StepSheet>().Single();
        var author = drafted.Project.CreatedBy;
        Translation OfSheet(TranslationObject type, Guid id, TranslationField field, string text) =>
            new(type, id, field, "en", text, TranslationSource.Manual, drafted.Project.CreatedAt, author);
        await SaveAsync(host, project.Id,
        [
            OfSheet(TranslationObject.Sheet, sheet.Id, TranslationField.Actor, "Setter"), OfSheet(TranslationObject.Sheet, sheet.Id, TranslationField.Purpose, "Measure the part"),
            .. drafted.All<SheetOperation>().Select(operation => OfSheet(TranslationObject.Operation, operation.Id, TranslationField.Text, "en " + operation.Text)),
        ], null);
        // A second version deposits, for the first one, the translations of the texts it replaces.
        var again = (await facilitator.PutAsync($"/api/steps/{step}/sheet", Sheet("Mesurer la pièce finie"), await StepSheets.ReadVersionAsync(facilitator, step))).Ok();
        (await facilitator.PostAsync($"/api/steps/{step}/sheet/validate", null, StepSheets.VersionOf(again))).Ok();

        var workspace = await WorkspaceAsync(host, project.Id);
        var (at, by) = (workspace.Project.CreatedAt, workspace.Project.CreatedBy);
        MapNote Note(Guid? map, Guid? onStep, string text, int? x, int? y, int rank, bool review = false, NoteInkColor? ink = null) =>
            new(Guid.NewGuid(), project.Id, map, onStep, null, text, "fr", x, y, rank, review, ink, at, by, null, null, null, null, 1);
        MapAttachment Photo(string name, byte[] content, int width, int height) =>
            new(Guid.NewGuid(), project.Id, project.RootMapId, AttachmentKind.Photo, name, AttachmentMediaType.Png, Sha(content), content.Length, width, height, at, by,
                null, null, null, null, 1);
        var onStep = Note(null, step, "Cote à reprendre", 40, -120, 0, review: true, ink: NoteInkColor.Red);
        var tool = workspace.All<ProjectTool>().Single(tool => tool.Name == "Pied à coulisse");
        IRecord[] records =
        [
            Note(project.RootMapId, null, "Atelier du matin", null, null, 0), onStep, Note(null, step, "Seconde note", null, null, 1),
            Photo("tableau.png", Board, 1600, 900), Photo("tableau-bis.png", Board, 1600, 900), Photo("croquis.png", Sketch, 800, 600),
            new Translation(TranslationObject.Note, onStep.Id, TranslationField.Text, "en", "Dimension to take again", TranslationSource.Manual, at, by) { Stale = true },
            new Translation(TranslationObject.Tool, tool.Id, TranslationField.Name, "en", "Caliper", TranslationSource.Manual, at, by),
        ];
        await SaveAsync(host, project.Id, records, new Dictionary<string, byte[]> { [Sha(Board)] = Board, [Sha(Sketch)] = Sketch });

        var held = await HeldAsync(host, project.Id);
        Assert.Equal(3, held.Notes.Count);
        Assert.Equal(3, held.Attachments.Count);
        Assert.Equal(2, held.Contents.Count);
        Assert.Equal(["Pied à coulisse", "Tableur"], held.Tools);
        Assert.Contains(held.Translations, line => line.StartsWith("Note|Cote à reprendre|Text|en|Dimension to take again|", StringComparison.Ordinal) && line.EndsWith("|True", StringComparison.Ordinal));
        Assert.Contains(held.Translations, line => line.StartsWith("Tool|Pied à coulisse|Name|en|Caliper|", StringComparison.Ordinal));
        Assert.Contains(held.Translations, line => line.StartsWith("Sheet|", StringComparison.Ordinal));
        Assert.Contains(held.Translations, line => line.StartsWith("Operation|", StringComparison.Ordinal));
        Assert.NotEmpty(held.Deposits);
        return (project, held);
    }

    private static string FormatOf(byte[] package)
    {
        using var archive = new ZipArchive(new MemoryStream(package), ZipArchiveMode.Read);
        using var stream = archive.GetEntry("manifest.json")!.Open();
        using var document = JsonDocument.Parse(stream);
        return document.RootElement.GetProperty("formatVersion").GetString()!;
    }

    private static async Task<(byte[] Package, string Fingerprint)> ExportAsync(ApiClient client, Guid projectId)
    {
        var export = await client.PostAsync($"/api/projects/{projectId}/export", new { without_people = true });
        Assert.True(export.Headers.TryGetValue(ExchangeApi.ContentHashHeader, out var hash), "The export says its content fingerprint.");
        return (export.Bytes, hash!);
    }

    private static async Task<Guid> ImportAsync(ApiClient admin, byte[] package) =>
        (await admin.SendAsync(HttpMethod.Post, $"/api/projects/import?code={ApiProject.NewCode()}&with_members=false", package, null)).Ok(201).GetProperty("id").GetGuid();

    /// <summary>
    /// Exported then imported, everything comes back; imported a second time in the same base, the package meets no key of
    /// the first import; the project replaced by its own package (the code of a project is of its content), exported in its
    /// turn, holds the same and gives the same content fingerprint.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_project_of_the_3_6_exported_then_imported_twice_comes_back_whole_and_exports_the_same_fingerprint(EngineKind kind)
    {
        var (project, held) = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        using var admin = project.Admin;

        var (package, fingerprint) = await ExportAsync(facilitator, project.Id);
        Assert.Equal("2.6", FormatOf(package));
        // The preview counts what the import writes: the live translations and those deposited for a validated version.
        var preview = (await admin.SendAsync(HttpMethod.Post, $"/api/projects/import/preview?with_members=false&code={ApiProject.NewCode()}", package, null)).Ok();
        Assert.Equal(held.Translations.Count + held.Deposits.Count, preview.GetProperty("counts").GetProperty("translations").GetInt32());
        var first = await ImportAsync(admin, package);
        var second = await ImportAsync(admin, package);

        AssertSame(held, await HeldAsync(project.Host, first));
        AssertSame(held, await HeldAsync(project.Host, second));
        // The source keeps its own: the imports wrote new records, they moved none.
        AssertSame(held, await HeldAsync(project.Host, project.Id));
        var (one, other) = (await WorkspaceAsync(project.Host, first), await WorkspaceAsync(project.Host, second));
        Assert.Empty(one.All<SheetOperation>().Select(operation => operation.Id).Intersect(other.All<SheetOperation>().Select(operation => operation.Id)));
        Assert.Empty(one.All<MapNote>().Select(note => note.Id).Intersect(other.All<MapNote>().Select(note => note.Id)));

        var replaced = (await facilitator.SendAsync(HttpMethod.Post, $"/api/projects/{project.Id}/import?with_members=false", package, await project.ProjectVersionAsync()))
            .Ok(201).GetProperty("id").GetGuid();
        AssertSame(held, await HeldAsync(project.Host, replaced));
        var (_, again) = await ExportAsync(facilitator, replaced);
        Assert.Equal(fingerprint, again);
    }

    /// <summary>A milestone set on the project then opened as a new project keeps the notes, the photos with their bytes and the translations.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_milestone_set_on_a_project_of_the_3_6_opens_again_with_its_notes_its_photos_and_its_translations(EngineKind kind)
    {
        var (project, held) = await ProjectAsync(kind);
        using var admin = project.Admin;
        var milestone = MilestoneCalls.IdOf(await MilestoneCalls.SetAsync(project, "Avant l’atelier"));

        var opened = (await admin.PostAsync(MilestoneCalls.Open(project.Id, milestone), new { code = ApiProject.NewCode() })).Ok(201).GetProperty("id").GetGuid();

        AssertSame(held, await HeldAsync(project.Host, opened));
        AssertSame(held, await HeldAsync(project.Host, project.Id));
    }

    /// <summary>A target state created from the project keeps the notes, the photos with their bytes and the translations.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_target_state_of_a_project_of_the_3_6_keeps_its_notes_its_photos_and_its_translations(EngineKind kind)
    {
        var (project, held) = await ProjectAsync(kind);
        using var admin = project.Admin;

        var target = (await admin.PostAsync($"/api/projects/{project.Id}/target", new { code = ApiProject.NewCode(), name = "Mesures, état cible", label = "État d’origine" }))
            .Ok(201).GetProperty("id").GetGuid();

        // The target state is given a name of its own: the translation of the name of the source is not of it.
        AssertSame(held with { Translations = [.. held.Translations.Where(line => !line.StartsWith("Project|", StringComparison.Ordinal))] }, await HeldAsync(project.Host, target));
        AssertSame(held, await HeldAsync(project.Host, project.Id));
    }

    /// <summary>The package of a project with a milestone carries the milestone and what it cites: imported, the milestone opens again whole.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_milestone_carried_by_a_package_of_the_3_6_opens_again_whole_after_its_import(EngineKind kind)
    {
        var (project, held) = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        using var admin = project.Admin;
        await MilestoneCalls.SetAsync(project, "Avant l’atelier");

        var (package, _) = await ExportAsync(facilitator, project.Id);
        var imported = await ImportAsync(admin, package);
        var milestone = MilestoneCalls.IdOf(MilestoneCalls.Of((await admin.GetAsync(MilestoneCalls.MilestonesUrl(imported))).Ok())[^1]);
        var opened = (await admin.PostAsync(MilestoneCalls.Open(imported, milestone), new { code = ApiProject.NewCode() })).Ok(201).GetProperty("id").GetGuid();

        AssertSame(held, await HeldAsync(project.Host, imported));
        AssertSame(held, await HeldAsync(project.Host, opened));
    }

    /// <summary>
    /// The copy .pmap of the same project, with a note written in English besides (it came with a detail of another
    /// language), taken by its route; opened again, the project holds the notes, both texts of the English note and every
    /// translation a .pmap carries; duplicated, the same without the sheets. New identifiers everywhere, no photo, the source intact.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_pmap_copy_of_a_project_of_the_3_6_opened_again_and_duplicated_keeps_its_notes_and_every_text(EngineKind kind)
    {
        var (project, _) = await ProjectAsync(kind);
        using var admin = project.Admin;
        var before = await WorkspaceAsync(project.Host, project.Id);
        var english = new MapNote(Guid.NewGuid(), project.Id, project.RootMapId, null, null, "Evening check", "en", null, null, 1, false, null,
            before.Project.CreatedAt, before.Project.CreatedBy, null, null, null, null, 1);
        await SaveAsync(project.Host, project.Id, [english, new Translation(TranslationObject.Note, english.Id, TranslationField.Text, "fr", "Contrôle du soir",
            TranslationSource.Manual, before.Project.CreatedAt, before.Project.CreatedBy)], null);
        var held = await HeldAsync(project.Host, project.Id);

        var copy = (await admin.GetAsync($"/api/projects/{project.Id}/pmap?with_sheets=true")).Body;
        var opened = (await admin.PostAsync("/api/projects/import-pmap", new { content = copy, code = ApiProject.NewCode() })).Ok(201).GetProperty("id").GetGuid();
        var duplicated = (await admin.PostAsync($"/api/projects/{project.Id}/duplicate", new { code = ApiProject.NewCode() })).Ok(201).GetProperty("id").GetGuid();

        Assert.Contains("\"version\": \"1.7\"", copy, StringComparison.Ordinal);
        // The three photos are not in the file.
        Assert.All(new[] { "tableau", "croquis", Sha(Board), Sha(Sketch) }, word => Assert.DoesNotContain(word, copy, StringComparison.OrdinalIgnoreCase));
        // The file has one language, French: the French text of the English note is its text, the English one its translation.
        var notes = held.Notes.Select(line => line.Replace("|Evening check|en|", "|Contrôle du soir|fr|", StringComparison.Ordinal)).Order(StringComparer.Ordinal).ToList();
        var texts = Texts(held).Select(line => line == "Note|Evening check|Text|fr|Contrôle du soir" ? "Note|Contrôle du soir|Text|en|Evening check" : line)
            .Order(StringComparer.Ordinal).ToList();
        Assert.Contains("Note|Contrôle du soir|Text|en|Evening check", texts);
        var (again, twin) = (await HeldAsync(project.Host, opened), await HeldAsync(project.Host, duplicated));
        Assert.Equal(notes, again.Notes);
        Assert.Equal(notes, twin.Notes);
        Assert.Equal(texts, Texts(again));
        Assert.Equal(texts.Where(line => !line.StartsWith("Sheet|", StringComparison.Ordinal) && !line.StartsWith("Operation|", StringComparison.Ordinal)
            && !line.StartsWith("Tool|", StringComparison.Ordinal)), Texts(twin));
        Assert.Empty(again.Attachments.Concat(twin.Attachments));
        var born = new[] { await WorkspaceAsync(project.Host, opened), await WorkspaceAsync(project.Host, duplicated) };
        var source = await WorkspaceAsync(project.Host, project.Id);
        Assert.All(born, workspace =>
        {
            Assert.Empty(workspace.All<MapNote>().Select(note => note.Id).Intersect(source.All<MapNote>().Select(note => note.Id)));
            Assert.Empty(workspace.All<SheetOperation>().Select(operation => operation.Id).Intersect(source.All<SheetOperation>().Select(operation => operation.Id)));
        });
        Assert.Empty(born[1].All<StepSheet>());
        AssertSame(held, await HeldAsync(project.Host, project.Id));
    }

    /// <summary>The translations held, without their source and their witness, which a .pmap does not carry.</summary>
    private static List<string> Texts(Held held) => [.. held.Translations.Select(line => string.Join('|', line.Split('|')[..^2])).Order(StringComparer.Ordinal)];

    /// <summary>
    /// What the application counts while it writes a copy: the photos it leaves out, the translations « to review » whose
    /// witness it does not carry (a note and a purpose), as the host has them; the route gives the file, and says the same
    /// counts in its header (task 13.22).
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_application_counts_what_a_pmap_copy_leaves_out_and_the_route_says_it_beside_the_file(EngineKind kind)
    {
        var (project, _) = await ProjectAsync(kind);
        await using var scope = project.Host.Services.CreateAsyncScope();
        var services = scope.ServiceProvider;
        services.GetRequiredService<RequestUser>().User = await services.GetRequiredService<UserRunner>().SignInAsync(Logins.Admin, null, Token);

        var copy = await services.GetRequiredService<PmapApi>().CopyAsync(project.Id, "true", null, Token);

        Assert.Equal((3, 2), (copy.Attachments, copy.StaleMarks));
        using var admin = project.Admin;
        var route = await admin.GetAsync($"/api/projects/{project.Id}/pmap?with_sheets=true");
        Assert.Equal("topogenia", route.Ok().GetProperty("format").GetString());
        Assert.StartsWith("attachments=3, stale_marks=2, ", route.Headers[PmapApi.LeftOutHeader], StringComparison.Ordinal);
    }
}
