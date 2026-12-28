// PmapBuild.Tools.cs
// The names of tools of a file inserted into a project of another language, or of a proposal opened in another language than its origin (3.6, ADR 163): each takes the name the file gives it in the language of the project, and its own becomes the translation, so that neither is lost.

using Topogenia.Application.Ports;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Interchange.Pmap;

public static partial class PmapBuild
{
    /// <summary>
    /// The document with its tools named in the language of the project it goes into. A note, a document or a sheet keeps
    /// its own language in the project; a name of tool belongs to the project and has no language but the one of the
    /// project (ADR 161, point 3), so the project would take the name of the file as one of its own language, and drop
    /// the translation into it. A tool the file translates into the language of the project is therefore cited by that
    /// translation in every sheet, and its former name is its translation into the language of the file. A tool keeps its
    /// name when the file gives it none in the language of the project, when that name could not be one (a separator, more
    /// than 200 characters), or when another tool its sheets cite would bear the same: two tools stay two
    /// (<see cref="SharedTools"/> says which). A tool the project has already is cited as the project writes it. A tool no
    /// sheet cites is left out: nothing would keep it. Nothing changes when the tools of a sheet would no longer fit in
    /// their bound, which would have the whole file refused.
    /// </summary>
    private static PmapDocument WithToolsIn(PmapDocument document, string file, ProjectWorkspace workspace) =>
        WithToolsIn(document, file, workspace.Project.SourceLanguage, _ => true, name => ProjectTools.Find(workspace, name)?.Name ?? name);

    /// <summary>
    /// The same from a language to another, for the tools <paramref name="among"/> says are named in the first one: the
    /// others are named in the second one already, and one of them of the same name is the same tool, not another one in
    /// the way. <paramref name="spelled"/>: the new name as the project writes it.
    /// </summary>
    internal static PmapDocument WithToolsIn(PmapDocument document, string file, string project, Func<string, bool> among, Func<string, string> spelled)
    {
        if (!LocalizedText.TakesTranslationIn(project, file))
            return document;
        var (cited, tools) = CitedTools(document);
        var names = NamesIn([.. cited.Where(among)], [.. tools.Where(tool => among(tool.Name))], project).Names
            .ToDictionary(pair => pair.Key, pair => spelled(pair.Value), ProjectTools.Comparer);
        if (names.Count == 0)
            return document;
        var turned = document with
        {
            Project = document.Project with { ToolTranslations = [.. tools.Select(tool => Turned(tool, names, file, project))] },
            Map = Turned(document.Map, names),
        };
        return SheetsOf(turned.Map).Any(sheet => sheet.Tools is { Length: > SheetContentReader.TextMax }) ? document : turned;
    }

    /// <summary>
    /// The names that several tools of the sheets of a file would bear in the language of the project it goes into, with
    /// those tools, which keep their own names (`Scale` and `Weighbridge` both translated by `Balance`, or a tool
    /// translated by the name of another one): what the preview and the insertion say. None for a file of the same language.
    /// </summary>
    public static IReadOnlyList<SharedToolName> SharedTools(PmapDocument document, string file, string project)
    {
        ArgumentNullException.ThrowIfNull(document);
        if (!LocalizedText.TakesTranslationIn(project, file))
            return [];
        var (cited, tools) = CitedTools(document);
        return NamesIn(cited, tools, project).Shared;
    }

    /// <summary>The names of tools the sheets of the file cite, each once whatever its case, in their order, and the entries of its list that translate them.</summary>
    private static (List<string> Cited, List<PmapToolName> Tools) CitedTools(PmapDocument document)
    {
        var cited = CitedIn(document.Map).Distinct(ProjectTools.Comparer).ToList();
        var known = cited.ToHashSet(ProjectTools.Comparer);
        return (cited, [.. document.Project.ToolTranslations.Where(tool => known.Contains(tool.Name))]);
    }

    /// <summary>The names of tools the sheets of a map and of every level below it cite.</summary>
    internal static IEnumerable<string> CitedIn(PmapMap map) =>
        SheetsOf(map).SelectMany(sheet => ProjectTools.NamesIn(sheet.Tools, sheet.Procedure.Select(task => task.Tool)));

    /// <summary>
    /// The new name of each tool cited that takes one, by its former name, and the names that several would have borne: two
    /// tools never end with one name. A tool that keeps its own name may then be in the way of another one: each name
    /// taken twice is looked at once, so that a long chain of them costs no more than a list.
    /// </summary>
    private static (Dictionary<string, string> Names, List<SharedToolName> Shared) NamesIn(List<string> cited, List<PmapToolName> tools, string project)
    {
        var names = new Dictionary<string, string>(ProjectTools.Comparer);
        foreach (var tool in tools)
        {
            if (tool.Translations.TryGetValue(project, out var name) && ProjectTools.NamesIn(name) is [var only] && only == name.Trim())
                names[tool.Name] = only;
        }
        var bearers = cited.GroupBy(name => names.GetValueOrDefault(name, name), ProjectTools.Comparer).ToDictionary(group => group.Key, group => group.ToList(), ProjectTools.Comparer);
        var twice = new Queue<string>(bearers.Where(pair => pair.Value.Count > 1).Select(pair => pair.Key));
        var shared = new List<SharedToolName>();
        while (twice.TryDequeue(out var name))
        {
            var group = bearers[name];
            shared.Add(new SharedToolName(name, group));
            bearers[name] = [.. group.Where(tool => !names.ContainsKey(tool))];
            foreach (var tool in group.Where(names.Remove))
            {
                bearers.TryAdd(tool, []);
                bearers[tool].Add(tool);
                if (bearers[tool].Count == 2)
                    twice.Enqueue(tool);
            }
        }
        return (names, shared);
    }

    private static PmapToolName Turned(PmapToolName tool, Dictionary<string, string> names, string file, string project)
    {
        if (!names.TryGetValue(tool.Name, out var name))
            return tool;
        var translations = tool.Translations.Where(pair => pair.Key != project).ToDictionary(pair => pair.Key, pair => pair.Value, StringComparer.Ordinal);
        translations[file] = tool.Name;
        return new PmapToolName(name, translations);
    }

    private static PmapMap Turned(PmapMap map, Dictionary<string, string> names) => map with
    {
        Steps = [.. map.Steps.Select(step => step with
        {
            Sheet = step.Sheet is { } sheet ? Turned(sheet, names) : null,
            SubMap = step.SubMap is { } sub ? Turned(sub, names) : null,
        })],
    };

    /// <summary>A sheet citing the new names: a text of tools none of whose names changes stays as it was written.</summary>
    private static PmapSheet Turned(PmapSheet sheet, Dictionary<string, string> names)
    {
        var segments = SheetSuggestions.SplitTools(sheet.Tools);
        return sheet with
        {
            Tools = segments.Any(names.ContainsKey) ? string.Join(ProjectTools.Separator, segments.Select(segment => names.GetValueOrDefault(segment, segment))) : sheet.Tools,
            Procedure = [.. sheet.Procedure.Select(task => task.Tool?.Trim() is { } tool && names.TryGetValue(tool, out var name) ? task with { Tool = name } : task)],
        };
    }

    private static IEnumerable<PmapSheet> SheetsOf(PmapMap map) =>
        map.Steps.SelectMany(step => (step.Sheet is { } sheet ? [sheet] : Array.Empty<PmapSheet>()).Concat(step.SubMap is { } sub ? SheetsOf(sub) : []));
}
