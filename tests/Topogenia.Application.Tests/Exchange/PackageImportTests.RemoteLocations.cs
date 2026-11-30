// PackageImportTests.RemoteLocations.cs
// The preview of a package says how many addresses of its documents reach another machine (audit CYB-02), as the opening of a .pmap does; a replacement counts only those the project does not carry yet.

using Topogenia.Application.Tests.Support;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;

namespace Topogenia.Application.Tests.Exchange;

public sealed partial class PackageImportTests
{
    /// <summary>A network path on a server outside, which Windows may follow with the identity of the person (audit CYB-02).</summary>
    private const string OutsideShare = @"\\198.51.100.42\partage\proc.pdf";

    private const string WebPage = "https://exemple.test/mode-operatoire";

    /// <summary>
    /// Audit CYB-02, expected test 1: the preview of an import as a new project (import of a package, opening of a shared
    /// file) counts the distinct web addresses and network paths of the documents of the package; a drive path stays on the
    /// machine. Nothing is written.
    /// </summary>
    [Fact]
    public async Task The_preview_of_an_import_counts_the_distinct_addresses_of_its_documents_that_reach_another_machine()
    {
        var (fixture, _, import) = Arrange(new FakeImporter { Locations = [OutsideShare, WebPage, OutsideShare, @"D:\Achats\bon.pdf"] });
        var (plain, _, plainImport) = Arrange(new FakeImporter { Locations = [@"C:\Achats\bon.pdf"] });
        fixture.ActingAs(fixture.Project.Admin);
        plain.ActingAs(plain.Project.Admin);
        var before = fixture.Database.All<IRecord>().Count();

        var preview = await import.PreviewAsync([1], "ACH", withMembers: false, Token);
        var local = await plainImport.PreviewAsync([1], "ACH", withMembers: false, Token);

        Assert.Equal((2, 0), (preview.RemoteLocations, local.RemoteLocations));
        Assert.Equal(before, fixture.Database.All<IRecord>().Count());
    }

    /// <summary>
    /// Audit CYB-02, expected test 1 and point 1 of the correction: the preview of a replacement (the reload of a shared
    /// file, its link and replace) counts the remote addresses that the replaced project does not carry yet: a reload that brings a new server says
    /// it, a reload of the same links says nothing.
    /// </summary>
    [Fact]
    public async Task The_preview_of_a_replacement_counts_only_the_remote_addresses_the_replaced_project_does_not_carry()
    {
        var (fixture, _, import) = Arrange(new FakeImporter { Locations = [WebPage, OutsideShare] });
        var (same, _, sameImport) = Arrange(new FakeImporter { Locations = [WebPage] });
        foreach (var project in new[] { fixture.Project, same.Project })
        {
            project.Database.Add(new Document(project.NextId(), project.Step(0), DocumentDirection.Input, "Mode opératoire", WebPage, LocationType.Url, null, false,
                "fr", TestProject.Now, project.Facilitator.Id, null, null, 1));
        }
        fixture.ActingAs(fixture.Project.Facilitator);
        same.ActingAs(same.Project.Facilitator);

        var brought = await import.PreviewReplacementAsync(fixture.Project.ProjectId, [1], withMembers: false, Token);
        var kept = await sameImport.PreviewReplacementAsync(same.Project.ProjectId, [1], withMembers: false, Token);

        Assert.Equal((1, 0), (brought.RemoteLocations, kept.RemoteLocations));
    }

    /// <summary>
    /// A project whose base keeps an address with an invisible character pasted inside it (3.4), reloaded from its own file:
    /// the import takes the address cleaned, and the preview knows it as the one the project carries already.
    /// </summary>
    [Fact]
    public async Task The_preview_of_a_replacement_knows_an_address_the_base_keeps_with_an_invisible_character()
    {
        var (fixture, _, import) = Arrange(new FakeImporter { Locations = [WebPage] });
        var project = fixture.Project;
        project.Database.Add(new Document(project.NextId(), project.Step(0), DocumentDirection.Input, "Mode opératoire",
            "https://exemple.test/\u200Bmode-operatoire", LocationType.Url, null, false, "fr", TestProject.Now, project.Facilitator.Id, null, null, 1));
        fixture.ActingAs(project.Facilitator);

        var preview = await import.PreviewReplacementAsync(project.ProjectId, [1], withMembers: false, Token);

        Assert.Equal(0, preview.RemoteLocations);
    }
}
