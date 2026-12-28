// ReopeningRoundTripTests.Acceptance.cs
// The acceptance the review of the critical path asked of the package 2.6 through the whole host (lot 13): a real JPEG and real WebP, a map of more than 500 notes, milestones frozen in 2.5 and in 2.6 in one project, photos a milestone alone keeps past the purge, each exported, imported then opened again; a content the store lost refused in the words of a package.

using System.Globalization;
using Microsoft.Extensions.DependencyInjection;
using Topogenia.Application.Milestones;
using Topogenia.Application.Ports;
using Topogenia.Domain.Attachments;
using Topogenia.Domain.Model;
using Topogenia.Domain.Notes;
using Topogenia.Domain.Values;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Milestones;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Host.Tests.Steps;
using Topogenia.Interchange.Tests.Support;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Exchange;

public sealed partial class ReopeningRoundTripTests
{
    /// <summary>The identifiers of the milestones of a project, by name.</summary>
    private static async Task<Dictionary<string, Guid>> MilestonesAsync(ApiClient admin, Guid projectId) =>
        MilestoneCalls.Of((await admin.GetAsync(MilestoneCalls.MilestonesUrl(projectId))).Ok())
            .ToDictionary(milestone => milestone.GetProperty("name").GetString()!, MilestoneCalls.IdOf, StringComparer.Ordinal);

    /// <summary>A milestone opened as a new project, under a code of its own.</summary>
    private static async Task<Guid> OpenedAsync(ApiClient admin, Guid projectId, Guid milestoneId) =>
        (await admin.PostAsync(MilestoneCalls.Open(projectId, milestoneId), new { code = ApiProject.NewCode() })).Ok(201).GetProperty("id").GetGuid();

    /// <summary>The version of the format the content of a milestone was frozen in, as the store keeps it.</summary>
    private static async Task<string> FrozenInAsync(ApiHost host, Guid milestoneId)
    {
        await using var scope = host.Services.CreateAsyncScope();
        return (await scope.ServiceProvider.GetRequiredService<IMilestoneContentStore>().ReadAsync(milestoneId, Token))!.FormatVersion;
    }

    /// <summary>Exported, imported and opened again from its milestone: the import and the project opened both hold <paramref name="held"/>.</summary>
    private static async Task AssertTravelsAsync(ApiProject project, Held held)
    {
        using var facilitator = project.Facilitator;
        using var admin = project.Admin;
        await MilestoneCalls.SetAsync(project, "Relevé du matin");

        var (package, fingerprint) = await ExportAsync(facilitator, project.Id);
        Assert.Equal("2.6", FormatOf(package));
        var imported = await ImportAsync(admin, package);
        var opened = await OpenedAsync(admin, imported, Assert.Single(await MilestonesAsync(admin, imported)).Value);

        AssertSame(held, await HeldAsync(project.Host, imported));
        AssertSame(held, await HeldAsync(project.Host, opened));
        Assert.Equal(fingerprint, (await ExportAsync(facilitator, project.Id)).Fingerprint);
    }

    /// <summary>A photo of a camera (JPEG) and those a canvas writes (WebP, lossy, lossless, extended) keep each byte, with the notes and the translations around them.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_real_jpeg_and_real_webp_come_back_byte_for_byte_after_an_import_and_from_a_milestone(EngineKind kind)
    {
        var (project, _) = await ProjectAsync(kind);
        var source = (await WorkspaceAsync(project.Host, project.Id)).Project;
        await SaveAsync(project.Host, project.Id,
            [.. RealImages.Files.Select((file, rank) => new MapAttachment(Guid.NewGuid(), project.Id, project.RootMapId, AttachmentKind.Photo,
                string.Create(CultureInfo.InvariantCulture, $"releve-{rank}"), rank == 0 ? AttachmentMediaType.Jpeg : AttachmentMediaType.Webp,
                file.Mark, file.Content.Length, file.Width, file.Height, source.CreatedAt, source.CreatedBy, null, null, null, null, 1))],
            RealImages.Files.ToDictionary(file => file.Mark, file => file.Content));
        var held = await HeldAsync(project.Host, project.Id);
        Assert.Equal((7, 6), (held.Attachments.Count, held.Contents.Count));
        Assert.All(RealImages.Files, file => Assert.Contains($"{file.Mark}|{file.Mark}|{file.Content.Length}", held.Contents));

        await AssertTravelsAsync(project, held);
    }

