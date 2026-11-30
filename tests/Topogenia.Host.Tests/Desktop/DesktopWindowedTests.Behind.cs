// DesktopWindowedTests.Behind.cs
// « Quit » by the icon near the clock and a linked project not saved in its shared file (ADR 129, point 14): its own question in each language, asked last once nothing else waits, never skipped after a Yes to a question before it, and still asked once the tab is closed until another tab brings the file up to date (audit FIAB-02).

using System.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Topogenia.Host.Desktop;
using Topogenia.Host.Startup;

namespace Topogenia.Host.Tests.Desktop;

public sealed partial class DesktopWindowedTests
{
    /// <summary>The question of a shared file behind (ADR 129, point 14): another sentence in each language, a question, nothing is lost.</summary>
    [Fact]
    public void Each_language_asks_about_the_shared_file_as_a_question()
    {
        var messages = new StartupConsole(Languages, TextWriter.Null, TextReader.Null, interactive: false).Messages;
        foreach (var language in messages.Languages)
        {
            var behind = messages.Format(DesktopTrayService.BehindQuestion, language, null).TrimEnd();
            Assert.False(string.IsNullOrWhiteSpace(behind), language);
            Assert.DoesNotContain("{", behind, StringComparison.Ordinal);
            Assert.NotEqual(messages.Format(DesktopTrayService.WaitingQuestion, language, null).TrimEnd(), behind);
            Assert.NotEqual(messages.Format(DesktopTrayService.UnsavedQuestion, language, null).TrimEnd(), behind);
            Assert.True(behind.EndsWith('?') || behind.EndsWith('？') || behind.EndsWith(';'), $"{language}: {behind}");
        }
        Assert.Equal(18, messages.Languages.Count);
        Assert.Equal("Un projet relié n'est pas enregistré dans son fichier partagé. Rien n'est perdu ici. Quitter quand même ?",
            messages.Format(DesktopTrayService.BehindQuestion, "fr", null));
        Assert.Equal("A linked project is not saved in its shared file. Nothing is lost here. Quit anyway?", messages.Format(DesktopTrayService.BehindQuestion, "en", null));
    }

    /// <summary>
    /// A linked project not saved in its shared file (ADR 129, point 14) is asked about by its own question, only once
    /// nothing else waits: alone, at once; with a write waiting, once it is sent; with a form not validated, the question
    /// of the form instead. No, the default, keeps the application running each time.
    /// </summary>
    [Fact]
    public async Task The_icon_asks_about_the_shared_file_only_when_nothing_else_waits()
    {
        var window = new RecordedWindow(confirm: false);
        await using var run = await DesktopRun.StartAsync(window: window);
        using var client = await DesktopWritesRoutesTests.SignedInAsync(run);
        var stopping = run.Services.GetRequiredService<IHostApplicationLifetime>().ApplicationStopping;
        var tray = run.Services.GetRequiredService<DesktopTrayService>();
        var console = run.Services.GetRequiredService<StartupConsole>();
        string Text(string question) => console.Messages.Format(question, console.Language, null);
        (await DesktopWritesRoutesTests.DeclareBehindAsync(client, "tab-1", false, false, true)).Ok(204);
        window.QuitAsked = Stopwatch.GetTimestamp();

        tray.Choose(TrayCommand.Quit);

        Assert.True(SpinWait.SpinUntil(() => window.ConfirmCount() == 1, TimeSpan.FromSeconds(10)), "The box is shown.");
        Assert.Equal([Text(DesktopTrayService.BehindQuestion)], window.Confirmed[0].Lines);
        Assert.True(window.Confirmed[0].After < TimeSpan.FromSeconds(1), "The box comes at once.");
        (await DesktopWritesRoutesTests.DeclareBehindAsync(client, "tab-1", true, false, true)).Ok(204);
        await Task.Delay(300, Token);
        tray.Choose(TrayCommand.Quit);
        await Task.Delay(500, Token);
        Assert.Equal(1, window.ConfirmCount());
        (await DesktopWritesRoutesTests.DeclareBehindAsync(client, "tab-1", false, false, true)).Ok(204);
        Assert.True(SpinWait.SpinUntil(() => window.ConfirmCount() == 2, TimeSpan.FromSeconds(2)), "The write sent, the file behind is asked about.");
        Assert.Equal([Text(DesktopTrayService.BehindQuestion)], window.Confirmed[1].Lines);
        (await DesktopWritesRoutesTests.DeclareBehindAsync(client, "tab-1", false, true, true)).Ok(204);
        await Task.Delay(300, Token);
        tray.Choose(TrayCommand.Quit);
        Assert.True(SpinWait.SpinUntil(() => window.ConfirmCount() == 3, TimeSpan.FromSeconds(10)), "The box is shown.");
        Assert.Equal([Text(DesktopTrayService.UnsavedQuestion)], window.Confirmed[2].Lines);
        await Task.Delay(300, Token);
        Assert.Equal(3, window.ConfirmCount());
        Assert.False(stopping.IsCancellationRequested, "No keeps the application running.");
    }

