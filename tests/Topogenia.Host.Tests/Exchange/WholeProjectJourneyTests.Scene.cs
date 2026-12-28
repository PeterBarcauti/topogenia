// WholeProjectJourneyTests.Scene.cs
// The project of the journey of a whole project (lot 13): two lanes, a detail, sheets, tools, notes, real photos and the three languages, built as a person builds it.

using Microsoft.Extensions.DependencyInjection;
using Topogenia.Domain.Attachments;
using Topogenia.Domain.Notes;
using Topogenia.Domain.Values;
using Topogenia.Host.Tests.Api;
using Topogenia.Host.Tests.Infrastructure;
using Topogenia.Host.Tests.Sheets;
using Topogenia.Host.Tests.Steps;
using Topogenia.Interchange.Tests.Support;

namespace Topogenia.Host.Tests.Exchange;

public sealed partial class WholeProjectJourneyTests
{
    /// <summary>
    /// Every text the project is written with, in its other two languages, as a translator fills the workbook: a French one
    /// in English and in Japanese, one of the English process in French and in Japanese. The names of the tools are texts
    /// of their own; an actor that is the name of a lane is written as the lane is.
    /// </summary>
    private static readonly Dictionary<string, (string Other, string Ja)> Translated = new(StringComparer.Ordinal)
    {
        ["Atelier"] = ("Workshop", "作業場"),
        ["Contrôle"] = ("Inspection", "検査"),
        ["Mesurer la pièce"] = ("Measure the part", "部品を測定する"),
        ["Vérifier l’écart"] = ("Check the gap", "誤差を確認する"),
        ["Classer le relevé"] = ("File the reading", "測定記録を保管する"),
        ["Scanner le relevé"] = ("Scan the reading", "測定記録をスキャンする"),
        ["Relevé"] = ("Reading", "測定記録"),
        ["Relever la cote de la pièce"] = ("Take the dimension of the part", "部品の寸法を記録する"),
        ["La pièce est froide."] = ("The part is cold.", "部品は冷えている。"),
        ["Poser la pièce"] = ("Set the part down", "部品を置く"),
        ["Lire la cote"] = ("Read the dimension", "寸法を読む"),
        ["Comparer la cote au plan"] = ("Compare the dimension with the drawing", "寸法を図面と比べる"),
        ["Le relevé arrive tard."] = ("The reading comes late.", "測定記録が遅れて届く。"),
        ["Mesurer plus tôt."] = ("Measure earlier.", "早めに測定する。"),
        ["Pied à coulisse"] = ("Caliper", "ノギス"),
        ["Tableur"] = ("Spreadsheet", "表計算"),
        ["Tableau du matin"] = ("Morning board", "朝のボード"),
        ["Cote à reprendre"] = ("Dimension to take again", "再測定する寸法"),
        ["Remis en main propre"] = ("Handed over", "手渡し"),
        ["Classeur du bas"] = ("Lower binder", "下のバインダー"),
        ["Les relevés de l’atelier, de la mesure au classement."] = ("The readings of the workshop, from the measure to the filing.", "測定から保管までの作業場の記録。"),
        ["Au pied à coulisse"] = ("With the caliper", "ノギスで"),
        ["Vu avec l’équipe"] = ("Seen with the team", "チームで確認済み"),
        ["De la mesure au classement."] = ("From the measure to the filing.", "測定から保管まで。"),
        ["Le relevé devient un fichier."] = ("The reading becomes a file.", "測定記録がファイルになる。"),
        ["Ici, la pièce est mesurée."] = ("Here the part is measured.", "ここで部品を測定する。"),
        ["Le relevé passe de main en main."] = ("The reading goes from hand to hand.", "測定記録が手から手へ渡る。"),
        ["Étalonnage"] = ("Calibration", "校正"),
        ["Reference room"] = ("Salle de référence", "基準室"),
        ["Set the gauge block"] = ("Poser la cale", "ブロックゲージを置く"),
        ["Read the gap"] = ("Lire l’écart", "誤差を読む"),
        ["Card"] = ("Fiche", "カード"),
        ["Read on the door"] = ("Lu sur la porte", "扉に書いてある"),
        ["Block of 20 mm"] = ("Cale de 20 mm", "20 mm のブロック"),
        ["Block of 10 mm"] = ("Cale de 10 mm", "10 mm のブロック"),
        ["By hand"] = ("De la main à la main", "手渡しで"),
        ["Check the caliper."] = ("Contrôler le pied à coulisse.", "ノギスを点検する。"),
        ["Wear gloves."] = ("Porter des gants.", "手袋を着用する。"),
        ["Close the jaws"] = ("Fermer les becs", "ジョウを閉じる"),
        ["Read zero"] = ("Lire zéro", "ゼロを読む"),
        ["Calibration card"] = ("Fiche d’étalonnage", "校正カード"),
        ["Know the gap."] = ("Connaître l’écart.", "誤差を知る。"),
        ["The card is hard to read."] = ("La fiche est difficile à lire.", "カードが読みにくい。"),
        ["Print it larger."] = ("L’imprimer en plus grand.", "大きく印刷する。"),
        ["The block, then the gap."] = ("La cale, puis l’écart.", "ブロック、次に誤差。"),
        ["Check the caliper twice."] = ("Contrôler deux fois le pied à coulisse.", "ノギスを二度点検する。"),
        ["Here the block is set."] = ("Ici, la cale est posée.", "ここでブロックを置く。"),
        ["Gauge block"] = ("Cale étalon", "ブロックゲージ"),
    };

