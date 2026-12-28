// ObjectRightOrderTests.cs
// The right on the object a command names comes before its version (3.6, lot 13, independent review of the routes, M-13.22-1): the order of the template, and every command below the facilitator that checks a version says how it settles that right.

using System.Reflection;
using Topogenia.Application.Authorization;
using Topogenia.Application.Commands;
using Topogenia.Application.Documents;
using Topogenia.Application.Notes;
using Topogenia.Application.Ports;
using Topogenia.Application.Sheets;
using Topogenia.Application.Tests.Support;
using Topogenia.Domain.Errors;
using Topogenia.Domain.Model;
using Topogenia.Domain.Notes;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;
using static Topogenia.Application.Tests.Sheets.SheetFixture;

namespace Topogenia.Application.Tests.Commands;

public sealed class ObjectRightOrderTests
{
    /// <summary>A gesture open to a contributor on a lane, that its object refuses him.</summary>
    [RequiresRole(MemberRole.Contributor)]
    private sealed class RefusedLaneProbe(Guid laneId) : ProjectCommand<bool>(AccessTarget.Lane(laneId))
    {
        public (MemberRole? Role, Guid User)? Asked { get; private set; }

        public override Guid? MapOf(ProjectWorkspace workspace) => workspace.LiveLane(Target.Id).MapId;

        public override void EnsureAccess(ProjectWorkspace workspace, Guid userId)
        {
            Asked = (Role, userId);
            throw DomainException.Forbidden();
        }

        public override bool Execute(ProjectWorkspace workspace, OperationContext context) => throw new InvalidOperationException("Never run.");
    }

    /// <summary>A gesture on a note whose version comes with its constructor and that names nothing it does to the note: its right is never asked.</summary>
    [RequiresRole(MemberRole.Contributor)]
    private sealed class SilentNoteProbe : NoteCommand<bool>
    {
        public SilentNoteProbe(Guid noteId, int version)
            : base(AccessTarget.Note(noteId)) => Versions = [VersionCheck.Of<MapNote>(MapNote.KeyOf(noteId), version)];

        protected override IReadOnlyList<NoteGesture> Gestures => [];

        public override bool Execute(ProjectWorkspace workspace, OperationContext context) => throw new InvalidOperationException("Never run.");
    }

    [Theory]
    [InlineData(null)]
    [InlineData(1)]
    [InlineData(99)]
    public async Task The_right_on_the_object_is_refused_before_a_version_missing_or_stale(int? version)
    {
        var project = new TestProject();
        project.ActingAs(project.Contributor);
        project.Versions.IsMissing = version is null;
        var command = new RefusedLaneProbe(project.LaneId) { Versions = version is { } read ? [VersionCheck.Of<Lane>(Lane.KeyOf(project.LaneId), read)] : [] };
        var refusal = await Assert.ThrowsAsync<DomainException>(() => project.Runner.RunAsync(command, TestContext.Current.CancellationToken));
        Assert.Equal((ErrorCodes.AccessDenied, 0), (refusal.Code, refusal.Details.Count));
        Assert.Equal((MemberRole.Contributor, project.Contributor.Id), command.Asked);
        Assert.Equal(0, project.Project.StructureVersion);
    }

    /// <summary>
    /// A step without content keeps its own refusal: it is the step of the route, that the person may fill, and it is said
    /// before the document or the pain point named under it is looked for, as before its version.
    /// </summary>
    [Fact]
    public async Task A_step_without_content_says_so_before_the_object_named_under_it_and_its_version()
    {
        var project = new TestProject();
        project.ActingAs(project.Facilitator);
        var (producer, end) = (project.Step(0), StepOfType(project, 1, StepType.End));
        var document = (await project.Runner.RunAsync(new AddDocumentCommand(producer, Output("Bon")), Token)).Result;
        foreach (var id in new[] { document, project.NextId() })
        {
            Assert.Equal(ErrorCodes.StepWithoutContent, (await Refused(project, UpdateDocumentCommand.WithVersion(end, id, Output("Bon"), 99))).Code);
            Assert.Equal(ErrorCodes.StepWithoutContent, (await Refused(project, DeleteDocumentCommand.WithVersion(end, id, 99))).Code);
            Assert.Equal(ErrorCodes.StepWithoutContent, (await Refused(project, ChangePainPointStatusCommand.WithVersion(end, id, "implemented", 99))).Code);
        }
    }

    /// <summary>
    /// The commands of whoever fills a sheet whose version is the one of a record of that sheet itself: the sheet, or the use
    /// of a document by its step. The right to fill it, asked first, is the right on that record.
    /// </summary>
    private static readonly Type[] OnTheSheetItself =
        [typeof(SaveSheetCommand), typeof(ValidateSheetCommand), typeof(UseDocumentCommand), typeof(StopUsingDocumentCommand)];

    /// <summary>
    /// The commands on a note whose version is checked, each built as its route does from the emptiest request it takes, and
    /// the probe: the right on the note is asked for each gesture they name, so for none when they name none.
    /// </summary>
    private static readonly object[] OnANote =
    [
        UpdateNoteCommand.WithVersion(new NoteChange(Guid.Empty), 1), RankNoteCommand.WithVersion(Guid.Empty, 0, 1), DeleteNoteCommand.WithVersion(Guid.Empty, 1),
        ClearNoteReviewCommand.WithVersion(Guid.Empty, 1), FileNoteIntoSheetCommand.WithVersion(Guid.Empty, 1), new SilentNoteProbe(Guid.Empty, 1),
    ];

