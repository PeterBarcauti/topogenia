// ReleasedExecutableRefusalTests.cs
// The published executable of the 3.5, started on a copy of a data file of the 3.6 (closed cleanly, or with its log of writes left): refused with BASE_PLUS_RECENTE naming the migration, no backup written, the 3.6 reopening it whole; and, whatever bytes the 3.5 rewrites before it refuses, the file sound and every row of every table kept (3.6, lot 13, review of the migration, angle 6).

using System.Buffers.Binary;
using System.Diagnostics;
using System.Globalization;
using System.Security.Cryptography;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Topogenia.Application.Ports;
using Topogenia.Persistence.Model;
using Topogenia.Persistence.Schema;
using Topogenia.Persistence.Sqlite;
using Topogenia.Persistence.Sqlite.Backup;
using Topogenia.Persistence.Sqlite.Connection;
using Topogenia.Persistence.Tests.Infrastructure;
using Topogenia.Persistence.Tests.Purge;

namespace Topogenia.Persistence.Tests.Schema;

/// <summary>
/// The proof in a black box, run on demand: <see cref="Variable"/> names the executable `Topogenia.exe` of a published 3.5
/// (its portable folder unzipped as it is). A data file of the 3.6 is written with a whole project, then copied into the
/// folder of a test database, in one of two states: closed cleanly by the 3.6 (its log written back and emptied by the
/// clean stop of the engine), or as a stop of the process leaves it (the engine never writes the log back by itself, data
/// B1: the log holds the work since the last checkpoint). The executable starts as a person starts it (no command), its
/// folder of the product and its data file given on its command line, so that nothing of the folder of the post is read
/// or written, the browser kept closed, its output redirected (it writes its refusal there and stops, no box of Windows).
/// The first test asks what keeps the data safe: the code of a problem, BASE_PLUS_RECENTE with the name of the migration
/// of the 3.6 on its console and in its log, no backup, then the 3.6 opening the file, its schema up to date, every table
/// read as written and the project loaded as written. The second does not ask the file and its log equal to the byte:
/// the published 3.5 rewrites the header of the file and its log before it refuses, and it cannot be changed. It asks
/// what a person loses, nothing: the refusal, no backup and no file set aside, then the 3.6 opening the file where the
/// 3.5 left it, with the log it left: the file sound (`integrity_check`, `foreign_key_check`), the same schema, every
/// table, those of the migrations included, with the columns and the rows of a twin of the same bytes read before, and
/// the project loaded as written. It writes which bytes moved, to be read, not asked. The cause, read in the 3.5: its
/// first connection that may write puts a new stamp in the header (`user_version`), writes the log back and empties
/// it, then writes the stamp in the log, before its check of the schema refuses the file; no table is touched.
/// </summary>
public sealed class ReleasedExecutableRefusalTests
{
    /// <summary>The variable that names the executable of the 3.5.</summary>
    public const string Variable = "TOPOGENIA_RELEASED_35_EXE";

    /// <summary>The migration of the 3.6 on SQLite that a post of the 3.5 does not know.</summary>
    public const string Migration = "20261223013224_CoreReopening";

    private const string SkipReason = "Proof in a black box only: set TOPOGENIA_RELEASED_35_EXE to the Topogenia.exe of a published 3.5.";

    /// <summary>The place of the stamp of the engine in the header of the first page (`user_version`, 4 bytes, big-endian).</summary>
    private const int StampOffset = 60;

