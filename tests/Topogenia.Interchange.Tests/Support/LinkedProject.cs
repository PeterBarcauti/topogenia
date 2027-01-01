// LinkedProject.cs
// The sample with what the 3.7 adds (lot A, ADR 165): images linked to a step, to a document of that step, to a document of the remainder of an open frame, and an image of the kind document linked to nothing.

using Topogenia.Domain.Model;
using Topogenia.Domain.Values;
using Topogenia.Domain.Workspace;

namespace Topogenia.Interchange.Tests.Support;

/// <summary>
/// What a package 2.7 carries, set on <see cref="ReopeningProject"/>, whose three images stay linked to nothing. Five
/// images more: a photo under the step E004; the image of the form of the step E002, linked to that document; the image
/// of a document of the step E010, on the sub-map; the image of the document the dissolved step E012 holds, in the
/// remainder of the open frame of the root map; and an image of the kind document that no step shows.
/// </summary>
public sealed class LinkedProject
{
    private readonly Dictionary<string, byte[]> contents;
    private int next;

    public LinkedProject()
    {
        Reopening = new ReopeningProject();
        contents = new Dictionary<string, byte[]>(Reopening.Contents, StringComparer.Ordinal);
        var s = Sample;
        Dissolved = s.Records.OfType<Dissolution>().Single(frame => frame.IsOpen && frame.MapId == s.RootMap).StepId;
        Form = Reopening.Document;
        Planning = s.Records.OfType<Document>().First(document => document.StepId == s.Steps["E010"]);
        Remainder = s.Records.OfType<Document>().First(document => document.StepId == Dissolved);
        Screen = Add("ecran-saisie.png", s.RootMap, AttachmentKind.Photo, s.Steps["E004"], null);
        FormImage = Add("formulaire.png", s.RootMap, AttachmentKind.Document, s.Steps["E002"], Form.Id);
        Add("planning.png", s.DetailMap, AttachmentKind.Document, s.Steps["E010"], Planning.Id);
        Add("releve.png", s.RootMap, AttachmentKind.Document, Dissolved, Remainder.Id);
        Add("modele.png", s.RootMap, AttachmentKind.Document, null, null);
    }

    public ReopeningProject Reopening { get; }

    public SampleProject Sample => Reopening.Sample;

    /// <summary>The dissolved step of the open frame of the root map, deleted, whose documents wait in the remainder.</summary>
    public Guid Dissolved { get; }

    /// <summary>The form the step E002 holds, on the root map.</summary>
    public Document Form { get; }

    /// <summary>A document the step E010 holds, on the sub-map.</summary>
    public Document Planning { get; }

    /// <summary>The document of the remainder: the dissolved step holds it.</summary>
    public Document Remainder { get; }

    /// <summary>The photo linked to the step E004 alone.</summary>
    public MapAttachment Screen { get; }

    /// <summary>The image linked to the step E002 and to its form.</summary>
    public MapAttachment FormImage { get; }

    /// <summary>The contents the eight images cite, by their mark.</summary>
    public IReadOnlyDictionary<string, byte[]> Contents => contents;

    /// <summary>One more image on a map, of its own content, linked or not; the content is kept with the others.</summary>
    public MapAttachment Add(string name, Guid map, AttachmentKind kind, Guid? step, Guid? document)
    {
        var content = ReopeningProject.Png(800, 600, seed: 100 + ++next);
        contents[ReopeningProject.Mark(content)] = content;
        var header = new MapAttachment(new Guid($"27000000-0000-0000-0000-{next:x12}"), Sample.Project, map, kind, name, AttachmentMediaType.Png,
            ReopeningProject.Mark(content), content.LongLength, 800, 600, SampleProject.At(70 + next), Sample.Bruno, null, null, null, null, 1)
        {
            StepId = step, DocumentId = document,
        };
        Sample.Add(header);
        return header;
    }

    /// <summary>
    /// What every image of a workspace says of its link, without any identifier: its name, its kind, the code of the
    /// parent step of its map, the code of its step and the name of its document.
    /// </summary>
    public static IReadOnlyList<string> Links(ProjectWorkspace workspace)
    {
        ArgumentNullException.ThrowIfNull(workspace);
        return [.. workspace.All<MapAttachment>().Select(header => string.Join('|', header.Name, header.Kind,
                workspace.Map(header.MapId)?.ParentStepId is { } parent ? workspace.Step(parent)?.Code : "root",
                header.StepId is { } step ? workspace.Step(step)?.Code : "-",
                header.DocumentId is { } document ? workspace.Find<Document>(Document.KeyOf(document))?.Name : "-"))
            .Order(StringComparer.Ordinal)];
    }
}