    /// <summary>A map that holds more notes than a person may set on it (a detail or a file brought them) travels whole, its translations with it.</summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_map_of_more_than_five_hundred_notes_comes_back_whole_after_an_import_and_from_a_milestone(EngineKind kind)
    {
        const int added = MapNoteRules.MaxPerMap + 20;
        var (project, _) = await ProjectAsync(kind);
        var source = (await WorkspaceAsync(project.Host, project.Id)).Project;
        List<IRecord> records = [];
        for (var rank = 1; rank <= added; rank++)
        {
            var note = new MapNote(Guid.NewGuid(), project.Id, project.RootMapId, null, null, string.Create(CultureInfo.InvariantCulture, $"Relevé {rank}"), "fr",
                null, null, rank, rank % 7 == 0, NoteInkColor.Green, source.CreatedAt, source.CreatedBy, null, null, null, null, 1);
            records.Add(note);
            if (rank % 10 == 0)
            {
                records.Add(new Translation(TranslationObject.Note, note.Id, TranslationField.Text, "en", string.Create(CultureInfo.InvariantCulture, $"Reading {rank}"),
                    TranslationSource.Manual, source.CreatedAt, source.CreatedBy) { Stale = rank % 20 == 0 });
            }
        }
        await SaveAsync(project.Host, project.Id, records, null);
        var held = await HeldAsync(project.Host, project.Id);
        Assert.Equal(added + 3, held.Notes.Count);
        Assert.Equal(added / 10, held.Translations.Count(line => line.Contains("|Reading ", StringComparison.Ordinal)));

        await AssertTravelsAsync(project, held);
    }

    /// <summary>
    /// A milestone set while the project held nothing of the 3.6 stays in the format 2.5, one set since is in 2.6: one
    /// package carries both as they are, and after the import each one opens with what it froze.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Milestones_of_the_2_5_and_of_the_2_6_travel_together_and_each_one_opens_after_the_import(EngineKind kind)
    {
        const string older = "Avant la reprise", newer = "Après la reprise";
        Held? earlier = null;
        var (project, held) = await ProjectAsync(kind, async early =>
        {
            await MilestoneCalls.SetAsync(early, older);
            earlier = await HeldAsync(early.Host, early.Id);
        });
        Assert.NotNull(earlier);
        Assert.Empty(earlier.Notes.Concat(earlier.Attachments).Concat(earlier.Deposits));
        // The save of its sheet gave the project the names of tools it cites: records, no content that needs the format 2.6.
        Assert.Equal(["Pied à coulisse", "Tableur"], earlier.Tools);
        Assert.NotEmpty(earlier.Translations);
        await MilestoneCalls.SetAsync(project, newer);
        using var facilitator = project.Facilitator;
        using var admin = project.Admin;

        var (package, _) = await ExportAsync(facilitator, project.Id);
        Assert.Equal("2.6", FormatOf(package));
        var imported = await ImportAsync(admin, package);
        var milestones = await MilestonesAsync(admin, imported);

        Assert.Equal(2, milestones.Count);
        Assert.Equal(("2.5", "2.6"), (await FrozenInAsync(project.Host, milestones[older]), await FrozenInAsync(project.Host, milestones[newer])));
        AssertSame(held, await HeldAsync(project.Host, imported));
        AssertSame(earlier, await HeldAsync(project.Host, await OpenedAsync(admin, imported, milestones[older])));
        AssertSame(held, await HeldAsync(project.Host, await OpenedAsync(admin, imported, milestones[newer])));
    }

    /// <summary>The bytes a project keeps for its milestones, whether a photo of its maps still cites them or not: the marks the milestones cite, and what the base holds under them.</summary>
    private static async Task<IReadOnlyList<string>> KeptForMilestonesAsync(ApiHost host, Guid projectId)
    {
        var marks = (await WorkspaceAsync(host, projectId)).All<MilestoneAttachment>().Select(link => link.ContentSha256).Distinct(StringComparer.Ordinal).ToList();
        return [.. (await BytesAsync(host, projectId, [.. marks])).Select(content => $"{content.Key}|{Sha(content.Value)}|{content.Value.Length}").Order(StringComparer.Ordinal)];
    }

    private static async Task<IReadOnlyDictionary<string, byte[]>> BytesAsync(ApiHost host, Guid projectId, params string[] marks)
    {
        await using var scope = host.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<IMilestoneContentStore>().ReadAttachmentsAsync(projectId, marks, Token);
    }

