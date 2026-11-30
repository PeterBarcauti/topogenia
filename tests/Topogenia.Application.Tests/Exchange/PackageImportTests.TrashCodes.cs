// PackageImportTests.TrashCodes.cs
// The replacement of a project whose codes of the trash are all taken (ERGO-04): refused with their own code, the preview as the replacement, nothing written.

using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;

namespace Topogenia.Application.Tests.Exchange;

public sealed partial class PackageImportTests
{
    /// <summary>
    /// ERGO-04, essai 3, the replacement: every code the rule of the trash derives from PRJ taken (PRJA to PRJZ, PRJAA to
    /// PRJZZ, in the trash), the preview and the replacement are refused PROJET_CODES_CORBEILLE_EPUISES, which names the
    /// code and the start of its derived codes, never PROJET_CODE_EXISTANT (the person asked for the replacement, not for a
    /// code); the replaced project stays live under its code and nothing is written.
    /// </summary>
    [Fact]
    public async Task A_replacement_whose_codes_of_the_trash_are_used_up_is_refused_with_their_own_code_and_writes_nothing()
    {
        var (fixture, _, import) = Arrange();
        const string letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
        foreach (var code in letters.Select(letter => $"PRJ{letter}").Concat(letters.SelectMany(first => letters.Select(second => $"PRJ{first}{second}"))))
            fixture.OtherProject(code, fixture.Project.Facilitator, MemberRole.Facilitator, inTrash: true);
        fixture.ActingAs(fixture.Project.Facilitator);
        var before = fixture.Database.All<IRecord>().Count();

        var preview = await Assert.ThrowsAsync<DomainException>(() => import.PreviewReplacementAsync(fixture.Project.ProjectId, [1], withMembers: false, Token));
        var replacement = await Assert.ThrowsAsync<DomainException>(() => import.ReplaceAsync(fixture.Project.ProjectId, [1], withMembers: false, version: 1, Token));

        foreach (var refusal in new[] { preview, replacement })
        {
            Assert.Equal(("PROJET_CODES_CORBEILLE_EPUISES", RefusalKind.Conflict), (refusal.Code, refusal.Kind));
            Assert.Equal([("code", (object?)"PRJ"), ("prefix", "PRJ")], refusal.Details.OrderBy(pair => pair.Key, StringComparer.Ordinal).Select(pair => (pair.Key, pair.Value)));
        }
        Assert.False(fixture.Project.Project.IsInTrash);
        Assert.Equal("PRJ", fixture.Project.Project.Code);
        Assert.Equal(before, fixture.Database.All<IRecord>().Count());
        Assert.DoesNotContain(fixture.Database.All<Project>(), project => project.Code == "VIS");
    }
}
