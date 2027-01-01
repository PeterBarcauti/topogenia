// DesktopWindowedTests.Migration.cs
// The update of a data file of an earlier version at the start of the desktop mode (3.6, lot 13): asked first in a box when the folder of the file is readable by other accounts, said when it lasts, and refused with the folder of the backups when it fails after its backup.

using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Topogenia.Application.Ports;
using Topogenia.Domain.Values;
using Topogenia.Host.Desktop;
using Topogenia.Host.Startup;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Sqlite.Files;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Desktop;

public sealed partial class DesktopWindowedTests
{
    private static readonly DataFileEnvironment Closed = DataFileEnvironment.From(_ => null, _ => false) with { IsReadableByOthers = _ => false };

    private static readonly DataFileEnvironment Exposed = Closed with { IsReadableByOthers = _ => true };

    private static DesktopPaths PathsOfATest() =>
        new(Path.Combine(Path.GetTempPath(), "product"), Path.Combine(Path.GetTempPath(), "product", "data", "topogenia.db"));

    [Fact]
    public async Task A_migration_that_fails_after_its_backup_is_refused_with_the_folder_of_the_backups_and_logs_its_type_only()
    {
        var paths = PathsOfATest();
        var migrations = new OlderFile { Failure = new InvalidOperationException("disk I/O error on " + paths.DataFile) };
        var backups = new ScriptedBackups();
        var logger = new CapturingLogger<DesktopDatabase>();

        var refusal = await Assert.ThrowsAsync<StartupRefusedException>(() => new DesktopDatabase(paths, migrations, backups, Closed, logger).OpenAsync(Token));

        Assert.Equal((StartupCodes.MigrationFailed, (object?)paths.BackupsFolder), (refusal.Code, refusal.Details["folder"]));
        Assert.Equal("MIGRATION_ECHOUEE", refusal.Code);
        Assert.DoesNotContain(Path.GetTempPath(), refusal.Message, StringComparison.OrdinalIgnoreCase);
        Assert.Equal([BackupReason.BeforeMigration], backups.Reasons);
        Assert.Equal(1, migrations.Migrations);
        var line = Assert.Single(logger.Lines);
        Assert.Contains($"The migration failed after its backup: {typeof(InvalidOperationException).FullName}", line, StringComparison.Ordinal);
        Assert.DoesNotContain("disk I/O", line, StringComparison.Ordinal);
        Assert.DoesNotContain(Path.GetTempPath(), line, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(StartupCodes.MigrationFailed, DesktopRecovery.RestorableCodes);
    }

    /// <summary>What is not the failure of a migration after its backup keeps its own way: a new file, a refusal of the schema, a cancellation.</summary>
    [Fact]
    public async Task A_new_file_a_refusal_of_the_schema_and_a_cancellation_are_not_a_failed_migration()
    {
        var created = new OlderFile { Applied = [], Failure = new InvalidOperationException("no") };
        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            new DesktopDatabase(PathsOfATest(), created, new ScriptedBackups(), Closed, new CapturingLogger<DesktopDatabase>()).OpenAsync(Token));

        var busy = new OlderFile { Failure = new SchemaRefusedException(SchemaCodes.DatabaseBusy, null) };
        var refusal = await Assert.ThrowsAsync<StartupRefusedException>(() =>
            new DesktopDatabase(PathsOfATest(), busy, new ScriptedBackups(), Closed, new CapturingLogger<DesktopDatabase>()).OpenAsync(Token));
        Assert.Equal(SchemaCodes.DatabaseBusy, refusal.Code);

        var cancelled = new OlderFile { Failure = new OperationCanceledException() };
        await Assert.ThrowsAsync<OperationCanceledException>(() =>
            new DesktopDatabase(PathsOfATest(), cancelled, new ScriptedBackups(), Closed, new CapturingLogger<DesktopDatabase>()).OpenAsync(Token));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task A_file_of_an_earlier_version_in_a_folder_readable_by_others_is_migrated_only_after_a_yes(bool yes)
    {
        var paths = PathsOfATest();
        var migrations = new OlderFile();
        var backups = new ScriptedBackups();
        var logger = new CapturingLogger<DesktopDatabase>();
        var asked = new List<string>();
        var notices = new MigrationNotices(update =>
        {
            // Asked before anything is written: neither a backup nor a migration yet.
            Assert.Empty(backups.Reasons);
            Assert.Equal(0, migrations.Migrations);
            asked.Add(update.Folder);
            return yes;
        }, null);
        var database = new DesktopDatabase(paths, migrations, backups, Exposed, logger);

        if (yes)
        {
            Assert.Equal([DesktopDatabase.DataPlace, DesktopDatabase.BackupsPlace], await database.OpenAsync(notices, Token));
            Assert.Equal(1, migrations.Migrations);
            Assert.Equal([BackupReason.BeforeMigration, BackupReason.Daily], backups.Reasons);
        }
        else
        {
            await Assert.ThrowsAsync<StartupDeclinedException>(() => database.OpenAsync(notices, Token));
            Assert.Equal(0, migrations.Migrations);
            Assert.Empty(backups.Reasons);
            Assert.Contains(logger.Lines, line => line.Contains("was declined", StringComparison.Ordinal));
            Assert.DoesNotContain(logger.Lines, line => line.Contains(Path.GetTempPath(), StringComparison.OrdinalIgnoreCase));
        }
        Assert.Equal([Path.GetDirectoryName(paths.DataFile)!], asked);
    }

    /// <summary>
    /// The question announces the loss of the undo history only when a migration about to be applied empties it: the
    /// update of a file of the 3.6 (the links of the images alone) does not, the one of a file of the 3.5, which goes
    /// through the reopening of the core, does. The identifiers are those of the migrations of the data file.
    /// </summary>
    [Theory]
    [InlineData(false, "20261229202209_AttachmentLinks")]
    [InlineData(true, "20261223013224_CoreReopening", "20261229202209_AttachmentLinks")]
    [InlineData(true, "20261129014608_ProjectMilestones", "20261223013224_CoreReopening")]
    [InlineData(false, "Next")]
    public async Task The_question_says_the_undo_history_is_emptied_only_when_a_pending_migration_empties_it(bool emptied, params string[] pending)
    {
        var paths = PathsOfATest();
        var window = new RecordedWindow(confirm: true);
        var console = StartupConsole.Without(Languages, window);
        var database = new DesktopDatabase(paths, new OlderFile { Pending = pending }, new ScriptedBackups(), Exposed, new CapturingLogger<DesktopDatabase>());

        await database.OpenAsync(StartupService.MigrationNoticesOf(console), Token);

        var question = Assert.Single(Assert.Single(window.Confirmed).Lines);
        var values = new Dictionary<string, object?> { ["folder"] = Path.GetDirectoryName(paths.DataFile) };
        Assert.Equal(console.Messages.Format(emptied ? StartupService.MigrationQuestionUndoEmptied : StartupService.MigrationQuestion, console.Language, values), question);
        Assert.Equal(emptied, question.Contains("Ctrl+Z", StringComparison.Ordinal));
        Assert.Equal(emptied, question.Contains("historique d'annulation", StringComparison.Ordinal));
        Assert.Contains("en créer une sauvegarde", question, StringComparison.Ordinal);
        Assert.EndsWith("ne pourra plus ouvrir ce fichier. Mettre à jour maintenant ?", question, StringComparison.Ordinal);
    }

    /// <summary>Nothing is asked when no file of an earlier version is about to change, nor when its folder is the person's own.</summary>
    [Fact]
    public async Task Nothing_is_asked_for_a_folder_of_the_person_alone_a_file_up_to_date_or_a_new_file()
    {
        var asked = 0;
        var notices = new MigrationNotices(_ =>
        {
            asked++;
            return false;
        }, null);
        var paths = PathsOfATest();
        var backupsOnly = Closed with { IsReadableByOthers = folder => folder == paths.BackupsFolder };
        foreach (var (migrations, environment) in new[]
        {
            (new OlderFile(), Closed),
            (new OlderFile(), backupsOnly),
            (new OlderFile { UpToDate = true }, Exposed),
            (new OlderFile { Applied = [] }, Exposed),
        })
        {
            await new DesktopDatabase(paths, migrations, new ScriptedBackups(), environment, new CapturingLogger<DesktopDatabase>()).OpenAsync(notices, Token);
            Assert.Equal(migrations.UpToDate ? 0 : 1, migrations.Migrations);
        }
        Assert.Equal(0, asked);
    }

    [Fact]
    public async Task A_migration_that_lasts_is_said_once_and_a_short_one_is_not()
    {
        var said = 0;
        var notices = new MigrationNotices(null, () => Interlocked.Increment(ref said));
        var slow = new OlderFile { Lasts = DesktopDatabase.SlowMigration * 3 };
        await new DesktopDatabase(PathsOfATest(), slow, new ScriptedBackups(), Closed, new CapturingLogger<DesktopDatabase>()).OpenAsync(notices, Token);
        Assert.Equal(1, Volatile.Read(ref said));

        await new DesktopDatabase(PathsOfATest(), new OlderFile(), new ScriptedBackups(), Closed, new CapturingLogger<DesktopDatabase>()).OpenAsync(notices, Token);
        await new DesktopDatabase(PathsOfATest(), new OlderFile { UpToDate = true, Lasts = DesktopDatabase.SlowMigration * 3 }, new ScriptedBackups(), Closed,
            new CapturingLogger<DesktopDatabase>()).OpenAsync(notices, Token);
        await Task.Delay(DesktopDatabase.SlowMigration * 2, Token);
        Assert.Equal(1, Volatile.Read(ref said));
        Assert.Equal(TimeSpan.FromMilliseconds(500), DesktopDatabase.SlowMigration);
    }

    /// <summary>Without a console, the question goes to the box and nothing is said while the migration runs; with one, no question, and the sentence.</summary>
    [Fact]
    public void The_notices_of_the_migration_follow_the_console_of_the_start()
    {
        var window = new RecordedWindow(confirm: true);
        var windowed = StartupConsole.Without(Languages, window);
        var notices = StartupService.MigrationNoticesOf(windowed);
        Assert.Null(notices.Slow);
        Assert.True(notices.Confirm!(new MigrationAsked(@"D:\Commun\data", false)));
        var question = windowed.Messages.Format(StartupService.MigrationQuestion, windowed.Language, new Dictionary<string, object?> { ["folder"] = @"D:\Commun\data" });
        Assert.Equal([question], Assert.Single(window.Confirmed).Lines);
        Assert.Contains(@"(D:\Commun\data)", question, StringComparison.Ordinal);
        Assert.Empty(windowed.TakeKept());
        Assert.True(notices.Confirm!(new MigrationAsked(@"D:\Commun\data", true)));
        var withTheLoss = windowed.Messages.Format(StartupService.MigrationQuestionUndoEmptied, windowed.Language, new Dictionary<string, object?> { ["folder"] = @"D:\Commun\data" });
        Assert.Equal([withTheLoss], window.Confirmed[1].Lines);
        Assert.NotEqual(question, withTheLoss);
        Assert.False(StartupService.MigrationNoticesOf(StartupConsole.Without(Languages, new RecordedWindow(confirm: false))).Confirm!(new MigrationAsked("x", false)));

        var output = new StringWriter();
        var console = new StartupConsole(Languages, output, TextReader.Null, interactive: false);
        var said = StartupService.MigrationNoticesOf(console);
        Assert.Null(said.Confirm);
        said.Slow!();
        Assert.Equal(console.Messages.Format(StartupService.MigrationRunning, console.Language, null) + Environment.NewLine, output.ToString());
    }

    [Fact]
    public void Each_language_asks_before_the_migration_as_a_question_and_names_the_folder()
    {
        var messages = new StartupConsole(Languages, TextWriter.Null, TextReader.Null, interactive: false).Messages;
        Assert.Equal(18, messages.Languages.Count);
        foreach (var language in messages.Languages)
        {
            // The two questions: the second one alone names the undo, by its keys, and they begin and end alike.
            var question = messages.Format(StartupService.MigrationQuestion, language, new Dictionary<string, object?> { ["folder"] = "DOSSIER" }).TrimEnd();
            var withTheLoss = messages.Format(StartupService.MigrationQuestionUndoEmptied, language, new Dictionary<string, object?> { ["folder"] = "DOSSIER" }).TrimEnd();
            foreach (var asked in new[] { question, withTheLoss })
            {
                Assert.Contains("DOSSIER", asked, StringComparison.Ordinal);
                Assert.True(asked.EndsWith('?') || asked.EndsWith('？') || asked.EndsWith(';'), $"{language}: {asked}");
            }
            Assert.Contains("Ctrl+Z", withTheLoss.Replace("Strg+Z", "Ctrl+Z", StringComparison.Ordinal), StringComparison.Ordinal);
            Assert.DoesNotContain("+Z", question, StringComparison.Ordinal);
            Assert.True(question.Length < withTheLoss.Length, language);
            Assert.Equal(withTheLoss[..withTheLoss.IndexOf("DOSSIER", StringComparison.Ordinal)], question[..question.IndexOf("DOSSIER", StringComparison.Ordinal)]);
            Assert.Equal(withTheLoss[^20..], question[^20..]);
            Assert.Contains("DOSSIER", messages.Format(StartupCodes.MigrationFailed, language, new Dictionary<string, object?> { ["folder"] = "DOSSIER" }), StringComparison.Ordinal);
            Assert.DoesNotContain("{", messages.Format(StartupService.MigrationRunning, language, null), StringComparison.Ordinal);
        }
        Assert.Equal("Mise à jour du fichier de données en cours : ne pas fermer l'application.", messages.Format(StartupService.MigrationRunning, "fr", null));
        Assert.Contains("で更新されています", messages.Of("ja")["BASE_PLUS_RECENTE"], StringComparison.Ordinal);
    }

    /// <summary>
    /// The executable itself, without a console, on a file of an earlier version in a folder readable by others: the box
    /// asks, No ends the process with the code of a problem, nothing shown after, nothing backed up nor migrated.
    /// </summary>
    [Fact]
    public async Task Without_a_console_a_no_to_the_update_ends_the_start_and_leaves_the_file()
    {
        var folder = Directory.CreateTempSubdirectory($"{TestDatabase.FolderPrefix}{Environment.ProcessId}-");
        try
        {
            var window = new RecordedWindow(confirm: false);
            var migrations = new OlderFile();
            var backups = new ScriptedBackups();

            var code = await Program.RunAsync([], TextWriter.Null, WithAnOlderFile(folder, migrations, backups, Exposed), Token, window);

            Assert.Equal(Program.Problem, code);
            var question = Assert.Single(Assert.Single(window.Confirmed).Lines);
            Assert.Contains($"({Path.Combine(folder.FullName, "data")})", question, StringComparison.Ordinal);
            Assert.StartsWith("Ce fichier de données se trouve dans un dossier lisible par les autres comptes de ce poste", question, StringComparison.Ordinal);
            // The migration of this file is not one that empties the undo history: the box does not announce it.
            Assert.DoesNotContain("Ctrl+Z", question, StringComparison.Ordinal);
            Assert.Empty(window.Shown);
            Assert.Empty(window.Asked);
            Assert.Equal(0, migrations.Migrations);
            Assert.Empty(backups.Reasons);
        }
        finally
        {
            await RemoveAsync(folder);
        }
    }

    /// <summary>
    /// The executable itself, without a console: a migration that fails after its backup is shown in a box of a problem
    /// with the folder of the backups, not as an internal error, and the sentence of a migration that lasts is not in it.
    /// </summary>
    [Fact]
    public async Task Without_a_console_a_failed_migration_is_shown_in_a_box_with_the_folder_of_the_backups()
    {
        var folder = Directory.CreateTempSubdirectory($"{TestDatabase.FolderPrefix}{Environment.ProcessId}-");
        try
        {
            var window = new RecordedWindow(confirm: true);
            var migrations = new OlderFile { Lasts = DesktopDatabase.SlowMigration * 2, Failure = new InvalidOperationException("no") };

            var code = await Program.RunAsync([], TextWriter.Null, WithAnOlderFile(folder, migrations, new ScriptedBackups(), Closed), Token, window);

            Assert.Equal(Program.Problem, code);
            Assert.Empty(window.Confirmed);
            var (lines, problem) = Assert.Single(window.Shown);
            Assert.True(problem);
            var backups = Path.Combine(folder.FullName, "backups");
            Assert.Equal([$"La mise à jour du fichier de données n'a pas abouti : aucune modification n'a été enregistrée, et une sauvegarde a été créée juste avant dans {backups}. Relancer l'application."], lines);
        }
        finally
        {
            await RemoveAsync(folder);
        }
    }

    /// <summary>The executable itself, at a console: a migration that lasts is said there, then its failure with the folder of the backups; no question.</summary>
    [Fact]
    public async Task At_a_console_a_migration_that_lasts_is_said_then_its_failure()
    {
        var folder = Directory.CreateTempSubdirectory($"{TestDatabase.FolderPrefix}{Environment.ProcessId}-");
        try
        {
            var output = new StringWriter();
            var migrations = new OlderFile { Lasts = DesktopDatabase.SlowMigration * 3, Failure = new InvalidOperationException("no") };

            var code = await Program.RunAsync([], output, WithAnOlderFile(folder, migrations, new ScriptedBackups(), Exposed, output), Token);

            Assert.Equal(Program.Problem, code);
            var lines = output.ToString().Split(Environment.NewLine, StringSplitOptions.RemoveEmptyEntries);
            Assert.Equal(2, lines.Length);
            Assert.Equal("Mise à jour du fichier de données en cours : ne pas fermer l'application.", lines[0]);
            Assert.StartsWith("La mise à jour du fichier de données n'a pas abouti", lines[1], StringComparison.Ordinal);
            Assert.Contains(Path.Combine(folder.FullName, "backups"), lines[1], StringComparison.Ordinal);
            Assert.Equal(1, migrations.Migrations);
        }
        finally
        {
            await RemoveAsync(folder);
        }
    }

    /// <summary>
    /// The settings of a run of the executable whose data file is one of an earlier version, by the ports of the start; a
    /// recorder in the place of the shell of Windows (ADR 104); the console of the start to <paramref name="console"/> when given.
    /// </summary>
    private static Action<WebApplicationBuilder> WithAnOlderFile(DirectoryInfo folder, ISchemaMigrations migrations, IBackupService backups, DataFileEnvironment environment,
        TextWriter? console = null) => builder =>
        {
            builder.Configuration.AddInMemoryCollection(Bare(folder));
            builder.Services.AddSingleton<IFolderShell>(new FolderRecorder());
            builder.Host.ConfigureContainer<IServiceCollection>((_, services) =>
            {
                services.AddSingleton(migrations);
                services.AddSingleton(backups);
                services.AddSingleton(environment);
                if (console is not null)
                    services.AddSingleton(provider => new StartupConsole(provider.GetRequiredService<LanguageSettings>(), console, TextReader.Null, interactive: false));
            });
        };

    /// <summary>A data file of an earlier version by its port: behind, with migrations applied unless told, and one pending unless told; its migration may last, then fail.</summary>
    private sealed class OlderFile : ISchemaMigrations
    {
        public IReadOnlyList<string> Applied { get; init; } = ["Initial"];

        public IReadOnlyList<string> Pending { get; init; } = ["Next"];

        public bool UpToDate { get; init; }

        public TimeSpan Lasts { get; init; }

        public Exception? Failure { get; init; }

        public int Migrations { get; private set; }

        public Task<SchemaState> CheckAsync(CancellationToken cancellationToken) =>
            Task.FromResult(UpToDate ? new SchemaState(SchemaStatus.UpToDate, Applied, []) : new SchemaState(SchemaStatus.Behind, Applied, Pending));

        public async Task<SchemaState> MigrateAsync(CancellationToken cancellationToken)
        {
            Migrations++;
            if (Lasts > TimeSpan.Zero)
                await Task.Delay(Lasts, cancellationToken);
            if (Failure is not null)
                throw Failure;
            return new SchemaState(SchemaStatus.UpToDate, [.. Applied, .. Pending], []);
        }
    }
}
