// SchemaMigrationTests.cs
// Creation of the schema by the migrations of each provider and its history with fingerprints (spec 4.1, 4.4, A-4-33 to A-4-37).

using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using Microsoft.EntityFrameworkCore.Storage;
using Topogenia.Application.Ports;
using Topogenia.Persistence.Model;
using Topogenia.Persistence.Schema;
using Topogenia.Persistence.Sqlite;
using Topogenia.Persistence.SqlServer;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Persistence.Tests.Schema;

public sealed class SchemaMigrationTests
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static SchemaMigrations Migrations(TestDatabase database) => new(database.Engine, new FixedClock());

    private static async Task<IReadOnlyList<string>> DescribeAsync(TestDatabase database)
    {
        await using var context = database.Context();
        await context.Database.OpenConnectionAsync(Token);
        return await database.Engine.Catalog.DescribeAsync(context.Database.GetDbConnection(), null, Token);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_new_database_is_behind_on_sqlite_and_refused_as_unreachable_on_sql_server_and_the_check_never_creates_it(EngineKind kind)
    {
        await using var database = TestDatabase.Create(kind);
        await using var context = database.Context();
        if (kind == EngineKind.SqlServer)
        {
            // EF Core answers 4060 for an absent database and for one the account may not open alike (ADR 036, round 2).
            var refusal = await Assert.ThrowsAsync<SchemaRefusedException>(() => Migrations(database).CheckAsync(Token));
            Assert.Equal(SchemaCodes.DatabaseUnreachable, refusal.Code);
        }
        else
        {
            var state = await Migrations(database).CheckAsync(Token);
            Assert.Equal(SchemaStatus.Behind, state.Status);
            Assert.Empty(state.Applied);
            Assert.Equal(context.Database.GetMigrations(), state.Pending);
        }
        Assert.False(await context.GetService<IRelationalDatabaseCreator>().ExistsAsync(Token));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Migrating_creates_the_database_and_records_each_migration_with_its_fingerprints(EngineKind kind)
    {
        await using var database = TestDatabase.Create(kind);
        var state = await database.CreatingAsync(() => Migrations(database).MigrateAsync(Token));
        await using var context = database.Context();
        var known = context.Database.GetMigrations().ToList();
        Assert.Equal(SchemaStatus.UpToDate, state.Status);
        Assert.Equal(known, state.Applied);
        Assert.Empty(state.Pending);
        var history = await context.Set<SchemaHistoryEntry>().AsNoTracking().OrderBy(entry => entry.MigrationId).ToListAsync(Token);
        var sources = new MigrationSources(database.Engine.MigrationsAssembly);
        Assert.Equal(known, history.Select(entry => entry.MigrationId));
        Assert.All(history, entry => Assert.Equal(sources.FingerprintOf(entry.MigrationId), entry.MigrationFingerprint));
        Assert.All(history, entry => Assert.Equal(SchemaMigrations.ApplicationVersion, entry.ApplicationVersion));
        Assert.All(history, entry => Assert.Equal(FixedClock.Time, entry.AppliedAt));
        Assert.Equal(Fingerprints.OfLines(await DescribeAsync(database)), history[^1].SchemaFingerprint);
        Assert.Equal("3.7.0", SchemaMigrations.ApplicationVersion);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Migrating_an_up_to_date_database_changes_nothing(EngineKind kind)
    {
        await using var database = TestDatabase.Create(kind);
        var first = await database.CreatingAsync(() => Migrations(database).MigrateAsync(Token));
        var schema = await DescribeAsync(database);
        var second = await new SchemaMigrations(database.Engine, new LaterClock()).MigrateAsync(Token);
        Assert.Equal(first.Applied, second.Applied);
        Assert.Equal(SchemaStatus.UpToDate, second.Status);
        Assert.Equal(schema.Order(StringComparer.Ordinal), (await DescribeAsync(database)).Order(StringComparer.Ordinal));
        await using var context = database.Context();
        Assert.All(await context.Set<SchemaHistoryEntry>().ToListAsync(Token), entry => Assert.Equal(FixedClock.Time, entry.AppliedAt));
    }

    /// <summary>
    /// Spec 4.1: the tables live in the schema `topogenia`, a fixed technical name that the migrations froze, as the
    /// namespaces are; renaming the displayed product changes neither the schema nor the roles (ADR 013).
    /// </summary>
    [Fact]
    public async Task On_sql_server_the_tables_live_in_the_fixed_technical_schema()
    {
        await using var database = await TestDatabase.MigratedAsync(EngineKind.SqlServer);
        await using var context = database.Context();
        var schema = TechnicalNames.Schema;
        Assert.Equal("topogenia", schema);
        Assert.Equal(schema, context.Model.GetDefaultSchema());
        var tables = (await DescribeAsync(database)).Where(line => line.StartsWith("T|", StringComparison.Ordinal)).ToList();
        Assert.Equal(context.Model.GetEntityTypes().Select(entity => $"T|{schema}.{entity.GetTableName()}").Order(StringComparer.Ordinal),
            tables.Order(StringComparer.Ordinal));
    }

    [Fact]
    public async Task On_sqlite_the_tables_have_no_schema_prefix()
    {
        await using var database = await TestDatabase.MigratedAsync(EngineKind.Sqlite);
        await using var context = database.Context();
        Assert.Null(context.Model.GetDefaultSchema());
        var tables = (await DescribeAsync(database)).Where(line => line.StartsWith("table|", StringComparison.Ordinal))
            .Select(line => line.Split('|')[1]).ToList();
        Assert.Equal(context.Model.GetEntityTypes().Select(entity => entity.GetTableName()!).Order(StringComparer.Ordinal), tables.Order(StringComparer.Ordinal));
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_migrations_of_each_provider_match_the_model_and_embed_their_source(EngineKind kind)
    {
        await using var database = TestDatabase.Create(kind);
        await using var context = database.Context();
        Assert.False(context.Database.HasPendingModelChanges());
        var known = context.Database.GetMigrations().ToList();
        Assert.NotEmpty(known);
        Assert.Equal(known, new MigrationSources(database.Engine.MigrationsAssembly).Embedded);
    }

    /// <summary>
    /// Every embedded migration source is sealed (no provisional marker left in its header or summary) and keeps the exact
    /// SHA-256 fingerprint published with its release, so that touching a sealed migration fails the suite at once. The
    /// migrations of the 3.5 and before, then the one of the 3.6, are found by the name of `CoreReopening`, not by their
    /// rank from the end: the migration written after it (3.7, lot A: `AttachmentLinks`) is sealed once both engines have
    /// run it, and its fingerprint is frozen here (<see cref="SealedAttachmentLinks"/>). Nothing in the source of a
    /// migration says that it is still open, so the test would stay green were a seal forgotten: while the sources bore
    /// the version of the 3.6 the migration was admitted open, and the version was the net (review of A.2, m2). They
    /// bear the one of the 3.7: the fingerprint of each engine is asked without any condition, a missing one fails.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public void Every_migration_is_sealed_and_keeps_its_fingerprint(EngineKind kind)
    {
        DatabaseEngine engine = kind == EngineKind.SqlServer
            ? new SqlServerEngine("Server=.;Integrated Security=true")
            : new SqliteEngine("Data Source=sealed.db");
        using var context = engine.CreateContext();
        var known = context.Database.GetMigrations().ToList();
        var assembly = engine.MigrationsAssembly;
        var sources = new MigrationSources(assembly);
        // The words are split so that a repository-wide grep for provisional markers finds zero line across src, docs and tests.
        foreach (var id in known)
        {
            using var stream = assembly.GetManifestResourceStream(MigrationSources.ResourcePrefix + id + ".cs")!;
            using var reader = new StreamReader(stream);
            var text = reader.ReadToEnd();
            Assert.DoesNotContain("not" + " sealed", text, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("not yet" + " sealed", text, StringComparison.OrdinalIgnoreCase);
        }
        var (before36, coreReopening) = kind == EngineKind.SqlServer
            ? ("79f2b0d221016175fca93b5f7660f1584f84a672725ec14fb9909b9ea6d69907", "5b900814db5ccd2011602fc0ec82c78d568322a6b8c6d615af873d92e6902c1a")
            : ("a582ba39b174cfc3e9293d34158bb0769d6f761095285779c944834e71b8cb18", "710daf17174f641480d348888a1e49531d1a808301fbab3d5eb1675cb37bdc32");
        var reopening = known.IndexOf(Assert.Single(known, id => id.EndsWith("_CoreReopening", StringComparison.Ordinal)));
        Assert.Equal(before36, Fingerprints.OfLines(known[..reopening].Select(id => $"{id}:{sources.FingerprintOf(id)}")));
        Assert.Equal(coreReopening, sources.FingerprintOf(known[reopening]));
        Assert.Equal(["_AttachmentLinks"], known[(reopening + 1)..].Select(id => id[id.IndexOf('_', StringComparison.Ordinal)..]));
        Assert.Equal(SealedAttachmentLinks.GetValueOrDefault(kind), sources.FingerprintOf(known[reopening + 1]));
    }

    /// <summary>
    /// The fingerprint of `AttachmentLinks` on each engine, frozen once both engines have run it (SQLite, then the first
    /// run on SQL Server of the 3.7): from that day neither source changes any more, not even a comment. An engine that
    /// were missing here fails the test.
    /// </summary>
    private static readonly Dictionary<EngineKind, string> SealedAttachmentLinks = new()
    {
        [EngineKind.Sqlite] = "ffd6341ea49081004d4e96f18b567b2921a62e354664003a20e700658e21be19",
        [EngineKind.SqlServer] = "bf4774749ff21853f0cdcb22b4ff69bd581144294ead1852dec7d6b9d8f74f55",
    };

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Every_guard_of_the_model_exists_in_the_migrated_database(EngineKind kind)
    {
        await using var database = await TestDatabase.MigratedAsync(kind);
        var schema = string.Join('\n', await DescribeAsync(database));
        Assert.All(ModelGuards.Checks, guard => Assert.Contains(guard.Name, schema, StringComparison.Ordinal));
        var lines = (await DescribeAsync(database)).ToList();
        foreach (var guard in ModelGuards.PartialIndexes)
        {
            if (kind == EngineKind.SqlServer)
            {
                // I|schema.table|index|type|unique|primary key|unique constraint|filter
                var index = Assert.Single(lines, line => line.StartsWith("I|", StringComparison.Ordinal) && line.Split('|')[2] == guard.IndexName).Split('|');
                Assert.Equal("True", index[4]);
                Assert.NotEqual("", index[7]);
            }
            else
            {
                var index = Assert.Single(lines, line => line.StartsWith($"index|{guard.IndexName}|", StringComparison.Ordinal));
                Assert.Contains(" UNIQUE ", index, StringComparison.Ordinal);
                Assert.Contains(" WHERE ", index, StringComparison.Ordinal);
            }
        }
    }

    /// <summary>
    /// Every index of the model, unique or not, filtered or not, exists in the database the migrations make, on its table
    /// and with its uniqueness (review of A.2, m4): the comparison of the two models and the snapshot say what the model
    /// declares, the guards above what is unique and filtered; an index of a foreign key that a migration forgot
    /// (`IX_map_attachment_step_id`, `IX_map_attachment_document_id`, 3.7) would be seen by neither.
    /// </summary>
    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Every_index_of_the_model_exists_in_the_migrated_database(EngineKind kind)
    {
        await using var database = await TestDatabase.MigratedAsync(kind);
        var lines = (await DescribeAsync(database)).Select(line => line.Split('|')).ToList();
        // SQL Server: I|schema.table|index|type|unique|primary key|unique constraint|filter. SQLite: index|name|table|statement.
        var found = kind == EngineKind.SqlServer
            ? lines.Where(line => line[0] == "I").Select(line => (Table: line[1], Name: line[2], Unique: line[4] == "True")).ToList()
            : lines.Where(line => line[0] == "index")
                .Select(line => (Table: line[2], Name: line[1], Unique: line[3].Contains(" UNIQUE ", StringComparison.Ordinal))).ToList();
        await using var context = database.Context();
        var model = context.GetService<IDesignTimeModel>().Model;
        var schema = model.GetDefaultSchema();
        var declared = model.GetEntityTypes().SelectMany(entity => entity.GetIndexes().Select(index =>
            (Table: schema is null ? entity.GetTableName()! : $"{schema}.{entity.GetTableName()}", Name: index.GetDatabaseName()!, index.IsUnique))).ToList();

        Assert.All(declared, index => Assert.Equal(index, Assert.Single(found, line => line.Name == index.Name)));
        Assert.Contains((Table: Qualified(TableNames.MapAttachment), Name: "IX_map_attachment_step_id", IsUnique: false), declared);
        Assert.Contains((Table: Qualified(TableNames.MapAttachment), Name: "IX_map_attachment_document_id", IsUnique: false), declared);
        Assert.True(declared.Count >= 40, $"{declared.Count} indexes read from the model.");

        string Qualified(string table) => schema is null ? table : $"{schema}.{table}";
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task Two_processes_that_migrate_at_once_apply_each_migration_once(EngineKind kind)
    {
        // Two processes that both find no database would both try to create it, which EF Core does not lock (the creation
        // of a base on a server is the work of `--migrate` or of the administrator): the race is on the migrations only.
        await using var database = kind == EngineKind.SqlServer ? await TestDatabase.CreatedAsync(kind) : TestDatabase.Create(kind);
        var states = await Task.WhenAll(Migrations(database).MigrateAsync(Token), Migrations(database).MigrateAsync(Token));
        Assert.All(states, state => Assert.Equal(SchemaStatus.UpToDate, state.Status));
        await using var context = database.Context();
        Assert.Equal(context.Database.GetMigrations(), (await context.Set<SchemaHistoryEntry>().ToListAsync(Token)).Select(entry => entry.MigrationId).Order(StringComparer.Ordinal));
        Assert.Equal(SchemaStatus.UpToDate, (await Migrations(database).CheckAsync(Token)).Status);
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task A_migration_that_fails_leaves_the_database_as_it_was_and_records_nothing(EngineKind kind)
    {
        await using var database = await TestDatabase.CreatedAsync(kind);
        await using (var context = database.Context())
        {
            // A table of the migration already there: the migration fails half-way, after creating other tables.
            var schema = context.Model.GetDefaultSchema();
            await OutOfBand.ApplyAsync(context, schema is null ? [] : [new EnsureSchemaOperation { Name = schema }]);
            await OutOfBand.ApplyAsync(context, new CreateTableOperation
            {
                Schema = schema,
                Name = TableNames.Step,
                Columns = { new AddColumnOperation { Schema = schema, Table = TableNames.Step, Name = "id", ClrType = typeof(Guid) } },
            });
        }
        var before = await DescribeAsync(database);
        // The engine refuses the statement inside the migration: not a refusal of the schema check before it.
        await Assert.ThrowsAnyAsync<System.Data.Common.DbException>(() => Migrations(database).MigrateAsync(Token));
        Assert.Equal(before.Order(StringComparer.Ordinal), (await DescribeAsync(database)).Order(StringComparer.Ordinal));
        var state = await Migrations(database).CheckAsync(Token);
        Assert.Empty(state.Applied);
        await using var reader = database.Context();
        await reader.Database.OpenConnectionAsync(Token);
        Assert.Empty(await database.Engine.Catalog.HistoryAsync(reader.Database.GetDbConnection(), null, Token));
    }

    private sealed class LaterClock : IClock
    {
        public DateTime UtcNow => FixedClock.Time.AddDays(1);
    }
}