    /// <summary>Yes to a shared file behind, nothing else waiting: the application stops after the one question.</summary>
    [Fact]
    public async Task A_shared_file_behind_alone_and_yes_stops_at_once()
    {
        var window = new RecordedWindow(confirm: true);
        await using var run = await DesktopRun.StartAsync(window: window);
        using var client = await DesktopWritesRoutesTests.SignedInAsync(run);
        (await DesktopWritesRoutesTests.DeclareBehindAsync(client, "tab-1", false, false, true)).Ok(204);
        var stopping = run.Services.GetRequiredService<IHostApplicationLifetime>().ApplicationStopping;

        run.Services.GetRequiredService<DesktopTrayService>().Choose(TrayCommand.Quit);

        Assert.True(SpinWait.SpinUntil(() => stopping.IsCancellationRequested, TimeSpan.FromSeconds(10)), "Yes stops the application.");
        Assert.Equal(1, window.ConfirmCount());
    }

    /// <summary>
    /// A form not validated and a shared file behind: Yes to the question of the form does not stop the application yet,
    /// the question of the shared file follows, last (relecture 31, point 6); Yes to it stops.
    /// </summary>
    [Fact]
    public async Task A_yes_to_the_form_still_asks_about_the_shared_file_before_the_stop()
    {
        var window = new RecordedWindow(confirm: true);
        await using var run = await DesktopRun.StartAsync(window: window);
        using var client = await DesktopWritesRoutesTests.SignedInAsync(run);
        var console = run.Services.GetRequiredService<StartupConsole>();
        (await DesktopWritesRoutesTests.DeclareBehindAsync(client, "tab-1", false, true, true)).Ok(204);
        var stopping = run.Services.GetRequiredService<IHostApplicationLifetime>().ApplicationStopping;

        run.Services.GetRequiredService<DesktopTrayService>().Choose(TrayCommand.Quit);

        Assert.True(SpinWait.SpinUntil(() => stopping.IsCancellationRequested, TimeSpan.FromSeconds(10)), "Yes to both stops the application.");
        Assert.Equal([[console.Messages.Format(DesktopTrayService.UnsavedQuestion, console.Language, null)],
            [console.Messages.Format(DesktopTrayService.BehindQuestion, console.Language, null)]], window.Confirmed.Select(confirmed => confirmed.Lines));
    }

    /// <summary>
    /// A write still waiting after five seconds and a shared file behind: Yes to the question of the write is followed by
    /// the question of the shared file; No to it keeps the application running.
    /// </summary>
    [Fact]
    public async Task A_yes_to_a_write_still_waiting_still_asks_about_the_shared_file_and_no_keeps_the_application_running()
    {
        var window = new AnsweringWindow([true, false]);
        await using var run = await DesktopRun.StartAsync(window: window);
        using var client = await DesktopWritesRoutesTests.SignedInAsync(run);
        var console = run.Services.GetRequiredService<StartupConsole>();
        (await DesktopWritesRoutesTests.DeclareBehindAsync(client, "tab-1", true, false, true)).Ok(204);
        var stopping = run.Services.GetRequiredService<IHostApplicationLifetime>().ApplicationStopping;

        run.Services.GetRequiredService<DesktopTrayService>().Choose(TrayCommand.Quit);

        Assert.True(SpinWait.SpinUntil(() => window.Count == 2, TimeSpan.FromSeconds(15)), "Both questions are asked.");
        await Task.Delay(300, Token);
        Assert.Equal([[console.Messages.Format(DesktopTrayService.WaitingQuestion, console.Language, null)],
            [console.Messages.Format(DesktopTrayService.BehindQuestion, console.Language, null)]], window.Asked);
        Assert.False(stopping.IsCancellationRequested, "No to the shared file keeps the application running.");
    }

    /// <summary>The name the page gives the shared file of a project behind once its tab is left (`file-` and its code, desktopWrites.ts, audit FIAB-02).</summary>
    private const string FileOfConges = "file-CONGES";

