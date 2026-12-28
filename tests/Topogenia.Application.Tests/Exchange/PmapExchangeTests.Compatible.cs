// PmapExchangeTests.Compatible.cs
// The copy « compatible 3.5 » of a project (3.6, lot 13 task 13.20): the reduced document is the one written, and the copy counts what it left.

using Topogenia.Application.Exchange;
using Topogenia.Application.Ports;
using Topogenia.Application.Tests.Support;

namespace Topogenia.Application.Tests.Exchange;

public sealed partial class PmapExchangeTests
{
    private sealed partial class RecordingFormat
    {
        /// <summary>The document « Compatible 3.5 » was asked of, which this double hands back with a fixed count.</summary>
        public IPmapDocument? CompatibleOf { get; private set; }

        public PmapCompatible Compatible(IPmapDocument document)
        {
            CompatibleOf = document;
            return new PmapCompatible(document, new PmapAdditionsLeft(3, 2, 1));
        }
    }

    [Fact]
    public async Task The_copy_compatible_with_the_3_5_writes_the_reduced_document_and_counts_what_it_left()
    {
        var (fixture, format) = Arrange();
        fixture.ActingAs(fixture.Project.Reader);
        var export = new PmapCopyExport(fixture.Queries, format, new InMemoryAuditStore(fixture.Database), fixture.Project.Clock, fixture.Comments, fixture.FlowComments, fixture.Snapshot);

        format.Stale = (5, 3);

        var plain = await export.RunAsync(fixture.Project.ProjectId, withSheets: false, Token);
        Assert.Null(format.CompatibleOf);
        var compatible = await export.RunAsync(fixture.Project.ProjectId, withSheets: false, compatible: true, Token);

        Assert.Null(plain.Left);
        Assert.NotNull(format.CompatibleOf);
        Assert.Equal(new PmapAdditionsLeft(3, 2, 1), compatible.Left);
        Assert.Equal((0, 0), (plain.Attachments, compatible.Attachments));
        // The witnesses « to review » the file does not carry: all of them, and without those of the translations a compatible copy leaves out.
        Assert.Equal((5, 2), (plain.StaleMarks, compatible.StaleMarks));
    }
}