    /// <summary>The longest the executable may take to refuse; beyond it, its process tree is stopped and the test fails.</summary>
    private static readonly TimeSpan Bound = TimeSpan.FromMinutes(2);

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task A_post_of_the_3_5_refuses_a_data_file_of_the_3_6_without_a_backup_and_the_3_6_reopens_it_whole(bool logLeft)
    {
        var executable = Executable();
        await using var source = await TestDatabase.MigratedAsync(EngineKind.Sqlite);
        var graph = await PurgeBench.GraphAsync(source);
        var expectedTables = await TableDump.ReadAsync(source, Token);
        var expected = (await PurgeBench.LoadAsync(source, graph.Project.Id))!;
        await using var copy = TestDatabase.Create(EngineKind.Sqlite);
        await CopyAsync(source, copy.Name, logLeft);
        var folder = Path.GetDirectoryName(copy.Name)!;

        var (exitCode, output) = await RunAsync(executable, folder, copy.Name);

        Assert.Equal(1, exitCode);
        Assert.Contains(Migration, output, StringComparison.Ordinal);
        var logs = Path.Combine(folder, "logs");
        Assert.True(Directory.Exists(logs), "The executable wrote no log in the folder given: it did not take the folder of its command line.");
        var written = string.Concat(Directory.EnumerateFiles(logs, "*", SearchOption.AllDirectories).Select(SharedText));
        Assert.Contains("BASE_PLUS_RECENTE", written, StringComparison.Ordinal);
        Assert.Contains(Migration, written, StringComparison.Ordinal);
        var backups = Path.Combine(folder, "backups");
        Assert.Empty(Directory.Exists(backups) ? Directory.EnumerateFiles(backups, "*", SearchOption.AllDirectories) : []);

        Assert.Equal(SchemaStatus.UpToDate, (await new SchemaMigrations(copy.Engine, new FixedClock()).CheckAsync(Token)).Status);
        var tables = await TableDump.ReadAsync(copy, Token);
        Assert.Equal(expectedTables.Keys.Order(StringComparer.Ordinal), tables.Keys.Order(StringComparer.Ordinal));
        foreach (var (table, rows) in expectedTables)
            Assert.True(rows.Rows.SequenceEqual(tables[table].Rows), table);
        WorkspaceRecords.AssertSame(expected, (await PurgeBench.LoadAsync(copy, graph.Project.Id))!);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task A_post_of_the_3_5_may_rewrite_the_header_and_the_log_of_a_data_file_of_the_3_6_and_keeps_every_row(bool logLeft)
    {
        var executable = Executable();
        await using var source = await TestDatabase.MigratedAsync(EngineKind.Sqlite);
        var graph = await PurgeBench.GraphAsync(source);
        var expected = (await PurgeBench.LoadAsync(source, graph.Project.Id))!;
        await using var copy = TestDatabase.Create(EngineKind.Sqlite);
        await using var twin = TestDatabase.Create(EngineKind.Sqlite);
        await CopyAsync(source, copy.Name, logLeft);
        await CopyAsync(source, twin.Name, logLeft);
        var log = copy.Name + "-wal";
        var (file, logBefore) = (await File.ReadAllBytesAsync(copy.Name, Token), Bytes(log));
        Assert.Equal(logLeft, logBefore.Length > 0);
        // Before: the twin holds the same bytes as the copy; it is read in its place, so that nothing opens the copy before the 3.5.
        var before = await WholeAsync(twin);
        Assert.Contains(before.Tables, table => table.Value.Count > 1);
        Assert.True(before.Tables[TableNames.MigrationsHistory].Count > 1);
        Assert.True(before.Tables[TableNames.SchemaHistory].Count > 1);
        await ((SqliteEngine)twin.Engine).CloseAsync(Token);
        SqliteConnection.ClearAllPools();
        var folder = Path.GetDirectoryName(copy.Name)!;

        var (exitCode, output) = await RunAsync(executable, folder, copy.Name);

        // What the 3.5 wrote, said and not asked: the published executable cannot be changed.
        var (fileAfter, logAfter) = (SharedBytes(copy.Name), Bytes(log));
        TestContext.Current.TestOutputHelper?.WriteLine(string.Create(CultureInfo.InvariantCulture,
            $"file: stamp {Stamp(file)} -> {Stamp(fileAfter)}, {Changes(file, fileAfter)}; log: {logBefore.Length} -> {logAfter.Length} bytes"));
        Assert.NotEqual(0, exitCode);
        Assert.Contains(Migration, output, StringComparison.Ordinal);
        var written = string.Concat(Directory.EnumerateFiles(Path.Combine(folder, "logs"), "*", SearchOption.AllDirectories).Select(SharedText));
        Assert.Contains("BASE_PLUS_RECENTE", written, StringComparison.Ordinal);
        var backups = Path.Combine(folder, "backups");
        Assert.Empty(Directory.Exists(backups) ? Directory.EnumerateFiles(backups, "*", SearchOption.AllDirectories) : []);
        Assert.Empty(Directory.EnumerateFiles(folder, "*.refused-*", SearchOption.AllDirectories));

        // The 3.6 opens the file where the 3.5 left it, with the log the 3.5 left: nothing is copied nor cleaned between.
        Assert.NotEmpty(logAfter);
        await using (var context = copy.Context())
        {
            await context.Database.OpenConnectionAsync(Token);
            var connection = (SqliteConnection)context.Database.GetDbConnection();
            Assert.Null(await SqliteBackupService.IntegrityProblemAsync(connection, Token));
            Assert.Empty(await SqlitePragmas.ForeignKeyProblemsAsync(connection, Token));
        }
        var after = await WholeAsync(copy);
        Assert.Equal(before.Schema, after.Schema);
        Assert.Equal(before.Tables.Keys.Order(StringComparer.Ordinal), after.Tables.Keys.Order(StringComparer.Ordinal));
        foreach (var (table, rows) in before.Tables)
            Assert.True(rows.SequenceEqual(after.Tables[table]), table);
        Assert.Equal(SchemaStatus.UpToDate, (await new SchemaMigrations(copy.Engine, new FixedClock()).CheckAsync(Token)).Status);
        WorkspaceRecords.AssertSame(expected, (await PurgeBench.LoadAsync(copy, graph.Project.Id))!);
    }

    /// <summary>
    /// The whole of a data file as the engine reads it: every table, those of the migrations included (their history,
    /// the fingerprints of the schema, the lock), its columns then each row as the text of its values, in order; and the
    /// description of its schema (type, name, table and statement of each object but the two tables of EF Core, whose
    /// presence the list of the tables gives).
    /// </summary>
    private static async Task<(Dictionary<string, List<string>> Tables, List<string> Schema)> WholeAsync(TestDatabase database)
    {
        await using var context = database.Context();
        await context.Database.OpenConnectionAsync(Token);
        var connection = context.Database.GetDbConnection();
        var tables = new Dictionary<string, List<string>>(StringComparer.Ordinal);
        foreach (var table in await SqliteStoredValueProbe.TablesAsync(connection, Token))
        {
            var (columns, rows) = await SqliteStoredValueProbe.RowsAsync(connection, table, Token);
            tables[table] = ["columns: " + string.Join(',', columns), .. rows.Select(row => string.Join('\u001f', row.Select(TableDump.Text))).Order(StringComparer.Ordinal)];
        }
        var schema = (await database.Engine.Catalog.DescribeAsync(connection, null, Token)).Order(StringComparer.Ordinal).ToList();
        return (tables, schema);
    }

    private static string Executable()
    {
        var executable = Environment.GetEnvironmentVariable(Variable);
        Assert.SkipUnless(executable is { Length: > 0 }, SkipReason);
        Assert.True(File.Exists(executable), "The executable named by the variable does not exist.");
        return executable;
    }

    /// <summary>
    /// The file of the 3.6 copied: closed cleanly (the clean stop of the engine writes the log back and empties it; the file
    /// alone is copied), or with its log as the engine leaves it between two checkpoints (both copied, the log not empty).
    /// </summary>
    private static async Task CopyAsync(TestDatabase source, string target, bool logLeft)
    {
        SqliteConnection.ClearAllPools();
        var log = source.Name + "-wal";
        if (!logLeft)
        {
            await ((SqliteEngine)source.Engine).CloseAsync(Token);
            SqliteConnection.ClearAllPools();
            Assert.Empty(Bytes(log));
            CopyShared(source.Name, target);
            return;
        }
        Assert.NotEmpty(Bytes(log));
        CopyShared(source.Name, target);
        CopyShared(log, target + "-wal");
    }

    /// <summary>A copy of a file the engine may hold open: read with every sharing allowed, as SQLite opens its files.</summary>
    private static void CopyShared(string from, string to)
    {
        using var reading = new FileStream(from, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
        using var writing = new FileStream(to, FileMode.CreateNew, FileAccess.Write, FileShare.None);
        reading.CopyTo(writing);
    }

    private static byte[] SharedBytes(string path)
    {
        using var reading = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
        using var memory = new MemoryStream();
        reading.CopyTo(memory);
        return memory.ToArray();
    }

    /// <summary>The bytes of a file, none when it does not exist.</summary>
    private static byte[] Bytes(string path) => File.Exists(path) ? SharedBytes(path) : [];

    private static string SharedText(string path)
    {
        using var reading = new StreamReader(new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete));
        return reading.ReadToEnd();
    }

    private static uint Stamp(byte[] file) => file.Length >= StampOffset + 4 ? BinaryPrimitives.ReadUInt32BigEndian(file.AsSpan(StampOffset, 4)) : 0;

    /// <summary>The lengths, the SHA-256 equality and the first ranges of bytes that differ, by offset.</summary>
    private static string Changes(byte[] before, byte[] after)
    {
        if (before.AsSpan().SequenceEqual(after))
            return "same bytes";
        var ranges = new List<string>();
        var count = 0;
        for (var i = 0; i < Math.Min(before.Length, after.Length); i++)
        {
            if (before[i] == after[i])
                continue;
            var start = i;
            while (i + 1 < Math.Min(before.Length, after.Length) && before[i + 1] != after[i + 1])
                i++;
            count++;
            if (ranges.Count < 6)
                ranges.Add(start == i ? $"{start}" : $"{start}-{i}");
        }
        return string.Create(CultureInfo.InvariantCulture,
            $"{before.Length} -> {after.Length} bytes, SHA-256 {Convert.ToHexString(SHA256.HashData(before))[..12]} -> {Convert.ToHexString(SHA256.HashData(after))[..12]}, "
            + $"{count} ranges changed ({string.Join(", ", ranges)}{(count > ranges.Count ? ", ..." : "")})");
    }

    /// <summary>
    /// Starts the executable as a person does (no command), on the folder of the product and the data file given, browser
    /// closed, its output and input redirected; the variables of the product and of the environment of ASP.NET Core of
    /// the process of the tests are not passed on. Gives its exit code and what it wrote; past <see cref="Bound"/>, its
    /// process tree is stopped and the test fails.
    /// </summary>
    private static async Task<(int ExitCode, string Output)> RunAsync(string executable, string folder, string dataFile)
    {
        var start = new ProcessStartInfo(executable)
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            WorkingDirectory = Path.GetDirectoryName(executable)!,
        };
        foreach (var name in start.Environment.Keys.Where(name => name.StartsWith("Topogenia", StringComparison.OrdinalIgnoreCase)
            || name.StartsWith("ASPNETCORE_", StringComparison.OrdinalIgnoreCase) || name.StartsWith("DOTNET_ENVIRONMENT", StringComparison.OrdinalIgnoreCase)).ToList())
            start.Environment.Remove(name);
        start.Environment["Topogenia__Desktop__Folder"] = folder;
        start.Environment["Topogenia__Desktop__DataFile"] = dataFile;
        start.ArgumentList.Add("--Topogenia:Mode=Desktop");
        start.ArgumentList.Add($"--Topogenia:Desktop:Folder={folder}");
        start.ArgumentList.Add($"--Topogenia:Desktop:DataFile={dataFile}");
        start.ArgumentList.Add("--Topogenia:Desktop:OpenBrowser=false");
        using var process = Process.Start(start) ?? throw new InvalidOperationException("The executable did not start.");
        process.StandardInput.Close();
        var output = process.StandardOutput.ReadToEndAsync(Token);
        var error = process.StandardError.ReadToEndAsync(Token);
        using var bounded = CancellationTokenSource.CreateLinkedTokenSource(Token);
        bounded.CancelAfter(Bound);
        try
        {
            await process.WaitForExitAsync(bounded.Token);
        }
        catch (OperationCanceledException) when (!Token.IsCancellationRequested)
        {
            process.Kill(entireProcessTree: true);
            await process.WaitForExitAsync(CancellationToken.None);
            Assert.Fail($"The executable of the 3.5 did not stop within {Bound}: it did not refuse the data file.");
        }
        var written = await output + await error;
        TestContext.Current.TestOutputHelper?.WriteLine($"Exit code {process.ExitCode}; output: {written.Trim()}");
        return (process.ExitCode, written);
    }
}
