// AttachmentReadOneStateTests.cs
// An image of a map read while it is taken away for good (3.6, lot 13, E-6): its header and its bytes are of one instant, never an image told damaged because it went between two reads.

using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Attachments;

public sealed class AttachmentReadOneStateTests(ApiHosts hosts) : IClassFixture<ApiHosts>
{
    /// <summary>
    /// The facilitator takes the image away, then the purge takes its bytes, between the reading of the header and the one
    /// of the bytes: the person who asked for the image gets it as it was, and the next one is told that it is not found.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task An_image_purged_while_it_is_read_is_served_as_it_was_never_told_damaged(EngineKind kind)
    {
        var project = await ApiProject.CreateAsync(await hosts.OfAsync(kind));
        using var facilitator = project.Facilitator;
        using var reader = project.Reader;
        var photo = CapturePhotos.Png(40, 30);
        var joined = (await facilitator.SendAsync(HttpMethod.Post, $"/api/maps/{project.RootMapId}/attachments?kind=photo", photo, null,
            ("X-File-Name", Uri.EscapeDataString("tableau.png")))).Ok().GetProperty("id").GetGuid();
        var race = new ReadRace("map_attachment", null, async () =>
        {
            (await facilitator.DeleteAsync($"/api/attachments/{joined}", 1)).Ok();
            Assert.NotEmpty((await CoreGestures.PurgeAsync(project.Host, 400)).Purged);
        });

        ApiResponse? served = null;
        await project.Host.WithServicesAsync(services => race.On(services), Logins.Reader, async racing => served = await racing.GetAsync($"/api/attachments/{joined}/content"));

        await race.AssertMetAsync();
        Assert.True(served!.Status == 200, $"{served.Status} {served.Body}");
        Assert.Equal(photo, served.Bytes);
        (await reader.GetAsync($"/api/attachments/{joined}/content")).Refused(404, "INTROUVABLE");
    }
}
