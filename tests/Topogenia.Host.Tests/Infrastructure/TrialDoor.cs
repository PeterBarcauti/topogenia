// TrialDoor.cs
// The door of the tests to the guard of a trial build: the members by which a test gives the guard its fictitious folders are no part of what the host shows, and are reached here alone, by their name.

using System.Reflection;
using Topogenia.Host.Desktop;

namespace Topogenia.Host.Tests.Infrastructure;

/// <summary>
/// The host opens its internals to no assembly (the rule of the probes admits the two providers alone), and the members
/// that give the guard another environment must not be public: code loaded beside the host could move the protected
/// places elsewhere. The tests reach them here by their description, in this one file; a member renamed fails every
/// test at once, with its name.
/// </summary>
internal static class TrialDoor
{
    /// <summary>Gives the environment of the calls of a test, until the result is disposed.</summary>
    public static IDisposable Use(TrialEnvironment environment) => (IDisposable)Call(nameof(Use), environment)!;

    /// <summary>Gives the environment of the whole process of the tests.</summary>
    public static void UseForProcess(TrialEnvironment environment) => Call(nameof(UseForProcess), environment);

    /// <summary>The rule that turns the guard on, asked for a process described: its mark, the folder of its executable, the environment given.</summary>
    public static bool IsOnFor(bool compiledMark, string baseDirectory, TrialEnvironment? given) => (bool)Call(nameof(IsOnFor), compiledMark, baseDirectory, given)!;

    private static object? Call(string name, params object?[] arguments)
    {
        var member = typeof(DesktopTrialGuard).GetMethod(name, BindingFlags.Static | BindingFlags.NonPublic)
            ?? throw new InvalidOperationException($"The guard has no hidden member named {name}.");
        return member.Invoke(null, arguments);
    }
}
