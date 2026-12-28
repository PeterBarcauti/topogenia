// ReopeningRoundTripTests.Hostile.cs
// A package 2.6 forged, at the three doors that read one and at the preview of the third (3.6, lot 13, review of the host tests, rank 3): a file that is no image, an image of another size than its header says, one that says a place, one followed by bytes after its end, one cut before it (review of the routes, 2b), half an offset, two names of tools that differ by their case, a translation of a tool that would be read as two; refused at each with its reason, the project to replace as it was.

using System.IO.Compression;
using System.Text;
using System.Text.Json.Nodes;
using Topogenia.Host.Tests.Api;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Exchange;

public sealed partial class ReopeningRoundTripTests
{
    /// <summary>What is forged, the reason of the refusal, and the words the sentence says for an image.</summary>
    public static TheoryData<EngineKind, string, string> Forgeries()
    {
        var data = new TheoryData<EngineKind, string, string>();
        foreach (var kind in Engines.All)
        {
            data.Add(kind.Data, "no-image", "image");
            data.Add(kind.Data, "other-size", "image");
            data.Add(kind.Data, "located", "metadata");
            data.Add(kind.Data, "followed", "metadata");
            data.Add(kind.Data, "cut", "image");
            data.Add(kind.Data, "half-offset", "schema");
            data.Add(kind.Data, "tool-twice", "values");
            data.Add(kind.Data, "tool-cut", "values");
        }
        return data;
    }

    /// <summary>The package with one thing changed, everything announced again in the manifest, as the export would write it; and the entry at fault.</summary>
    private static (byte[] Package, string Entry) Forged(byte[] package, string forgery)
    {
        var entries = EntriesOf(package);
        var manifest = JsonNode.Parse(entries["manifest.json"])!;
        JsonNode Announced(string path) => manifest["entries"]!.AsArray().Single(item => (string?)item!["path"] == path)!;
        void Change(string path, Action<JsonNode> change)
        {
            var node = JsonNode.Parse(entries[path])!;
            change(node);
            entries[path] = Encoding.UTF8.GetBytes(node.ToJsonString());
            var item = Announced(path);
            (item["size"], item["sha256"]) = (entries[path].LongLength, Sha(entries[path]));
        }
        IEnumerable<JsonObject> Headers(JsonNode node) => node["attachments"]!.AsArray().OfType<JsonObject>().Where(header => (string?)header["contentSha256"] == Sha(Sketch));

        var at = $"attachments/{Sha(Sketch)}";
        // Other bytes under the name and the type of the photo, their mark and their size right everywhere.
        void Put(byte[] content)
        {
            var item = Announced(at);
            entries.Remove(at);
            at = $"attachments/{Sha(content)}";
            entries[at] = content;
            (item["path"], item["size"], item["sha256"]) = (at, content.LongLength, Sha(content));
            Change("attachments.json", node =>
            {
                foreach (var header in Headers(node).ToList())
                    (header["contentSha256"], header["contentBytes"]) = (Sha(content), content.LongLength);
            });
        }
        switch (forgery)
        {
            case "no-image":
                Put(Encoding.UTF8.GetBytes("<!DOCTYPE html><html><body>Not a photo</body></html>"));
                break;
            case "located":
                Put(CapturePhotos.Png(800, 600, chunks: CapturePhotos.Chunk("eXIf", CapturePhotos.GpsDirectory())));
                break;
            case "followed":
                Put(CapturePhotos.Png(800, 600, after: Encoding.UTF8.GetBytes("<script>hidden()</script>")));
                break;
            case "cut":
                Put(Sketch[..^12]);
                break;
            case "other-size":
                Change("attachments.json", node => Assert.Single(Headers(node))["widthPx"] = 801);
                break;
            case "half-offset":
                at = "notes.json";
                Change(at, node => node["notes"]!.AsArray().OfType<JsonObject>().First(note => note.ContainsKey("offsetX")).Remove("offsetY"));
                break;
            case "tool-cut":
                at = "translations.json";
                Change(at, node => node["translations"]!.AsArray().OfType<JsonObject>().Single(line => (string?)line["text"] == "Caliper")["text"] = "Caliper, small");
                break;
            default:
                at = "project.json";
                Change(at, node =>
                {
                    // Beside the two of the project, whose translations still name them: the first one again, in capitals.
                    var tools = node["project"]!["tools"]!.AsArray();
                    var twin = tools.Single(tool => (string?)tool!["name"] == "Pied à coulisse")!.DeepClone();
                    twin["name"] = "PIED À COULISSE";
                    tools.Add(twin);
                });
                break;
        }
        entries["manifest.json"] = Encoding.UTF8.GetBytes(manifest.ToJsonString());
        return (PackageOf(entries), at);
    }

