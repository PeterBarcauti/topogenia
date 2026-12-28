// MapViewLoadTests.cs
// The load of the view of a large map (3.6, lot 13, task 13.22): the notes, the marks, the translations and the counts the 3.6 adds to the view cost a fixed number of queries, the same for a map of three steps and for one of three hundred, counted at the engine and never timed.

using System.Collections.Concurrent;
using System.Diagnostics;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Persistence.Schema;
using Topogenia.Persistence.Tests.Infrastructure;

namespace Topogenia.Host.Tests.Maps;

public sealed class MapViewLoadTests
{
    private const int Large = 300;

    /// <summary>
    /// The most queries one read of a map may send: who asks, his right, the project with its groups of records, one query a
    /// table, and what he can undo (31 counted on SQLite when written). A new table of the view adds one, an element never does.
    /// </summary>
    private const int QueriesMax = 32;

    /// <summary>The queries every context of the process sends to one database, whatever the request: the whole of a route, its access included.</summary>
    private sealed class QueriesOf(string connection) : IObserver<DiagnosticListener>, IObserver<KeyValuePair<string, object?>>, IDisposable
    {
        private readonly ConcurrentBag<IDisposable> subscriptions = [];
        private int count;

        public int Count => count;

        public void Clear() => count = 0;

        public void Dispose()
        {
            foreach (var subscription in subscriptions)
                subscription.Dispose();
        }

        void IObserver<DiagnosticListener>.OnNext(DiagnosticListener value)
        {
            if (value.Name == DbLoggerCategory.Name)
                subscriptions.Add(value.Subscribe(this));
        }

        void IObserver<KeyValuePair<string, object?>>.OnNext(KeyValuePair<string, object?> value)
        {
            if (value.Key == RelationalEventId.CommandExecuting.Name && value.Value is CommandEventData { Context: { } context, CommandSource: CommandSource.LinqQuery }
                && context.Database.GetConnectionString() == connection)
                Interlocked.Increment(ref count);
        }

        public void OnCompleted()
        {
        }

        public void OnError(Exception error)
        {
        }
    }

    /// <summary>A file of a map of <paramref name="count"/> steps in a chain, each with a sheet, a document, a note, a mark and its translations.</summary>
    private static string File(int count)
    {
        JsonObject English(string text) => new() { ["en"] = text };
        var steps = new JsonArray();
        var flows = new JsonArray();
        for (var i = 0; i < count; i++)
        {
            steps.Add(new JsonObject
            {
                ["id"] = $"e{i}", ["lane"] = $"c{i % 3}", ["label"] = $"Étape {i}", ["column"] = i, ["translations"] = English($"Step {i}"), ["needs_review"] = true,
                ["notes"] = new JsonArray(new JsonObject { ["text"] = $"Note {i}", ["translations"] = English($"Remark {i}") }),
                ["sheet"] = new JsonObject
                {
                    ["actor"] = $"Équipe {i % 7}", ["purpose"] = $"Finalité {i}", ["purpose_translations"] = English($"Purpose {i}"), ["tools"] = "Balance",
                    ["procedure"] = new JsonArray(new JsonObject { ["text"] = "Contrôler", ["tool"] = "Balance", ["translations"] = English("Check") }),
                    ["outputs"] = new JsonArray(new JsonObject { ["id"] = $"d{i}", ["name"] = $"Relevé {i}", ["translations"] = English($"Record {i}") }),
                },
            });
            if (i > 0)
                flows.Add(new JsonObject { ["source"] = $"e{i - 1}", ["target"] = $"e{i}", ["label"] = $"Relevé {i}", ["translations"] = English($"Record {i}") });
        }
        return new JsonObject
        {
            ["format"] = "topogenia", ["version"] = "1.7", ["project"] = new JsonObject { ["name"] = "Mesures", ["language"] = "fr" },
            ["map"] = new JsonObject
            {
                ["lanes"] = new JsonArray(new JsonObject { ["id"] = "c0", ["name"] = "Accueil" }, new JsonObject { ["id"] = "c1", ["name"] = "Atelier" }, new JsonObject { ["id"] = "c2", ["name"] = "Bureau" }),
                ["steps"] = steps, ["flows"] = flows,
            },
        }.ToJsonString();
    }

    [Theory]
    [MemberData(nameof(Engines.All), MemberType = typeof(Engines))]
    public async Task The_view_of_a_map_of_three_hundred_steps_sends_as_many_queries_as_one_of_three_steps(EngineKind kind)
    {
        // A host of its own: its database is no other test's, so every query counted is one of these reads.
        await using var host = await ApiHost.StartAsync(kind);
        using var admin = host.As(Logins.Admin);
        string connection;
        await using (var context = host.Services.GetRequiredService<DatabaseEngine>().CreateContext())
            connection = context.Database.GetConnectionString()!;
        using var queries = new QueriesOf(connection);
        using var listening = DiagnosticListener.AllListeners.Subscribe(queries);

        var counts = new List<int>();
        foreach (var count in new[] { 3, Large })
        {
            var opened = (await admin.PostAsync("/api/projects/import-pmap", new { content = File(count), code = ApiProject.NewCode() })).Ok(201);
            Assert.Equal((count, count), (opened.GetProperty("steps").GetInt32(), opened.GetProperty("sheets").GetInt32()));
            queries.Clear();
            var map = (await admin.GetAsync($"/api/maps/{opened.GetProperty("root_map_id").GetGuid()}")).Ok().GetProperty("map");
            counts.Add(queries.Count);
            // The view holds what it is meant to: the measure is not the one of an empty map.
            Assert.Equal((count, count, count - 1), (map.GetProperty("steps").GetArrayLength(), map.GetProperty("notes").GetArrayLength(), map.GetProperty("flows").GetArrayLength()));
            Assert.True(map.GetProperty("languages").GetProperty("sheets").GetProperty("written").GetProperty("en").GetInt32() >= count);
        }

        Assert.True(counts[0] > 0, "No query was counted: the listener hears nothing.");
        Assert.Equal(counts[0], counts[1]);
        Assert.InRange(counts[1], 1, QueriesMax);
    }
}