    /// <summary>The identifiers a gesture of the journey names again.</summary>
    private sealed record Scene(ApiProject Project, Guid Inspection, Guid Measure, Guid Check, Guid English, Guid HeaderNote, Guid StepNote, Guid LossyPhoto);

    private static Task<Guid> NoteAsync(ApiProject project, CreateNoteRequest note) =>
        CoreGestures.RunAsync(project, (workspace, context) => NoteOperations.Create(workspace, context, MemberRole.Facilitator, note).Id);

    private static Task<Guid> PhotoAsync(ApiProject project, Guid map, string name, string mediaType, (byte[] Content, int Width, int Height, string Mark) photo) =>
        CoreGestures.RunAsync(project, (workspace, context) => AttachmentOperations.Attach(workspace, context,
            new AttachRequest(map, "photo", name, mediaType, photo.Mark, photo.Content.Length, photo.Width, photo.Height)).Id, photo.Content);

    /// <summary>The sheet of the step that measures: its actor bears the name of its lane, its tools are cited twice, its rules in the order of the person.</summary>
    private static object MeasureSheet(string purpose) => new
    {
        fields = new
        {
            actor = new { value = "Atelier" }, purpose = new { value = purpose }, tools = new { value = "Pied à coulisse, Tableur" },
            duration_minutes = new { number = 20 }, frequency = new { value = "per_case" },
        },
        procedure = new object[] { new { text = "Poser la pièce", tool = (string?)null }, new { text = "Lire la cote", tool = (string?)"Pied à coulisse" } },
        free_text = "La pièce est froide.", rules = new[] { "MES-002", "MES-001" },
    };

    private static async Task ValidateAsync(ApiClient client, Guid step, object sheet)
    {
        var saved = (await client.PutAsync($"/api/steps/{step}/sheet", sheet, await StepSheets.ReadVersionAsync(client, step))).Ok();
        (await client.PostAsync($"/api/steps/{step}/sheet/validate", null, StepSheets.VersionOf(saved))).Ok();
    }

    /// <summary>
    /// A French project of two lanes, three steps in a row and a detail of one step below the last one; the sheet of the
    /// first step validated, the one of the second a draft that uses its document with a pain point; two tools; notes on
    /// the header, a step, a flow and the header of the detail; a JPEG beside the note of the header, two WebP, one of
    /// them on the detail; what <see cref="DressAsync"/> adds, an English process inserted after the last step; then every
    /// text translated into the two languages it is not written in.
    /// </summary>
    private static async Task<Scene> SceneAsync(ApiHost host)
    {
        var project = await ApiProject.CreateAsync(host, Logins.Admin, "Les relevés de l’atelier, de la mesure au classement.");
        using var facilitator = project.Facilitator;
        (await facilitator.PatchAsync($"/api/lanes/{project.FirstLaneId}", new { name = "Atelier" }, await project.LaneVersionAsync(project.FirstLaneId))).Ok();
        var inspection = await project.AddLaneAsync("Contrôle");
        var measure = (await project.AddStepAsync(0, "Mesurer la pièce")).Id;
        var check = (await project.AddStepAsync(1, "Vérifier l’écart", inspection)).Id;
        var file = (await project.AddStepAsync(2, "Classer le relevé")).Id;
        var handed = await project.AddFlowAsync(measure, check, "Relevé");
        await project.AddFlowAsync(check, file);
        var (detail, lane) = await project.DetailAsync(file);
        await project.AddStepAsync(0, "Scanner le relevé", lane, detail);

        await ValidateAsync(facilitator, measure, MeasureSheet("Relever la cote de la pièce"));
        var document = (await facilitator.PostAsync($"/api/steps/{measure}/documents", new { direction = "output", name = "Relevé", medium = "paper" })).Ok()
            .GetProperty("outputs")[0].GetProperty("document").GetProperty("id").GetGuid();
        (await facilitator.PutAsync($"/api/steps/{check}/uses/{document}", new { wait_hours = 2, pain_point = "Le relevé arrive tard.", action = "Mesurer plus tôt.", owner = "L’équipe du matin", due_date = "2027-02-15" },
            StepSheets.NoRecord)).Ok();
        (await facilitator.PutAsync($"/api/steps/{check}/sheet", new { fields = new { actor = new { value = "Contrôle" }, purpose = new { value = "Comparer la cote au plan" } } },
            await StepSheets.ReadVersionAsync(facilitator, check))).Ok();

        var header = await NoteAsync(project, new CreateNoteRequest(project.RootMapId, null, null, "Tableau du matin", InkColor: "blue"));
        var onStep = await NoteAsync(project, new CreateNoteRequest(null, measure, null, "Cote à reprendre", 40, -120, "red"));
        await NoteAsync(project, new CreateNoteRequest(null, null, handed, "Remis en main propre", 0, 30));
        await NoteAsync(project, new CreateNoteRequest(detail, null, null, "Classeur du bas"));
        await PhotoAsync(project, project.RootMapId, "tableau-du-matin.jpg", "image/jpeg", RealImages.Files[0]);
        var lossy = await PhotoAsync(project, project.RootMapId, "cote.webp", "image/webp", RealImages.Files[1]);
        await PhotoAsync(project, detail, "classeur.webp", "image/webp", RealImages.Files[3]);
        await MoreNotesAsync(project, measure);

        await DressAsync(project, facilitator, (project.FirstLaneId, inspection, measure, file, handed, detail));
        var english = await InsertEnglishAsync(project, facilitator);
        await TranslateAsync(facilitator, project);
        return new Scene(project, inspection, measure, check, english, header, onStep, lossy);
    }

