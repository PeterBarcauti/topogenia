// CollectionDocumentationTests.cs
// The published schema of the template collection loads, the sample follows it and each of its processes the schema of its version; the templates of the gallery open alone and together (ADR 114).

using System.Text.Json;
using System.Text.Json.Nodes;
using Topogenia.Domain.Raci;
using Topogenia.Domain.Values;
using Topogenia.Interchange.Pmap;
using Topogenia.Interchange.Schemas;
using Topogenia.Interchange.Tests.Support;
using static Topogenia.Interchange.Tests.Pmap.PmapCollectionReaderTests;

namespace Topogenia.Interchange.Tests.Pmap;

public sealed class CollectionDocumentationTests
{
    private static string Text(params string[] path) => File.ReadAllText(Path.Combine([RepositoryRoot.Path, .. path])).ReplaceLineEndings("\n");

    private static SchemaValidator CollectionSchema() =>
        new(JsonDocument.Parse(Text("schemas", "topogenia-collection-1.0.schema.json")).RootElement);

    /// <summary>The published schema of the version a process declares (ADR 091).</summary>
    private static SchemaValidator SchemaOf(JsonNode process) =>
        new(JsonDocument.Parse(Text("schemas", PublishedSchemas.For(process["version"]!.GetValue<string>()))).RootElement);

    private static List<SchemaError> Validate(SchemaValidator schema, string json) => [.. schema.Validate(JsonDocument.Parse(json).RootElement)];

    [Fact]
    public void The_published_schema_of_the_collection_loads_and_the_sample_follows_it_and_each_process_its_own_schema()
    {
        var schema = CollectionSchema();
        var sample = PmapReaderTests.Sample("exemple.pmaps");

        Assert.Empty(Validate(schema, sample));
        var processes = JsonNode.Parse(sample)!["processes"]!.AsArray();
        Assert.Equal(2, processes.Count);
        Assert.All(processes, process => Assert.Empty(SchemaOf(process!).Validate(JsonDocument.Parse(process!.ToJsonString()).RootElement)));
        // The two processes of the sample are the two samples of the .pmap, as they are (format-collection.md).
        Assert.True(JsonNode.DeepEquals(processes[0], JsonNode.Parse(PmapReaderTests.Sample("minimal.pmap"))));
        Assert.True(JsonNode.DeepEquals(processes[1], JsonNode.Parse(PmapReaderTests.Sample("cloture-mensuelle.pmap"))));

        // The schema refuses what the reader refuses at the envelope: what it does not describe is the process.
        Assert.NotEmpty(Validate(schema, Collection([Process("Un")], """, "language": "fr" """)));
        // HTML in the description, refused by the reader (PmapCollectionReaderTests), refused by the schema (audit 3.4, P3-04).
        Assert.NotEmpty(Validate(schema, Collection([Process("Un")], """, "description": "<script>x</script>" """)));
        Assert.Empty(Validate(schema, Collection([Process("Un")], """, "description": "Achats : 3 < 4" """)));
        Assert.NotEmpty(Validate(schema, Collection([])));
        Assert.NotEmpty(Validate(schema, Collection([Process("Un"), "42"])));
        Assert.NotEmpty(Validate(schema, Collection(Enumerable.Range(0, PmapFormat.ProcessesMax + 1).Select(i => Process($"P{i}")))));
        Assert.Empty(Validate(schema, Collection(Enumerable.Range(0, PmapFormat.ProcessesMax).Select(i => Process($"P{i}")))));
        Assert.NotEmpty(Validate(schema, Collection([Process("Un")]).Replace("topogenia-collection", "topogenia", StringComparison.Ordinal)));
        Assert.Equal(PmapFormat.ProcessesMax, JsonNode.Parse(Text("schemas", "topogenia-collection-1.0.schema.json"))!["properties"]!["processes"]!["maxItems"]!.GetValue<int>());
    }

