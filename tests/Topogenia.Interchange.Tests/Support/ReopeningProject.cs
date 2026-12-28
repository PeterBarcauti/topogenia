// ReopeningProject.cs
// The sample with what the 3.6 adds (lot 13): notes on a map, a step and a flow, attachments with their contents, names of tools, translations of every translated type and field with a witness « to review », translations deposited for a validated version.

using System.Buffers.Binary;
using System.Security.Cryptography;
using Topogenia.Domain.Model;
using Topogenia.Domain.Values;

namespace Topogenia.Interchange.Tests.Support;

/// <summary>
/// What a package 2.6 carries, set on <see cref="SampleProject"/>; the contents of the attachments are given beside, by
/// their mark, as the store of the contents gives them to the export.
/// </summary>
public sealed class ReopeningProject
{
    private int next;

    public ReopeningProject(SampleProject? sample = null)
    {
        Sample = sample ?? new SampleProject();
        var s = Sample;
        Flow = s.Records.OfType<Flow>().First(flow => flow.DeletedAt is null && flow.SourceStepId == s.Steps["E001"] && flow.TargetStepId == s.Steps["E002"]).Id;
        Sheet = s.Records.OfType<StepSheet>().Single(sheet => sheet.StepId == s.Steps["E004"]);
        Operation = s.Records.OfType<SheetOperation>().Single(task => task.SheetId == Sheet.Id && task.Position == 1);
        Document = s.Records.OfType<Document>().First(document => document.StepId == s.Steps["E002"]);
        PainPoint = s.Records.OfType<PainPoint>().Single(point => point.Code.EndsWith("-I001", StringComparison.Ordinal));
        Version = s.Records.OfType<StepSheetVersion>().Where(version => version.SheetId == Sheet.Id).OrderBy(version => version.VersionNumber).Last();

        MapNote = Note(mapId: s.RootMap, text: "Atelier du 12 : périmètre validé", sortOrder: 0, review: true, ink: NoteInkColor.Blue);
        StepNote = Note(stepId: s.Steps["E004"], text: "Le manager demande un délai", sortOrder: 0, offset: (12, -30));
        SecondStepNote = Note(stepId: s.Steps["E004"], text: "À revoir avec la paie", sortOrder: 1);
        FlowNote = Note(flowId: Flow, text: "Envoi par courriel", sortOrder: 0, offset: (-600, 600), ink: NoteInkColor.Other);
        Photo = Png(640, 480, seed: 1);
        Diagram = Png(32_768, 1, seed: 2);
        s.Add(Attachment(s.RootMap, AttachmentKind.Photo, "tableau-blanc.png", Photo, 640, 480, 60));
        s.Add(Attachment(s.RootMap, AttachmentKind.Diagram, "schema.png", Diagram, 32_768, 1, 61));
        // The same content cited twice: one binary entry for both.
        s.Add(Attachment(s.RootMap, AttachmentKind.Photo, "tableau-blanc-copie.png", Photo, 640, 480, 62));
        Tool = new ProjectTool(Id(), s.Project, "Messagerie", SampleProject.At(63), s.Alice, SampleProject.At(64), s.Bruno, 1);
        s.Add(Tool);
        s.Add(new ProjectTool(Id(), s.Project, "Formulaire", SampleProject.At(65), s.Bruno, null, null, 1));

        // A mark « to check » on a step, as a capture of a board leaves one.
        s.With(record => record is Step step && step.Id == s.Steps["E002"] ? step with { NeedsReview = true } : record);

        Translate(TranslationObject.Project, s.Project, TranslationField.Description, "From the need of the employee to the record in the payroll.");
        Translate(TranslationObject.Sheet, Sheet.Id, TranslationField.Actor, "Line manager");
        Translate(TranslationObject.Sheet, Sheet.Id, TranslationField.Purpose, "Grant or refuse the request", stale: true);
        Translate(TranslationObject.Operation, Operation.Id, TranslationField.Text, "Open the request");
        Translate(TranslationObject.Document, Document.Id, TranslationField.Name, "Request form", TranslationSource.Auto);
        Translate(TranslationObject.PainPoint, PainPoint.Id, TranslationField.Description, "Many reminders from the manager");
        Translate(TranslationObject.Note, MapNote.Id, TranslationField.Text, "Workshop of the 12th: scope agreed", stale: true);
        Translate(TranslationObject.Note, StepNote.Id, TranslationField.Text, "The manager asks for a delay", TranslationSource.Auto);
        Translate(TranslationObject.Tool, Tool.Id, TranslationField.Name, "Mail");
        s.Add(new StepSheetVersionTranslation(Version.Id, TranslationField.Purpose, StepSheetVersionTranslation.NoOperation, "en", "Grant or refuse", TranslationSource.Manual, false));
    }