    /// <summary>
    /// The photos, a note and a step removed after a milestone, then taken by the purge of the host once the retention has
    /// passed: the purge erases a photo no milestone keeps and the name of tool only the purged sheet cited, never the bytes
    /// the milestone cites. They travel for it, and it opens with them, with the note and with the step.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Photos_a_milestone_alone_keeps_outlive_the_purge_travel_with_it_and_come_back_when_it_opens(EngineKind kind)
    {
        var (project, _) = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        using var admin = project.Admin;
        var step = await StepSheets.StepAsync(project, 1, "Classer");
        (await facilitator.PutAsync($"/api/steps/{step}/sheet", new { fields = new { tools = new { value = "Perforatrice" } } }, await StepSheets.ReadVersionAsync(facilitator, step))).Ok();
        Assert.True(await ProjectTranslations.TranslateAllAsync(facilitator, project.Id, "en") > 0);
        var held = await HeldAsync(project.Host, project.Id);
        await MilestoneCalls.SetAsync(project, "Avant le retrait");
        // Attached after the milestone and removed with the others: nothing keeps its bytes past the purge.
        var late = CapturePhotos.Png(320, 200);
        await CoreGestures.RunAsync(project, (workspace, context) => AttachmentOperations.Attach(workspace, context,
            new AttachRequest(project.RootMapId, "photo", "tard.png", "image/png", Sha(late), late.Length, 320, 200)).Id, late);
        await CoreGestures.RunAsync(project, (workspace, context) =>
        {
            foreach (var photo in workspace.All<MapAttachment>().ToList())
                AttachmentOperations.Remove(workspace, context, photo.Id);
            return NoteOperations.Delete(workspace, context, MemberRole.Facilitator, workspace.All<MapNote>().Single(note => note.Text == "Atelier du matin").Id);
        });
        (await facilitator.DeleteAsync($"/api/steps/{step}", await project.StepVersionAsync(step))).Ok();

        // Before the end of the retention, everything waits in the trash.
        await CoreGestures.PurgeAsync(project.Host, 29);
        var waiting = await WorkspaceAsync(project.Host, project.Id);
        Assert.Equal((4, 3, 3), (waiting.All<MapAttachment>().Count(), waiting.All<MapNote>().Count(), waiting.All<ProjectTool>().Count()));
        await CoreGestures.PurgeAsync(project.Host, 31);
        var purged = await WorkspaceAsync(project.Host, project.Id);
        Assert.Equal((0, 2, 2), (purged.All<MapAttachment>().Count(), purged.All<MapNote>().Count(), purged.All<ProjectTool>().Count()));
        Assert.Equal(held.Contents, await KeptForMilestonesAsync(project.Host, project.Id));
        Assert.Empty(await BytesAsync(project.Host, project.Id, Sha(late)));
        var left = await HeldAsync(project.Host, project.Id);
        Assert.Contains(held.Translations, line => line.Contains("Perforatrice", StringComparison.Ordinal));
        Assert.DoesNotContain(left.Translations, line => line.Contains("Perforatrice", StringComparison.Ordinal) || line.Contains("Atelier du matin", StringComparison.Ordinal));

        var (package, _) = await ExportAsync(facilitator, project.Id);
        var imported = await ImportAsync(admin, package);
        Assert.Equal(held.Contents, await KeptForMilestonesAsync(project.Host, imported));
        var opened = await OpenedAsync(admin, imported, Assert.Single(await MilestonesAsync(admin, imported)).Value);

        AssertSame(left, await HeldAsync(project.Host, imported));
        AssertSame(held, await HeldAsync(project.Host, opened));
    }

    /// <summary>
    /// The bytes of a photo lost by the store (a base restored in part): the export and the target state are refused as a
    /// conflict of this base that names the photo (M-DD-2), never as a package received nor as a fault of the application.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_photo_whose_content_the_store_lost_is_refused_at_the_export_with_the_file_it_misses(EngineKind kind)
    {
        var (project, held) = await ProjectAsync(kind);
        await using (var scope = project.Host.Services.CreateAsyncScope())
        {
            await scope.ServiceProvider.GetRequiredService<IUnitOfWork>().RunAsync(async token =>
            {
                await scope.ServiceProvider.GetRequiredService<IMilestoneContentStore>().EraseAttachmentsAsync(project.Id, [Sha(Sketch)], token);
                return true;
            }, Token);
        }
        using var facilitator = project.Facilitator;
        using var admin = project.Admin;

        var replies = new[]
        {
            await facilitator.PostAsync($"/api/projects/{project.Id}/export", new { without_people = true }),
            await admin.PostAsync($"/api/projects/{project.Id}/target", new { code = ApiProject.NewCode(), name = "Mesures, état cible", label = "État d’origine" }),
        };

        Assert.All(replies, reply =>
        {
            var details = reply.Refused(409, "PIECE_JOINTE_ILLISIBLE");
            Assert.Equal("croquis.png", details.GetProperty("name").GetString());
        });
        // Nothing is written: the project keeps all but the lost content.
        AssertSame(held with { Contents = [.. held.Contents.Where(line => !line.StartsWith(Sha(Sketch), StringComparison.Ordinal))] }, await HeldAsync(project.Host, project.Id));
    }
}
