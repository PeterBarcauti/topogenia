// DocumentAddressTests.cs
// The address of a document entered on a sheet (audit CYB-02, expected test 2): a web address whose host the eye misreads is refused as the address of a rule is, an invisible character pasted with an address is taken out; both rules belong to the core (DocumentLocation).

using Topogenia.Application.Documents;
using Topogenia.Application.Tests.Support;
using Topogenia.Domain.Documents;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using static Topogenia.Application.Tests.Sheets.SheetFixture;

namespace Topogenia.Application.Tests.Documents;

public sealed class DocumentAddressTests
{
    private static DocumentInput Located(string? location) => new("output", "Mode opératoire", location, null, false);

    /// <summary>
    /// The guards of the address of a rule (RuleAddress) on the part a browser reads as the host: credentials before an at
    /// sign, even with an invisible character before it, a backslash, a host written in another script, a numeric host a
    /// browser rewrites. Each one refused ADRESSE_INVALIDE on `location`, at the creation and at the change of a document,
    /// nothing written.
    /// </summary>
    [Theory]
    [InlineData("https://intranet.exemple.fr@attaquant.exemple/doc")]
    [InlineData("https://intranet.exemple.fr:443@attaquant.exemple/doc")]
    [InlineData("https://intranet.exemple.fr\u200B@attaquant.exemple/doc")]
    [InlineData("https://attaquant.exemple\\intranet.exemple.fr/doc")]
    [InlineData("https://intr\u0430net.exemple.fr/doc")]
    [InlineData("http://2130706433/doc")]
    [InlineData("http://0x7f.0.0.1/doc")]
    [InlineData("http://0177.0.0.1/doc")]
    public async Task A_web_address_whose_host_is_not_the_one_read_is_refused_at_the_creation_and_at_the_change(string address)
    {
        var project = new TestProject();
        var step = project.Step(0);
        var kept = (await project.Runner.RunAsync(new AddDocumentCommand(step, Located("https://exemple.test/mode-operatoire")), Token)).Result;

        var created = await Refused(project, new AddDocumentCommand(step, Located(address)));
        var changed = await Refused(project, new UpdateDocumentCommand(step, kept, Located(address)));

        foreach (var refusal in new[] { created, changed })
            Assert.Equal((ErrorCodes.InvalidAddress, (object?)DocumentRules.LocationField), (refusal.Code, refusal.Details["field"]));
        Assert.Equal("https://exemple.test/mode-operatoire", Assert.Single(project.Database.All<Document>()).Location);
    }

    /// <summary>
    /// Decision of the lot (CYB-02): an invisible character, a mark of direction or a line break pasted with an address is
    /// taken out at the entry, the address kept clean with its link, never refused.
    /// </summary>
    [Theory]
    [InlineData("https://exemple.test/\u200Bmode-operatoire")]
    [InlineData("https://exemple.test/mode\u200F-operatoire")]
    [InlineData("https://exemple.test/mode-\noperatoire\t")]
    public async Task An_invisible_character_pasted_with_an_address_is_taken_out_at_the_entry(string address)
    {
        var project = new TestProject();

        var added = (await project.Runner.RunAsync(new AddDocumentCommand(project.Step(0), Located(address)), Token)).Result;

        Assert.Equal("https://exemple.test/mode-operatoire", project.Database.Get<Document>(Document.KeyOf(added)).Location);
    }

    /// <summary>What a person enters every day stays accepted: an address of an intranet in clear, a numeric host in its four numbers, a port, a letter in percent form, a network path.</summary>
    [Theory]
    [InlineData("https://docs.exemple.test/mode-operatoire")]
    [InlineData("http://intranet/a.xlsx")]
    [InlineData("http://192.0.2.10/doc")]
    [InlineData("https://exemple.test:8443/doc?version=2#page")]
    [InlineData("https://exemple.test/Qualit%C3%A9.xlsx")]
    [InlineData("\\\\serveur\\partage\\proc.pdf")]
    public async Task An_address_a_person_enters_every_day_stays_accepted(string address)
    {
        var project = new TestProject();

        var added = (await project.Runner.RunAsync(new AddDocumentCommand(project.Step(0), Located(address)), Token)).Result;

        Assert.Equal(address, project.Database.Get<Document>(Document.KeyOf(added)).Location);
    }
}