    public SampleProject Sample { get; }

    public Guid Flow { get; }

    public StepSheet Sheet { get; }

    public SheetOperation Operation { get; }

    public Document Document { get; }

    public PainPoint PainPoint { get; }

    public StepSheetVersion Version { get; }

    public MapNote MapNote { get; }

    public MapNote StepNote { get; }

    public MapNote SecondStepNote { get; }

    public MapNote FlowNote { get; }

    public ProjectTool Tool { get; }

    public byte[] Photo { get; }

    public byte[] Diagram { get; }

    /// <summary>The contents the attachments cite, by their mark.</summary>
    public IReadOnlyDictionary<string, byte[]> Contents =>
        new Dictionary<string, byte[]>(StringComparer.Ordinal) { [Mark(Photo)] = Photo, [Mark(Diagram)] = Diagram };

    public static string Mark(byte[] content) => Convert.ToHexStringLower(SHA256.HashData(content));

    /// <summary>The bytes of a PNG as its header announces it: the signature, the header chunk with its size, then bytes drawn from the seed.</summary>
    public static byte[] Png(int width, int height, int seed, int length = 256)
    {
        var bytes = new byte[length];
        new Random(seed).NextBytes(bytes);
        ReadOnlySpan<byte> signature = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
        signature.CopyTo(bytes);
        BinaryPrimitives.WriteUInt32BigEndian(bytes.AsSpan(8), 13);
        "IHDR"u8.CopyTo(bytes.AsSpan(12));
        BinaryPrimitives.WriteUInt32BigEndian(bytes.AsSpan(16), (uint)width);
        BinaryPrimitives.WriteUInt32BigEndian(bytes.AsSpan(20), (uint)height);
        return bytes;
    }

    private Guid Id() => new($"26000000-0000-0000-0000-{++next:x12}");

    private MapNote Note(string text, int sortOrder, Guid? mapId = null, Guid? stepId = null, Guid? flowId = null, (int X, int Y)? offset = null,
        bool review = false, NoteInkColor? ink = null)
    {
        var note = new MapNote(Id(), Sample.Project, mapId, stepId, flowId, text, "fr", offset?.X, offset?.Y, sortOrder, review, ink,
            SampleProject.At(50 + next), Sample.Alice, review ? SampleProject.At(70) : null, review ? Sample.Bruno : null, null, null, 1);
        Sample.Add(note);
        return note;
    }

    private MapAttachment Attachment(Guid map, AttachmentKind kind, string name, byte[] content, int width, int height, int minutes) =>
        new(Id(), Sample.Project, map, kind, name, AttachmentMediaType.Png, Mark(content), content.LongLength, width, height,
            SampleProject.At(minutes), Sample.Bruno, null, null, null, null, 1);

    private void Translate(TranslationObject type, Guid id, TranslationField field, string text, TranslationSource source = TranslationSource.Manual, bool stale = false) =>
        Sample.Add(new Translation(type, id, field, "en", text, source, SampleProject.At(90), Sample.Alice) { Stale = stale });
}