    private static Dictionary<string, byte[]> EntriesOf(byte[] package)
    {
        var entries = new Dictionary<string, byte[]>(StringComparer.Ordinal);
        using var archive = new ZipArchive(new MemoryStream(package), ZipArchiveMode.Read);
        foreach (var entry in archive.Entries)
        {
            using var stream = entry.Open();
            using var copy = new MemoryStream();
            stream.CopyTo(copy);
            entries[entry.FullName] = copy.ToArray();
        }
        return entries;
    }

    private static byte[] PackageOf(Dictionary<string, byte[]> entries)
    {
        using var written = new MemoryStream();
        using (var archive = new ZipArchive(written, ZipArchiveMode.Create, leaveOpen: true))
        {
            foreach (var (path, content) in entries)
            {
                using var stream = archive.CreateEntry(path).Open();
                stream.Write(content);
            }
        }
        return written.ToArray();
    }

    [Theory]
    [MemberData(nameof(Forgeries))]
    public async Task A_forged_package_of_the_3_6_is_refused_at_every_door_with_its_reason_and_the_project_to_replace_stays_whole(EngineKind kind, string forgery, string reason)
    {
        var (project, held) = await ProjectAsync(kind);
        using var facilitator = project.Facilitator;
        using var admin = project.Admin;
        var (package, fingerprint) = await ExportAsync(facilitator, project.Id);
        var (forged, entry) = Forged(package, forgery);
        var (projects, version) = ((await admin.GetAsync("/api/projects")).Ok().GetRawText(), await project.ProjectVersionAsync());

        var replies = new[]
        {
            await admin.SendAsync(HttpMethod.Post, $"/api/projects/import/preview?with_members=false&code={ApiProject.NewCode()}", forged, null),
            await admin.SendAsync(HttpMethod.Post, $"/api/projects/import?code={ApiProject.NewCode()}&with_members=false", forged, null),
            await facilitator.SendAsync(HttpMethod.Post, $"/api/projects/{project.Id}/import/preview?with_members=false", forged, null),
            await facilitator.SendAsync(HttpMethod.Post, $"/api/projects/{project.Id}/import?with_members=false", forged, version),
        };

        Assert.All(replies, reply =>
        {
            var details = reply.Refused(400, "PAQUET_INVALIDE");
            Assert.Equal(reason, details.GetProperty("reason").GetString());
            // A value refused by the core names its field; the reading of the package names the entry at fault.
            if (reason == "values")
                Assert.Equal(forgery == "tool-cut" ? "[\"translation.text\"]" : "[\"tool.unique\"]", details.GetProperty("fields").GetRawText());
            else
                Assert.Equal(entry, details.GetProperty("entry").GetString());
            if (reason == "image")
                Assert.Contains("JPEG, PNG", reply.Json.GetProperty("message").GetString(), StringComparison.Ordinal);
            if (reason == "metadata")
                Assert.Contains("lieu, date, appareil", reply.Json.GetProperty("message").GetString(), StringComparison.Ordinal);
        });
        // No project more, none in the trash, and the one to replace holds what it held: the sound package still replaces it.
        Assert.Equal(projects, (await admin.GetAsync("/api/projects")).Ok().GetRawText());
        Assert.Equal(version, await project.ProjectVersionAsync());
        AssertSame(held, await HeldAsync(project.Host, project.Id));
        Assert.Equal(fingerprint, (await ExportAsync(facilitator, project.Id)).Fingerprint);
        var replaced = (await facilitator.SendAsync(HttpMethod.Post, $"/api/projects/{project.Id}/import?with_members=false", package, version)).Ok(201).GetProperty("id").GetGuid();
        AssertSame(held, await HeldAsync(project.Host, replaced));
    }
}
