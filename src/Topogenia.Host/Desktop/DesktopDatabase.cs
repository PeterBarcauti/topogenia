// DesktopDatabase.cs
// The start of the data file of the desktop mode: place of the file, backup, migration, daily backup, each refusal by its code (spec 4.4, 5.2).

using Topogenia.Application.Ports;
using Topogenia.Host.Startup;
using Topogenia.Persistence.Schema;
using Topogenia.Persistence.Sqlite.Files;
using Topogenia.Persistence.Sqlite.Startup;

namespace Topogenia.Host.Desktop;

/// <summary>
/// Opens the data file before the first request:
/// <list type="number">
/// <item>a file on a network share, in a synchronised folder, reached by a path the check does not take or holding
/// several names is refused with the code of <see cref="DataFileRefusals"/> and the place at fault (spec 5.2);</item>
/// <item>the folders of the product are created (DROITS_INSUFFISANTS when one cannot be), then
/// <see cref="DesktopDatabaseStartup"/> checks the schema, backs the file up before a migration (none, and a stop, when
/// that backup fails: MIGRATION_SANS_SAUVEGARDE, AR-14), migrates and makes the backup of the day, whose failure is only
/// logged (A-4-32);</item>
/// <item>a schema that must not be used is refused with its code of <see cref="SchemaCodes"/>.</item>
/// <item>a data file of an earlier version, in a folder readable by the other accounts of the machine, is migrated only
/// once the person says yes (<see cref="MigrationNotices.Confirm"/>; no: <see cref="StartupDeclinedException"/>, nothing
/// written); a migration that lasts is said (<see cref="MigrationNotices.Slow"/>, past <see cref="SlowMigration"/>); one
/// that fails after its backup is MIGRATION_ECHOUEE with the folder of the backups.</item>
/// <item>once open, the folders of the data file and of the backups readable by the broad groups of the machine are
/// given back and logged by their place, never their path: the start only warns of them (AR-98).</item>
/// </list>
/// The logs get codes, numbers of the engine and types only: never a path, nor the message of an exception (ADR 036).
/// </summary>
public sealed partial class DesktopDatabase(DesktopPaths paths, ISchemaMigrations migrations, IBackupService backups, DataFileEnvironment environment,
    ILogger<DesktopDatabase> logger)
{
    /// <summary>The places of the folders readable by the other accounts of the machine (AR-98).</summary>
    public const string DataPlace = "data";

    /// <inheritdoc cref="DataPlace"/>
    public const string BackupsPlace = "backups";

    /// <summary>How long a migration runs before it is said to be running: a shorter one says nothing.</summary>
    public static TimeSpan SlowMigration { get; } = TimeSpan.FromMilliseconds(500);

    /// <summary>Opens the data file; gives the places (<see cref="DataPlace"/>, <see cref="BackupsPlace"/>) of the folders readable by others.</summary>
    public Task<IReadOnlyList<string>> OpenAsync(CancellationToken cancellationToken) => OpenAsync(null, cancellationToken);

    /// <inheritdoc cref="OpenAsync(CancellationToken)"/>
    public async Task<IReadOnlyList<string>> OpenAsync(MigrationNotices? notices, CancellationToken cancellationToken)
    {
        if (DesktopDataFile.Check(paths.DataFile, environment) is { } refusal)
            throw new StartupRefusedException(refusal.Code, new Dictionary<string, object?> { ["place"] = refusal.Place });
        using var running = new CancellationTokenSource();
        try
        {
            CreateFolder(Path.GetDirectoryName(paths.DataFile)!, DataPlace);
            CreateFolder(paths.BackupsFolder, BackupsPlace);
            var report = await new DesktopDatabaseStartup(migrations, backups).RunAsync(state => BeforeMigration(notices, state, running.Token), cancellationToken);
            if (report.BeforeMigration is { Done: true })
                LogMigrated(logger, report.Schema.Applied.Count);
            if (!report.Daily.Done && !report.Daily.Skipped)
                LogDailyBackupFailed(logger, report.Daily.Failure ?? "", report.Daily.Cause?.GetType().FullName ?? "");
        }
        catch (SchemaRefusedException refused)
        {
            LogSchemaRefused(logger, refused.Code, refused.Migration ?? "", refused.InnerException is EngineFailureException engineFailure
                ? string.Join(",", engineFailure.Numbers) : refused.InnerException?.GetType().FullName ?? "");
            throw new StartupRefusedException(refused.Code, refused.Migration is null ? null : new Dictionary<string, object?> { ["migration"] = refused.Migration });
        }
        catch (MigrationBackupFailedException failed)
        {
            LogBackupBeforeMigrationFailed(logger, failed.Result?.Failure ?? "");
            throw new StartupRefusedException(StartupCodes.MigrationWithoutBackup, new Dictionary<string, object?> { ["failure"] = failed.Result?.Failure });
        }
        catch (MigrationDeclinedException)
        {
            LogMigrationDeclined(logger);
            throw new StartupDeclinedException();
        }
        catch (MigrationFailedException failed)
        {
            LogMigrationFailed(logger, failed.InnerException?.GetType().FullName ?? "");
            throw new StartupRefusedException(StartupCodes.MigrationFailed, new Dictionary<string, object?> { ["folder"] = paths.BackupsFolder });
        }
        finally
        {
            await running.CancelAsync();
        }
        var exposed = ExposedPlaces(paths, environment);
        foreach (var place in exposed)
            LogReadableByOthers(logger, place);
        return exposed;
    }

    /// <summary>
    /// Before the backup and the migration of a data file of an earlier version: the person is asked first when the folder
    /// of the file is readable by the other accounts of the machine, and false leaves the file as it is; the question
    /// says that the undo history is emptied only when a pending migration empties it (<see cref="UndoJournalMigrations"/>).
    /// Then the migration is said to be running if it still runs after <see cref="SlowMigration"/>.
    /// </summary>
    private bool BeforeMigration(MigrationNotices? notices, SchemaState state, CancellationToken running)
    {
        var folder = Path.GetDirectoryName(paths.DataFile)!;
        if (notices?.Confirm is { } confirm && environment.IsReadableByOthers(folder)
            && !confirm(new MigrationAsked(folder, UndoJournalMigrations.Empties(state.Pending))))
            return false;
        if (notices?.Slow is { } slow)
            _ = SayWhenSlowAsync(slow, running);
        return true;
    }

    private static async Task SayWhenSlowAsync(Action slow, CancellationToken running)
    {
        try
        {
            await Task.Delay(SlowMigration, running);
        }
        catch (OperationCanceledException)
        {
            return;
        }
        slow();
    }

    /// <summary>
    /// A folder of the product that cannot be created (access denied, a file in its place) refuses the start with
    /// DROITS_INSUFFISANTS, which no backup mends; the log gets its place and the type of the failure, never its path.
    /// </summary>
    private void CreateFolder(string folder, string place)
    {
        try
        {
            Directory.CreateDirectory(folder);
        }
        catch (Exception failure) when (failure is IOException or UnauthorizedAccessException)
        {
            LogFolderRefused(logger, place, failure.GetType().FullName ?? failure.GetType().Name);
            throw new StartupRefusedException(SchemaCodes.InsufficientRights);
        }
    }

    /// <summary>The places of the folders of the data file and of the backups that the other accounts of the machine may read (AR-98).</summary>
    public static IReadOnlyList<string> ExposedPlaces(DesktopPaths paths, DataFileEnvironment environment)
    {
        ArgumentNullException.ThrowIfNull(paths);
        ArgumentNullException.ThrowIfNull(environment);
        return [.. new[] { (Place: DataPlace, Folder: Path.GetDirectoryName(paths.DataFile)!), (Place: BackupsPlace, Folder: paths.BackupsFolder) }
            .Where(folder => environment.IsReadableByOthers(folder.Folder)).Select(folder => folder.Place)];
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "The folder of the {Place} cannot be created: {Type}; the start is refused.")]
    private static partial void LogFolderRefused(ILogger logger, string place, string type);

    [LoggerMessage(Level = LogLevel.Warning, Message = "The folder of the {Place} is readable by the other accounts of the machine; the application starts.")]
    private static partial void LogReadableByOthers(ILogger logger, string place);

    [LoggerMessage(Level = LogLevel.Information, Message = "Data file migrated after its backup; {Count} migrations applied in all.")]
    private static partial void LogMigrated(ILogger logger, int count);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Daily backup failed: {Failure} ({Cause}); the application starts.")]
    private static partial void LogDailyBackupFailed(ILogger logger, string failure, string cause);

    [LoggerMessage(Level = LogLevel.Error, Message = "Data file refused by the schema check: {Code} {Migration} ({Engine}).")]
    private static partial void LogSchemaRefused(ILogger logger, string code, string migration, string engine);

    [LoggerMessage(Level = LogLevel.Error, Message = "Backup before the migration failed: {Failure}; the data file was not migrated.")]
    private static partial void LogBackupBeforeMigrationFailed(ILogger logger, string failure);

    [LoggerMessage(Level = LogLevel.Information, Message = "The update of the data file, in a folder readable by other accounts, was declined; the data file was not migrated.")]
    private static partial void LogMigrationDeclined(ILogger logger);

    [LoggerMessage(Level = LogLevel.Error, Message = "The migration failed after its backup: {Type}; the data file is as it was.")]
    private static partial void LogMigrationFailed(ILogger logger, string type);
}

/// <summary>
/// What the start asks and says when a data file of an earlier version is about to be migrated. <paramref name="Confirm"/>
/// gets the update asked when the other accounts of the machine may read the folder of the data file, before the backup:
/// false leaves the file as it is; null asks nothing. <paramref name="Slow"/> is called once when the migration still
/// runs after <see cref="DesktopDatabase.SlowMigration"/>; null says nothing.
/// </summary>
public sealed record MigrationNotices(Func<MigrationAsked, bool>? Confirm, Action? Slow);

/// <summary>
/// The update the person is asked about: the folder of the data file, and whether one of the migrations about to be
/// applied empties the undo history, which the question then says, and only then.
/// </summary>
public sealed record MigrationAsked(string Folder, bool EmptiesUndo);