    /// <summary>
    /// The templates of the gallery (lot 6a) as the site publishes them: the folder of the site is given by the bench that
    /// runs this test (TOPOGENIA_GALLERY_SITE), the French templates under modeles, the English ones under en/templates.
    /// </summary>
    private static readonly string? GallerySite = Environment.GetEnvironmentVariable("TOPOGENIA_GALLERY_SITE");

    [Fact]
    public void The_thirty_two_templates_of_the_gallery_open_alone_and_together_in_a_collection_by_language()
    {
        Assert.SkipUnless(GallerySite is not null && Directory.Exists(GallerySite), "TOPOGENIA_GALLERY_SITE does not name the folder of the site: this test runs where the site is built");
        var files = new[] { Path.Combine(GallerySite, "modeles"), Path.Combine(GallerySite, "en", "templates") }
            .SelectMany(folder => Directory.GetFiles(folder, "*.pmap", SearchOption.AllDirectories))
            .Where(file => file.EndsWith(".pmap", StringComparison.Ordinal)).Order(StringComparer.Ordinal).ToList();
        Assert.Equal(32, files.Count);
        // One folder per domain and per language.
        Assert.Equal(32, files.Select(Path.GetDirectoryName).Distinct(StringComparer.Ordinal).Count());

        foreach (var language in new[] { "fr", "en" })
        {
            var texts = files.Where(file => file.EndsWith($".{language}.pmap", StringComparison.Ordinal))
                .OrderBy(Path.GetFileName, StringComparer.Ordinal).Select(File.ReadAllText).ToList();
            Assert.Equal(16, texts.Count);
            var alone = texts.Select(text => Opened(text, language)).ToList();

            var collection = Collection(texts);
            Assert.Empty(Validate(CollectionSchema(), collection));
            var read = PmapCollectionReader.Read(collection, Settings);

            Assert.Empty(read.Errors);
            Assert.Equal(16, read.Processes.Count);
            Assert.All(read.Processes, process => Assert.Empty(process.Read.Errors));
            var at = new DateTime(2026, 11, 21, 0, 0, 0, DateTimeKind.Utc);
            Assert.Equal(alone.Select(document => PmapWriter.Write(document, "essai", at)),
                read.Processes.Select(process => PmapWriter.Write(process.Read.Document!, "essai", at)));
        }
    }

    /// <summary>
    /// The domains of the gallery as the site declares them (outils/galerie-domaines.json): their folders and slugs, and the
    /// languages each one declares in its names. French and English are on every domain; any other language is partial (ADR 146).
    /// </summary>
    private static readonly List<(string Folder, string Slug, string[] Languages)> GalleryDomains = GallerySite is not null && Directory.Exists(GallerySite)
        ? [.. JsonNode.Parse(File.ReadAllText(Path.Combine(GallerySite, "outils", "galerie-domaines.json")))!["domains"]!.AsArray().Select(domain => (
            domain!["folder"]!.GetValue<string>(), domain["slug"]!.GetValue<string>(),
            domain["names"]!.AsObject().Select(name => name.Key).Where(code => code is not ("fr" or "en")).Order(StringComparer.Ordinal).ToArray()))]
        : [];

