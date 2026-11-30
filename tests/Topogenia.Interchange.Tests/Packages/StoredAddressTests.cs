// StoredAddressTests.cs
// An address of a document kept by a 3.4 base with an invisible character (audit CYB-02, lot 12 C7): every gesture that reads the project again takes it cleaned, never refused (copy as .pmap with the sheets, package of a target state or of a shared file, thaw of a milestone), and a milestone compared to the live project sees no change of it; a deceptive address is still refused, naming the document and the code of its step (lot 14 K5).

using Topogenia.Application.Ports;
using Topogenia.Domain.Differences;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Projects;
using Topogenia.Domain.Raci;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using Topogenia.Interchange.Packages;
using Topogenia.Interchange.Pmap;
using Topogenia.Interchange.Tests.Pmap;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Interchange.Tests.Packages;

public sealed class StoredAddressTests
{
    private const string Form = "Formulaire de demande";

    private const string Clean = "https://exemple.invalid/formulaire";

    /// <summary>The address as a 3.4 base may keep it: a zero width space pasted inside it, which the 3.4 accepted.</summary>
    private const string Kept = "https://exemple.invalid/\u200Bformulaire";

    /// <summary>An address the 3.4 accepted and that deceives: the eye reads the first host, the browser opens the second one.</summary>
    private const string Deceptive = "https://intranet.exemple.fr@attaquant.exemple/formulaire";

    private static readonly IFrozenContents Frozen = new FrozenContentFormat();

    private static readonly LanguageSettings Languages = new(["fr", "en"], "fr", new Dictionary<string, string> { ["fr"] = "Acteur", ["en"] = "Actor" });

    private static long next;

    private static OperationContext Context() =>
        new(Guid.Parse("00000000-0000-0000-0000-0000000000c7"), SampleProject.At(1000), "fr", AppSettings.Default,
            () => new Guid($"12c70000-0000-0000-0000-{Interlocked.Increment(ref next):x12}"));

    /// <summary>The sample project whose form is linked to <paramref name="location"/>, written in the base as it is, as a 3.4 base keeps it.</summary>
    private static ProjectWorkspace StoredWith(string location) =>
        new SampleProject().With(record => record is Document { Name: Form } document ? document with { Location = location } : record).Workspace();

    private static string? FormIn(IEnumerable<IRecord> records) => records.OfType<Document>().Single(document => document.Name == Form).Location;

    /// <summary>A target state, a shared file opened or reloaded, an import: the package of the project read again and checked as an import is.</summary>
    private static (IReadOnlyList<IRecord> Records, IReadOnlyList<string> Violations) ReadAgain(ProjectWorkspace workspace)
    {
        var bytes = PackageWriter.Write(workspace, new Dictionary<Guid, string>(), new PackageOptions(true), new PackageStamp(SampleProject.At(500), null));
        var importer = new PackageImporter();
        var records = importer.Build(importer.Read(bytes), new ImportPlan(Context(), "CONGES", _ => null, WithMembers: false));
        return (records, ImportedRecords.Violations(new ProjectWorkspace(((Project)records[0]).Id, records), Languages));
    }

    [Fact]
    public void The_package_of_a_target_state_or_of_a_shared_file_takes_the_address_cleaned()
    {
        var (records, violations) = ReadAgain(StoredWith(Kept));

        Assert.Empty(violations);
        Assert.Equal(Clean, FormIn(records));
    }

    [Fact]
    public void A_milestone_frozen_on_the_address_thaws_with_the_address_cleaned()
    {
        var content = Frozen.Freeze(new FreezeRequest(StoredWith(Kept), [], [], []));

        var thawed = Frozen.Thaw(content, Frozen.Mark(content), Context());

        Assert.Equal(Clean, FormIn(thawed.Workspace.All<Document>()));
    }

    /// <summary>
    /// A milestone set on a project whose base keeps the address with its invisible character, compared to the project as it
    /// lives: the milestone thaws the address cleaned, the live project keeps it as written, and the comparison sees no
    /// change of the link, both sides read cleaned.
    /// </summary>
    [Fact]
    public void A_milestone_compared_to_the_live_project_sees_no_change_of_an_address_cleaned_on_one_side()
    {
        var live = StoredWith(Kept);
        var content = Frozen.Freeze(new FreezeRequest(live, [], [], []));
        var milestone = Frozen.Thaw(content, Frozen.Mark(content), Context()).Workspace;

        var compared = StateDifferences.Of(milestone, live, null);

        Assert.DoesNotContain(compared.Changes, change => change.Object == StateObject.Document);
        Assert.DoesNotContain(compared.Counts, count => count.Object == StateObject.Document);
    }