    private static readonly Type[] Commands = [.. typeof(CommandRunner).Assembly.GetTypes().Where(type => !type.IsAbstract && IsCommand(type))];

    private static bool IsCommand(Type type) => Inherits(type, typeof(ProjectCommand<>));

    private static bool Inherits(Type type, Type template)
    {
        for (var from = type.BaseType; from is not null; from = from.BaseType)
        {
            if (from.IsGenericType && from.GetGenericTypeDefinition() == template)
                return true;
        }
        return false;
    }

    /// <summary>Whether a command is given the versions its client read: by its method `WithVersion`, or by any code of its own that sets them, its constructor first.</summary>
    private static bool ChecksAVersion(Type type) =>
        type.GetMethods(BindingFlags.Public | BindingFlags.Static).Any(method => method.Name == "WithVersion") || CodeOf(type).Any(SetsVersions);

    /// <summary>The code of a command and of the classes it is made from, up to the template, which sets no version of anyone.</summary>
    private static IEnumerable<MethodBase> CodeOf(Type type)
    {
        const BindingFlags Own = BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance | BindingFlags.Static | BindingFlags.DeclaredOnly;
        for (var from = type; from is not null && IsCommand(from); from = from.BaseType)
        {
            foreach (var code in from.GetConstructors(Own).Concat<MethodBase>(from.GetMethods(Own)))
                yield return code;
        }
    }

    /// <summary>Whether a method calls the setter of <see cref="ProjectCommand{TResult}.Versions"/>: a call is its operation, then the token of the method called.</summary>
    private static bool SetsVersions(MethodBase method)
    {
        const byte Call = 0x28, CallVirtual = 0x6F;
        var code = method.GetMethodBody()?.GetILAsByteArray() ?? [];
        return Enumerable.Range(0, Math.Max(0, code.Length - 4)).Any(at =>
            code[at] is Call or CallVirtual && NameOf(method, BitConverter.ToInt32(code, at + 1)) == "set_" + nameof(ProjectCommand<bool>.Versions));
    }

    /// <summary>The name of the method a token names in the code of another; null for four bytes that are not the token of a method.</summary>
    private static string? NameOf(MethodBase caller, int token)
    {
        const int Defined = 0x06, Referenced = 0x0A;
        if (token >> 24 is not (Defined or Referenced))
            return null;
        try
        {
            return caller.Module.ResolveMethod(token, caller.DeclaringType!.GetGenericArguments(), caller.IsGenericMethod ? caller.GetGenericArguments() : null)?.Name;
        }
        catch (ArgumentException)
        {
            return null;
        }
    }

    /// <summary>Whether a member who is not the facilitator may run it.</summary>
    private static bool OpenBelowFacilitator(Type type) => AccessPolicy.RequirementOf(type) switch
    {
        RequiresRoleAttribute role => role.Minimum < MemberRole.Facilitator,
        RequiresSheetFillAttribute => true,
        _ => false,
    };

    private static bool AsksTheObject(Type type) => Inherits(type, typeof(NoteCommand<>))
        ? OnANote.Any(command => command.GetType() == type && NamesAGesture(command))
        : type.GetMethod(nameof(ProjectCommand<bool>.EnsureAccess))!.DeclaringType is { } declaring
            && !(declaring.IsGenericType && declaring.GetGenericTypeDefinition() == typeof(ProjectCommand<>));

    /// <summary>Whether a command on a note asks a right on it: <see cref="NoteCommand{TResult}.EnsureAccess"/> asks one for each gesture named.</summary>
    private static bool NamesAGesture(object command) =>
        command.GetType().GetProperty("Gestures", BindingFlags.NonPublic | BindingFlags.Instance)!.GetValue(command) is IReadOnlyList<NoteGesture> { Count: > 0 };

    /// <summary>
    /// A command added below the facilitator with a version is caught here until it asks its right on the object before the
    /// version, or is said to act on the sheet the person fills. A command on a note asks it by the gestures it names.
    /// </summary>
    [Fact]
    public void Every_command_below_the_facilitator_that_checks_a_version_asks_its_right_on_the_object_first()
    {
        var concerned = Commands.Where(type => ChecksAVersion(type) && OpenBelowFacilitator(type)).ToList();
        Assert.True(concerned.Count >= 11, $"{concerned.Count}");
        Assert.Equal(OnTheSheetItself.Select(type => type.Name).Order(StringComparer.Ordinal),
            concerned.Where(type => !AsksTheObject(type)).Select(type => type.Name).Order(StringComparer.Ordinal));
    }

    /// <summary>
    /// The guard above sees a version set without a method named `WithVersion`, and does not take a command on a note for one
    /// that asks its right when it names no gesture (independent review of the majors of the routes, m-MR-2).
    /// </summary>
    [Fact]
    public void A_version_set_by_a_constructor_and_a_command_on_a_note_without_a_gesture_are_both_seen()
    {
        Assert.True(OpenBelowFacilitator(typeof(SilentNoteProbe)));
        Assert.True(ChecksAVersion(typeof(SilentNoteProbe)), "The version set by the constructor is not seen.");
        Assert.False(AsksTheObject(typeof(SilentNoteProbe)), "The right on the note is taken for asked.");
    }
}