    /// <summary>The languages of the test settings: French and English, then every partial language the site declares, named as English for the first lane.</summary>
    private static readonly LanguageSettings GalleryLanguages = new(
        ["fr", "en", .. GalleryDomains.SelectMany(domain => domain.Languages).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal)], "fr",
        new Dictionary<string, string>(PmapReaderTests.Languages.FirstLaneNames)
            .Concat(GalleryDomains.SelectMany(domain => domain.Languages).Distinct(StringComparer.Ordinal).Select(code => KeyValuePair.Create(code, PmapReaderTests.Languages.FirstLaneNames["en"])))
            .ToDictionary(pair => pair.Key, pair => pair.Value));

    private static readonly PmapReadSettings GallerySettings = new(GalleryLanguages, RaciRules.KnownLetters);

    [Fact]
    public void The_templates_of_each_partial_language_open_alone_and_together_and_bear_the_names_of_the_french_ones()
    {
        Assert.SkipUnless(GallerySite is not null && Directory.Exists(GallerySite), "TOPOGENIA_GALLERY_SITE does not name the folder of the site: this test runs where the site is built");
        var languages = GalleryDomains.SelectMany(domain => domain.Languages).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal).ToList();
        Assert.SkipWhen(languages.Count == 0, "No partial language is declared by the domains of the site");

        foreach (var language in languages)
        {
            var declared = GalleryDomains.Where(domain => domain.Languages.Contains(language)).ToList();
            var texts = new List<string>();
            foreach (var (folder, slug, _) in declared)
            {
                var own = Path.Combine(GallerySite!, language, "templates", folder);
                Assert.True(Directory.Exists(own), $"{language}/{folder}: the domain declares the language but the site has no folder for it");
                var files = Directory.GetFiles(own, $"*.{language}.pmap").Order(StringComparer.Ordinal).ToList();
                // A declared language is whole: models and collection, none of them missing, none empty.
                Assert.NotEmpty(files);
                Assert.True(Directory.GetFiles(own, $"*.{language}.pmaps").Length == 1, $"{language}/{folder}: one collection expected");
                foreach (var file in files)
                {
                    // The name of the model is the name of the French one, and of the English one, name for name.
                    var name = Path.GetFileName(file);
                    var french = name.Replace($".{language}.pmap", ".fr.pmap", StringComparison.Ordinal);
                    Assert.True(File.Exists(Path.Combine(GallerySite!, "modeles", slug, french)), $"{language}/{folder}/{name}: no French model of that name");
                    Assert.True(File.Exists(Path.Combine(GallerySite!, "en", "templates", folder, name.Replace($".{language}.pmap", ".en.pmap", StringComparison.Ordinal))), $"{language}/{folder}/{name}: no English model of that name");
                    texts.Add(File.ReadAllText(file));
                }
                // Its collection holds exactly its models.
                var collected = PmapCollectionReader.Read(File.ReadAllText(Directory.GetFiles(own, $"*.{language}.pmaps")[0]), GallerySettings);
                Assert.Empty(collected.Errors);
                Assert.Equal(files.Count, collected.Processes.Count);
            }

            var alone = texts.Select(text => Opened(text, language, GallerySettings, GalleryLanguages)).ToList();
            var collection = Collection(texts);
            Assert.Empty(Validate(CollectionSchema(), collection));
            var read = PmapCollectionReader.Read(collection, GallerySettings);

            Assert.Empty(read.Errors);
            Assert.Equal(texts.Count, read.Processes.Count);
            Assert.All(read.Processes, process => Assert.Empty(process.Read.Errors));
            var at = new DateTime(2026, 11, 21, 0, 0, 0, DateTimeKind.Utc);
            Assert.Equal(alone.Select(document => PmapWriter.Write(document, "essai", at)),
                read.Processes.Select(process => PmapWriter.Write(process.Read.Document!, "essai", at)));
        }
    }

    /// <summary>
    /// A template opened for good: read by the rules of the opening of a file, valid by the schema of its version, and built
    /// as a new project by the rules of the domain, with at least one sheet.
    /// </summary>
    private static PmapDocument Opened(string text, string language, PmapReadSettings? settings = null, LanguageSettings? languages = null)
    {
        var read = PmapReader.Read(text, settings ?? Settings);
        Assert.True(read.Document is not null, string.Join("\n", read.Errors.Select(error => $"{error.Path} : {error.Code}")));
        var document = read.Document!;
        Assert.Equal(language, document.Project.Language);
        Assert.Empty(SchemaOf(JsonNode.Parse(text)!).Validate(JsonDocument.Parse(text).RootElement));
        var built = PmapBuild.Run(PmapBuildTests.Context(RaciRules.KnownLetters), document, document.Project.Code ?? "PRJ", document.Project.Name,
            languages is null ? PmapBuildTests.Inputs() : PmapBuildTests.Inputs() with { Languages = languages });
        Assert.True(built.Counts.Steps > 0 && built.Counts.Sheets > 0, document.Project.Name);
        return document;
    }
}