    /// <summary>The copy as .pmap with the sheets (of the project, of a branch, and what the assistant receives), opened again as a new project: the address cleaned at each step.</summary>
    [Fact]
    public void The_copy_as_pmap_with_the_sheets_takes_the_address_cleaned()
    {
        var format = new PmapFiles();

        var copy = format.Write(format.Outline(StoredWith(Kept), _ => new SheetViewer(false, true), null).Document, "Test", SampleProject.At(600));
        var opened = PmapBuild.Run(PmapBuildTests.Context(RaciRules.KnownLetters), PmapReaderTests.Read(copy, RaciRules.KnownLetters), "COPIE", "Copie",
            PmapBuildTests.Inputs());

        Assert.Contains(Clean, copy, StringComparison.Ordinal);
        Assert.Equal(Clean, FormIn(opened.Changes.Changes.Select(change => change.After).OfType<IRecord>()));
    }

    /// <summary>A deceptive address a 3.4 base kept is still refused when the project is read again: the package by its field, the copy with the sheets by the rule of the address.</summary>
    [Fact]
    public void A_deceptive_address_kept_by_a_3_4_base_is_still_refused_when_the_project_is_read_again()
    {
        var workspace = StoredWith(Deceptive);
        var format = new PmapFiles();

        var (_, violations) = ReadAgain(workspace);
        var copy = Assert.Throws<DomainException>(() => format.Write(format.Outline(workspace, _ => new SheetViewer(false, true), null).Document, "Test",
            SampleProject.At(600)));

        Assert.Equal(["document.location"], violations);
        Assert.Equal(ErrorCodes.InvalidAddress, copy.Code);
    }

    /// <summary>A web address with a backslash, which the 3.4 accepted: refused, as a deceptive address.</summary>
    private const string Backslashed = "https://intranet.exemple.fr\\attaquant.exemple/planning";

    private const string Planning = "Planning d'équipe";

    /// <summary>The documents a refusal names (lot 14 K5), each by its name and the code of its step, in the order given.</summary>
    private static (string?, string?)[] DocumentsOf(IReadOnlyDictionary<string, object?> details)
    {
        Assert.True(details.TryGetValue("documents", out var named), "The refusal names no document.");
        return [.. Assert.IsAssignableFrom<IEnumerable<IReadOnlyDictionary<string, object?>>>(named)
            .Select(document => (document["name"] as string, document["step"] as string))];
    }

    /// <summary>The code of the step of the document of that name.</summary>
    private static string StepOf(ProjectWorkspace workspace, string name) =>
        workspace.All<Step>().Single(step => step.Id == workspace.All<Document>().Single(document => document.Name == name).StepId).Code;

    /// <summary>Lot 14 K5: the thaw of a milestone frozen on a deceptive address is refused naming the document and the code of its step.</summary>
    [Fact]
    public void A_milestone_frozen_on_a_deceptive_address_is_refused_naming_the_document_and_its_step()
    {
        var workspace = StoredWith(Deceptive);
        var content = Frozen.Freeze(new FreezeRequest(workspace, [], [], []));

        var refusal = Assert.Throws<DomainException>(() => Frozen.Thaw(content, Frozen.Mark(content), Context()));

        Assert.Equal((ErrorCodes.InvalidPackage, (object?)"values"), (refusal.Code, refusal.Details["reason"]));
        Assert.Equal([(Form, StepOf(workspace, Form))], DocumentsOf(refusal.Details));
    }

    /// <summary>
    /// Lot 14 K5: the copy as .pmap with the sheets refuses a deceptive address naming each document at fault (an at sign,
    /// a backslash) and the code of its step, the field of the refusal kept; a document whose address holds is not named.
    /// </summary>
    [Fact]
    public void The_copy_as_pmap_refuses_a_deceptive_address_naming_each_document_at_fault_and_its_step()
    {
        var workspace = new SampleProject().With(record => record switch
        {
            Document { Name: Form } document => document with { Location = Deceptive },
            Document { Name: Planning } document => document with { Location = Backslashed, LocationType = LocationType.Url },
            _ => record,
        }).Workspace();
        var format = new PmapFiles();

        var refusal = Assert.Throws<DomainException>(() => format.Write(format.Outline(workspace, _ => new SheetViewer(false, true), null).Document, "Test",
            SampleProject.At(600)));

        Assert.Equal((ErrorCodes.InvalidAddress, (object?)"document.location"), (refusal.Code, refusal.Details["field"]));
        Assert.Equal([(Form, StepOf(workspace, Form)), (Planning, StepOf(workspace, Planning))], DocumentsOf(refusal.Details).Order());
    }

    /// <summary>Lot 14 K5: the opening of a .pmap whose document carries a deceptive address names the document and its step in the fault.</summary>
    [Fact]
    public void The_opening_of_a_pmap_whose_document_carries_a_deceptive_address_names_it_in_its_fault()
    {
        var faults = PmapReaderTests.Faults(PmapReaderTests.Doc($$"""
            { "lanes": [{{PmapReaderTests.TwoLanes}}],
              "steps": [{ "id": "e1", "lane": "c1", "label": "Produire", "sheet": { "outputs": [{ "name": "Bon", "location": "{{Deceptive}}" }] } }] }
            """));

        var fault = Assert.Single(faults);
        Assert.Equal(ErrorCodes.InvalidAddress, fault.Code);
        Assert.Equal([("Bon", "e1")], DocumentsOf(fault.Values));
    }
}