    /// <summary>
    /// The project translated as a person does: the label of a step and the name of a lane by hand on the map, then every
    /// text left in the workbook. A text without its words above fails the test: no text of the project is left aside.
    /// </summary>
    private static async Task TranslateAsync(ApiClient client, ApiProject project)
    {
        var measure = (await project.MapAsync()).GetProperty("steps").EnumerateArray().Single(step => step.GetProperty("label").GetString() == "Mesurer la pièce");
        (await client.PutAsync($"/api/steps/{measure.GetProperty("id").GetGuid()}/translations", new { translations = Both("Mesurer la pièce", "fr") }, measure.GetProperty("version").GetInt32())).Ok();
        (await client.PatchAsync($"/api/lanes/{project.FirstLaneId}", new { translations = Both("Atelier", "fr") }, await project.LaneVersionAsync(project.FirstLaneId))).Ok();

        var types = await FillAsync(client, project, _ => true);
        Assert.Empty((await client.GetAsync($"/api/projects/{project.Id}/translations?scope=missing&languages=en,fr,ja")).Ok().GetProperty("texts").EnumerateArray());
        // The project holds every type of text of the workbook, those the 3.6 adds beside those of the maps.
        Assert.Equal(["document", "flow", "lane", "note", "operation", "pain_point", "project", "sheet", "step", "summary", "tool"], types);
    }

    /// <summary>The texts chosen among those left without a translation, written as a workbook filled; gives their types.</summary>
    private static async Task<IReadOnlyList<string>> FillAsync(ApiClient client, ApiProject project, Func<string, bool> chosen)
    {
        var list = (await client.GetAsync($"/api/projects/{project.Id}/translations?scope=missing&languages=en,fr,ja")).Ok().GetProperty("texts").EnumerateArray()
            .Where(text => chosen(text.GetProperty("original").GetString()!)).ToList();
        Assert.NotEmpty(list);
        var rows = list.Select((text, rank) =>
        {
            var original = text.GetProperty("original").GetString()!;
            var words = original == $"Projet {project.Code}" ? new() { ["en"] = $"Project {project.Code}", ["ja"] = $"プロジェクト {project.Code}" }
                : Both(original, text.GetProperty("language").GetString()!);
            // The English process came with a French name for itself and for one tool: only what is missing is written.
            foreach (var written in text.GetProperty("translations").EnumerateObject())
                words.Remove(written.Name);
            return new
            {
                line = rank + 2, type = text.GetProperty("type").GetString(), id = text.GetProperty("id").GetGuid(), field = text.GetProperty("field").GetString(), original,
                translations = words,
            };
        }).ToList();
        var outcome = (await client.PutAsync($"/api/projects/{project.Id}/translations", new { scope = "missing", rows })).Ok();
        Assert.Empty(outcome.GetProperty("ignored").EnumerateArray());
        return [.. list.Select(text => text.GetProperty("type").GetString()!).Distinct().Order(StringComparer.Ordinal)];
    }

    private static Dictionary<string, string> Both(string original, string language)
    {
        Assert.True(Translated.TryGetValue(original, out var words), $"No translation is written for: {original}");
        return new() { [language == "fr" ? "en" : "fr"] = words.Other, ["ja"] = words.Ja };
    }
}
