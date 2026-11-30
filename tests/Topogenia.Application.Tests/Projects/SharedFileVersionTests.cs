// SharedFileVersionTests.cs
// The writes of a project made outside its maps (the rule set loaded or taken away, a milestone set, renamed or deleted, the properties, the glossary of the translations) move its structure version on, as an edit of a map does: the version the shared file compares to say « nothing to save » (audit I-04).

using Topogenia.Application.Commands;
using Topogenia.Application.Milestones;
using Topogenia.Application.Projects;
using Topogenia.Application.Rules;
using Topogenia.Application.Tests.Rules;
using Topogenia.Application.Tests.Support;
using Topogenia.Domain.Model;

namespace Topogenia.Application.Tests.Projects;

public sealed class SharedFileVersionTests
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private sealed class Fixture
    {
        public Fixture()
        {
            Ports = new MilestonePorts(new FrozenContentsDouble(), new InMemoryMilestoneContentStore(Project.Database), Project.Voices, Project.Clock,
                AppSettings.Default);
        }

        public TestProject Project { get; } = new();

        public MilestonePorts Ports { get; }

        /// <summary>Runs a write and gives the structure version of the project before and after it, and the one its reply carries.</summary>
        public async Task<(int Before, int After, int Reply)> Moves<TResult>(ProjectCommand<TResult> command)
        {
            var before = Project.Project.StructureVersion;
            var outcome = await Project.Runner.RunAsync(command, Token);
            return (before, Project.Project.StructureVersion, outcome.StructureVersion);
        }
    }

    private static void MovedOn((int Before, int After, int Reply) versions)
    {
        Assert.Equal(versions.Before + 1, versions.After);
        Assert.Equal(versions.After, versions.Reply);
    }

    [Fact]
    public async Task Loading_and_taking_away_the_rule_set_move_the_structure_version_on()
    {
        var fixture = new Fixture();
        var id = fixture.Project.ProjectId;

        MovedOn(await fixture.Moves(ImportRulesCommand.WithVersion(id, MuseumRules.Upload(MuseumRules.Input("R1", "Constat d’état")), null)));
        MovedOn(await fixture.Moves(RemoveRulesCommand.WithVersion(id, null)));
    }

    [Fact]
    public async Task Setting_renaming_and_deleting_a_milestone_move_the_structure_version_on()
    {
        var fixture = new Fixture();
        var id = fixture.Project.ProjectId;
        var before = fixture.Project.Project.StructureVersion;
        var set = await fixture.Project.Runner.RunAsync(new SetMilestoneCommand(fixture.Ports, id, "Avant l’atelier", null), Token);
        Assert.Equal(before + 1, fixture.Project.Project.StructureVersion);

        MovedOn(await fixture.Moves(RenameMilestoneCommand.WithVersion(id, set.Result, "Avant l’atelier de mars", null, 1)));
        MovedOn(await fixture.Moves(DeleteMilestoneCommand.WithVersion(fixture.Ports, id, set.Result, 2)));
    }

    [Fact]
    public async Task The_properties_and_the_glossary_move_the_structure_version_on()
    {
        var fixture = new Fixture();
        var id = fixture.Project.ProjectId;

        MovedOn(await fixture.Moves(new ChangeClassificationCommand(id, "confidential")));
        MovedOn(await fixture.Moves(new ChangeWorkTimeCommand(id, 7m, 151m)));
        MovedOn(await fixture.Moves(new ChangeTranslationGlossaryCommand(id, "atelier = workshop")));
    }
}