    /// <summary>
    /// A linked project behind, its tab closed (audit FIAB-02): the page left lifts the declaration of the tab and hands
    /// the file over under the code of its project; the icon still asks its question, and No keeps the application running.
    /// </summary>
    [Fact]
    public async Task A_tab_closed_with_its_shared_file_behind_still_has_the_icon_ask()
    {
        var window = new RecordedWindow(confirm: false);
        await using var run = await DesktopRun.StartAsync(window: window);
        using var client = await DesktopWritesRoutesTests.SignedInAsync(run);
        var console = run.Services.GetRequiredService<StartupConsole>();
        var stopping = run.Services.GetRequiredService<IHostApplicationLifetime>().ApplicationStopping;
        (await DesktopWritesRoutesTests.DeclareBehindAsync(client, "tab-1", false, false, true)).Ok(204);
        (await DesktopWritesRoutesTests.DeclareAsync(client, "tab-1", false)).Ok(204);
        (await DesktopWritesRoutesTests.DeclareBehindAsync(client, FileOfConges, false, false, true)).Ok(204);

        run.Services.GetRequiredService<DesktopTrayService>().Choose(TrayCommand.Quit);

        Assert.True(SpinWait.SpinUntil(() => window.ConfirmCount() == 1, TimeSpan.FromSeconds(10)), "The box is shown.");
        Assert.Equal([console.Messages.Format(DesktopTrayService.BehindQuestion, console.Language, null)], window.Confirmed[0].Lines);
        await Task.Delay(300, Token);
        Assert.False(stopping.IsCancellationRequested, "No keeps the application running.");
    }

    /// <summary>
    /// The file handed over by a tab closed, then brought up to date in another tab (audit FIAB-02): that tab shows the
    /// project modified, saves it, then lifts its own declaration and the file of its code; the icon stops at once.
    /// </summary>
    [Fact]
    public async Task A_file_handed_over_then_saved_in_another_tab_lets_the_icon_stop_at_once()
    {
        var window = new RecordedWindow(confirm: false);
        await using var run = await DesktopRun.StartAsync(window: window);
        using var client = await DesktopWritesRoutesTests.SignedInAsync(run);
        var stopping = run.Services.GetRequiredService<IHostApplicationLifetime>().ApplicationStopping;
        (await DesktopWritesRoutesTests.DeclareBehindAsync(client, "tab-1", false, false, true)).Ok(204);
        (await DesktopWritesRoutesTests.DeclareAsync(client, "tab-1", false)).Ok(204);
        (await DesktopWritesRoutesTests.DeclareBehindAsync(client, FileOfConges, false, false, true)).Ok(204);
        (await DesktopWritesRoutesTests.DeclareBehindAsync(client, "tab-2", false, false, true)).Ok(204);
        (await DesktopWritesRoutesTests.DeclareAsync(client, "tab-2", false)).Ok(204);
        (await DesktopWritesRoutesTests.DeclareAsync(client, FileOfConges, false)).Ok(204);

        run.Services.GetRequiredService<DesktopTrayService>().Choose(TrayCommand.Quit);

        Assert.True(stopping.IsCancellationRequested, "Nothing is behind any more: the icon stops at once.");
        Assert.Equal(0, window.ConfirmCount());
    }

    /// <summary>A linked project saved, then its tab closed: nothing is handed over, the icon stops at once, asking nothing (audit FIAB-02).</summary>
    [Fact]
    public async Task A_tab_closed_with_its_shared_file_up_to_date_lets_the_icon_stop_at_once()
    {
        var window = new RecordedWindow(confirm: false);
        await using var run = await DesktopRun.StartAsync(window: window);
        using var client = await DesktopWritesRoutesTests.SignedInAsync(run);
        var stopping = run.Services.GetRequiredService<IHostApplicationLifetime>().ApplicationStopping;
        (await DesktopWritesRoutesTests.DeclareBehindAsync(client, "tab-1", false, false, true)).Ok(204);
        // The save lifts the tab and the file of its code; the page left then has nothing more to say.
        (await DesktopWritesRoutesTests.DeclareAsync(client, "tab-1", false)).Ok(204);
        (await DesktopWritesRoutesTests.DeclareAsync(client, FileOfConges, false)).Ok(204);

        run.Services.GetRequiredService<DesktopTrayService>().Choose(TrayCommand.Quit);

        Assert.True(stopping.IsCancellationRequested, "The file is up to date: the icon stops at once.");
        Assert.Equal(0, window.ConfirmCount());
    }

    /// <summary>A window of a test that answers the questions of the icon in turn, and records them.</summary>
    private sealed class AnsweringWindow(IReadOnlyList<bool> answers) : IStartupWindow
    {
        private readonly List<IReadOnlyList<string>> asked = [];

        public List<IReadOnlyList<string>> Asked
        {
            get
            {
                lock (asked)
                    return [.. asked];
            }
        }

        public int Count
        {
            get
            {
                lock (asked)
                    return asked.Count;
            }
        }

        public bool Confirm(IReadOnlyList<string> lines)
        {
            lock (asked)
            {
                asked.Add(lines);
                return asked.Count <= answers.Count && answers[asked.Count - 1];
            }
        }

        public void Show(IReadOnlyList<string> lines, bool problem)
        {
        }

        public string? Ask(IReadOnlyList<string> lines) => null;
    }
}
