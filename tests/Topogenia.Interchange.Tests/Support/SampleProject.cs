// SampleProject.cs
// A fictional project, a leave request (CONGES), that uses every record the exchange package carries, and some it leaves out.

using Topogenia.Domain.Dissolutions;
using Topogenia.Domain.Model;
using Topogenia.Domain.Sheets;
using Topogenia.Domain.Summaries;
using Topogenia.Domain.Values;
using Topogenia.Domain.ValueStreams;
using Topogenia.Domain.Workspace;

namespace Topogenia.Interchange.Tests.Support;

/// <summary>
/// A fictional project built from records: a root map with four lanes, a decision with two outputs, a macro step and its
/// detail (with an AND gateway and its two branches, one in progress on row 1, an inclusive OR gateway and a wait), an empty sub-map, an open frame of a dissolution with its remainder (document, pain point, sheet), sheets
/// (draft, validated twice, needs review; with the value stream, one validated sheet with its duration on each task, F-110),
/// documents and uses, pain points and their history, RACI roles (the hidden S
/// included), members, manual and automatic translations. And what the package must leave out: a deleted step and lane
/// with what hangs on them, a closed frame, deletion batches and an operation log entry. Identifiers are predictable;
/// codes are those of the counters. Written in a language of <see cref="SampleProjectLanguages"/> (ADR 145): in French
/// (CONGES), with its English translations; in English (LEAVE), the sample of an interface in a language without its
/// own, with its French translations; in Japanese (KYUKA), with its English translations. Each text is written once in
/// French, the key of every dictionary (<see cref="SampleProjectEnglish"/>, <see cref="SampleProjectJapanese"/>). The
/// shipped samples translate its contents too (<see cref="WithContentsTranslated"/>).
/// </summary>
public sealed partial class SampleProject
{
    public static readonly DateTime Start = new(2026, 9, 1, 7, 30, 0, DateTimeKind.Utc);

    private int next = 0x100;
    private readonly List<IRecord> records = [];

    private readonly bool valueStream;

    /// <summary>The cells of the steps as the 3.6 shipped them, where two flows of the root map crossed the flow back.</summary>
    private readonly bool placedAs36;

    /// <summary>The language the sample is written in, and the one of its translations.</summary>
    private readonly SampleLanguage written;
    private readonly SampleLanguage second;

    private readonly HashSet<string> french = new(StringComparer.Ordinal);

    /// <summary>
    /// The fictional project; without <paramref name="valueStream"/>, none of the entries of the value stream (ADR 085) and
    /// the work time by default: what a package 2.0 could carry. Every text is written in <paramref name="language"/>, a
    /// language of <see cref="SampleProjectLanguages"/>, and translated into its second language. <paramref name="placedAs36"/>
    /// keeps the cells of the three steps the 3.7 placed elsewhere (E002, E008, E015), for the marks taken on the writer of
    /// the 3.6.0 (<c>Format27WrittenAs26Tests</c>): nothing else differs.
    /// </summary>
    public SampleProject(bool valueStream = true, string language = "fr", bool placedAs36 = false)
    {
        this.valueStream = valueStream;
        this.placedAs36 = placedAs36;
        written = SampleProjectLanguages.Of(language);
        second = SampleProjectLanguages.Of(written.Second);
        Project = Id();
        Alice = User("EXEMPLE\\alice", "Alice Martin");
        Bruno = User("EXEMPLE\\bruno", "Bruno Lefort");
        Chloe = User("EXEMPLE\\chloe", "Chloé Duval");
        Denis = User("EXEMPLE\\denis", "Denis Morel");
        records.Add(new Project(Project, Prefix, T("Demande de congés"), Language, T("Du besoin du salarié à l'enregistrement en paie."),
            T("\\\\partage-fictif\\conges"), Classification.Confidential, T("Équipe RH"),
            T("congé payé = paid leave\nsolde de congés = leave balance"), 12, At(0), Alice, At(40), Bruno, null, null, 7)
        {
            WorkdayHours = valueStream ? 7.5m : WorkTime.DefaultWorkdayHours,
        });
        Members();
        RootMap = Map(null, "Demande de congés", Alice, 1);
        Root();
        Detail();
        EmptySubMap = Map(Steps["E004"], "Valider la demande", Bruno, 30);
        Frame();
        Content();
        Translations();
        Trash();
        Summaries();
        foreach (var (kind, value) in new[] { (CounterKind.Step, 23), (CounterKind.Lane, 7), (CounterKind.PainPoint, 4), (CounterKind.Solution, 0) })
            records.Add(new ProjectCounter(Project, kind, value));
        Photos();
    }

    public Guid Project { get; }

    /// <summary>The code of the project, the start of every code of its objects.</summary>
    public string Prefix => written.Code;

    /// <summary>The language the project is written in.</summary>
    public string Language => written.Language;

    /// <summary>Every French text the sample asks of its dictionaries, written or translated, each once.</summary>
    public IReadOnlyCollection<string> FrenchTexts => french;

    public Guid Alice { get; }

    public Guid Bruno { get; }

    public Guid Chloe { get; }

    /// <summary>A former member: author of records, no longer a member of the project.</summary>
    public Guid Denis { get; }

    public Guid RootMap { get; }

    public Guid DetailMap { get; private set; }

    public Guid EmptySubMap { get; }

    public Dictionary<string, Guid> Steps { get; } = [];

    public Dictionary<string, Guid> Lanes { get; } = [];

    public IReadOnlyList<IRecord> Records => records;

    /// <summary>The login of every user of the sample, as the application would read them.</summary>
    public IReadOnlyDictionary<Guid, string> Logins =>
        records.OfType<AppUser>().ToDictionary(user => user.Id, user => user.Login);

    public ProjectWorkspace Workspace() => new(Project, records);

    /// <summary>The same records given in another order: the package must not depend on it.</summary>
    public ProjectWorkspace ShuffledWorkspace() => new(Project, records.AsEnumerable().Reverse().OrderBy(record => record.GetType().Name, StringComparer.Ordinal));

    public SampleProject With(Func<IRecord, IRecord> change)
    {
        for (var i = 0; i < records.Count; i++)
            records[i] = change(records[i]);
        return this;
    }

    /// <summary>
    /// The sample without what only the format 2.3 holds: the summaries of its maps and their translations (plan 3.1, lot R),
    /// the value classes of its steps and the media of its documents (Makigami M1, M3), its photo (Makigami M8), the bounds
    /// of the durations of its sheets, in their drafts and their versions, and the action plans of its pain points (Makigami
    /// M5, M7).
    /// </summary>
    public SampleProject Before23()
    {
        records.RemoveAll(record => record is MapSummary or StreamSnapshot or Translation { ObjectType: TranslationObject.Summary });
        for (var i = 0; i < records.Count; i++)
        {
            records[i] = records[i] switch
            {
                Step step => step with { ValueClass = null },
                Document document => document with { Medium = null },
                StepSheet sheet => sheet with { DurationMinMinutes = null, DurationMaxMinutes = null },
                StepSheetVersion version => version with
                {
                    ContentJson = SheetJson.Freeze(SheetJson.Thaw(version.ContentJson).Content with { DurationMinMinutes = null, DurationMaxMinutes = null }),
                },
                PainPoint painPoint => painPoint with { Action = null, Owner = null, DueDate = null },
                var other => other,
            };
        }
        return this;
    }

    public SampleProject Add(IRecord record)
    {
        records.Add(record);
        return this;
    }

    public static DateTime At(int minutes) => Start.AddMinutes(minutes);

    private Guid Id() => new($"00000000-0000-0000-0000-{next++:x12}");

    /// <summary>A text of the sample, in the language it is written in.</summary>
    private string T(string text) => Asked(text, written);

    /// <summary>A text of the sample in the language of its translations, its second language.</summary>
    private string Other(string text) => Asked(text, second);

    /// <summary>The text of a French text in a language of the samples, the French text kept among those the sample asks.</summary>
    private string Asked(string text, SampleLanguage language)
    {
        french.Add(text);
        return language.Of(text);
    }

    private Guid User(string login, string name)
    {
        var id = Id();
        records.Add(new AppUser(id, login, login.ToUpperInvariant(), name, null, "fr", false, true, null, At(-100), null, null, 1));
        return id;
    }

    private void Members()
    {
        records.Add(new ProjectMember(Project, Alice, MemberRole.Facilitator, true, false, 0, At(0), Alice, null, null));
        records.Add(new ProjectMember(Project, Bruno, MemberRole.Contributor, false, true, 1, At(2), Alice, At(41), Alice) { Version = 3 });
        records.Add(new ProjectMember(Project, Chloe, MemberRole.Reader, false, false, 2, At(3), Alice, null, null));
    }

    private Guid Map(Guid? parent, string name, Guid author, int minute)
    {
        var id = Id();
        records.Add(new ProcessMap(id, Project, parent, T(name), Language, At(minute), author, null, null, null, null, 1));
        return id;
    }

    private Guid Lane(Guid map, string number, string name, LaneType type, int order, Guid? actor = null, Guid? source = null,
        DateTime? deletedAt = null, Guid? batch = null)
    {
        var id = Id();
        Lanes[number] = id;
        records.Add(new Lane(id, map, $"{Prefix}-{number}", T(name), Language, type, actor, LaneColors.ForIndex(order), order, source,
            At(order + 1), Alice, null, null, deletedAt, batch, 1));
        return id;
    }

    /// <summary>
    /// A step in its cell. Its dates follow its column, or the column it was <paramref name="datedAs"/> when the step was
    /// placed elsewhere since (3.7, no flow of the sample crosses another): a placement changes no date.
    /// </summary>
    private Guid Step(string number, string lane, int column, string label, StepType type = StepType.Task, int row = 0,
        Guid? assignee = null, AutomationStatus automation = AutomationStatus.Manual, DateTime? deletedAt = null, Guid? batch = null, int? datedAs = null)
    {
        var dated = datedAs ?? column;
        var id = Id();
        Steps[number] = id;
        var map = records.OfType<Lane>().Single(item => item.Id == Lanes[lane]).MapId;
        records.Add(new Step(id, map, Lanes[lane], $"{Prefix}-{number}", T(label), Language, type, column, row, assignee, automation, null,
            At(10 + dated), Bruno, At(50 + dated), Alice, deletedAt, batch, 2));
        return id;
    }

    /// <summary>Changes a record already added, kept at its place in the list.</summary>
    private void Change<T>(Guid id, Func<T, T> change)
        where T : IRecord
    {
        var index = records.FindIndex(record => record is T && record.Key == RecordKeyOf<T>(id));
        records[index] = change((T)records[index]);
    }

    private static RecordKey RecordKeyOf<T>(Guid id) => typeof(T) == typeof(Lane) ? Domain.Model.Lane.KeyOf(id)
        : typeof(T) == typeof(Step) ? Domain.Model.Step.KeyOf(id) : Domain.Model.Flow.KeyOf(id);

    private Guid Flow(string source, string target, string? label = null, DateTime? deletedAt = null, Guid? batch = null)
    {
        var id = Id();
        var map = records.OfType<Step>().Single(step => step.Id == Steps[source]).MapId;
        records.Add(new Flow(id, map, Steps[source], Steps[target], label is null ? null : T(label), At(20), Bruno, null, null, deletedAt, batch, 1));
        return id;
    }

    private void Root()
    {
        Lane(RootMap, "C01", "Salarié", LaneType.Person, 0, actor: Chloe);
        Lane(RootMap, "C02", "Manager", LaneType.Person, 1);
        Lane(RootMap, "C03", "Ressources humaines", LaneType.Department, 2);
        Lane(RootMap, "C04", "Logiciel de paie", LaneType.System, 3);
        Step("E001", "C01", 0, "Besoin de congés", StepType.Start);
        // The entry stands above the decision and the correction left of it, a row lower: the flow « non » goes back under
        // the decision and the correction comes back to the entry without crossing any flow (3.7).
        Step("E002", "C01", placedAs36 ? 1 : 2, "Saisir la demande", datedAs: 1);
        Step("E003", "C02", 2, "Demande conforme ?", StepType.Decision);
        Step("E004", "C02", 3, "Valider la demande", assignee: Bruno);
        Step("E008", "C01", placedAs36 ? 3 : 1, "Corriger la demande", row: 1, datedAs: 3);
        Step("E006", "C04", 7, "Enregistrer dans la paie", automation: AutomationStatus.Automated);
        Step("E007", "C01", 8, "Congés posés", StepType.End);
        // The value of the steps for the customer (Makigami M1), with the value stream: each class once, the rework as waste.
        if (valueStream)
        {
            Change<Step>(Steps["E002"], step => step with { ValueClass = ValueClass.Necessary });
            Change<Step>(Steps["E004"], step => step with { ValueClass = ValueClass.ValueAdded });
            Change<Step>(Steps["E008"], step => step with { ValueClass = ValueClass.Waste });
        }
        Flow("E001", "E002");
        Flow("E002", "E003");
        var yes = Flow("E003", "E004", "oui");
        Flow("E003", "E008", "non");
        if (valueStream)
        {
            // The value stream (ADR 085): 40 requests a month enter, 90 % are accepted; the managers and the human resources
            // have their headcount.
            Change<Flow>(yes, flow => flow with { SharePercent = 90m });
            Change<Step>(Steps["E001"], step => step with { VolumeQuantity = 40m, VolumePeriod = VolumePeriod.Month });
            Change<Lane>(Lanes["C02"], lane => lane with { Headcount = 12 });
            Change<Lane>(Lanes["C03"], lane => lane with { Headcount = 3 });
        }
        Flow("E008", "E002");
        Flow("E006", "E007");
        records.Add(new StepRaci(Steps["E004"], Lanes["C03"], RaciRole.C, At(30), Bruno));
        records.Add(new StepRaci(Steps["E004"], Lanes["C01"], RaciRole.I, At(31), Bruno) { Version = 4, UpdatedAt = At(42), UpdatedBy = Alice });
        records.Add(new StepRaci(Steps["E004"], Lanes["C04"], RaciRole.S, At(32), Denis));
        records.Add(new StepRaci(Steps["E006"], Lanes["C03"], RaciRole.A, At(33), Bruno));
    }

    private void Detail()
    {
        DetailMap = Map(Steps["E002"], "Saisir la demande", Bruno, 25);
        Lane(DetailMap, "C05", "Salarié", LaneType.Person, 0, actor: Chloe, source: Lanes["C01"]);
        Step("E009", "C05", 0, "Début de saisie", StepType.Start);
        Step("E010", "C05", 1, "Remplir le formulaire");
        Step("E017", "C05", 2, "En même temps", StepType.Parallel);
        Step("E018", "C05", 3, "Joindre le justificatif");
        Step("E019", "C05", 3, "Prévenir l'équipe", row: 1, automation: AutomationStatus.InProgress);
        Step("E020", "C05", 4, "Fin des tâches simultanées", StepType.Parallel);
        Step("E021", "C05", 5, "Pièces à fournir ?", StepType.Inclusive);
        Step("E022", "C05", 6, "Attendre l'accusé de réception", StepType.Wait);
        Step("E023", "C05", 7, "Fin des pièces", StepType.Inclusive);
        Step("E011", "C05", 8, "Demande envoyée", StepType.End);
        Flow("E009", "E010");
        Flow("E010", "E017");
        Flow("E017", "E018");
        Flow("E017", "E019");
        Flow("E018", "E020");
        Flow("E019", "E020");
        Flow("E020", "E021");
        var proof = Flow("E021", "E022", "justificatif");
        var none = Flow("E021", "E023", "aucun");
        if (valueStream)
        {
            // The share of the cases on each output of the inclusive OR (F-110): three requests out of ten need a document.
            Change<Flow>(proof, flow => flow with { SharePercent = 30m });
            Change<Flow>(none, flow => flow with { SharePercent = 70m });
        }
        Flow("E022", "E023");
        Flow("E023", "E011");
    }

    /// <summary>
    /// The open frame on the root map: E012, the check of the balances, was dissolved; its steps E013 and E014 are in the
    /// flow, with the flows and the lane C06 the dissolution created; its remainder holds a document, a pain point and a sheet.
    /// </summary>
    private void Frame()
    {
        var batch = Id();
        records.Add(new DeletionBatch(batch, Project, null, At(60), Bruno, null, null));
        var dissolved = Step("E012", "C03", 4, "Contrôler les soldes", deletedAt: At(60), batch: batch);
        Lane(RootMap, "C06", "Comptabilité", LaneType.Department, 4);
        Step("E013", "C03", 4, "Lire le solde");
        Step("E014", "C06", 5, "Comparer à la demande");
        var detailLane = Id();
        var created = Flow("E013", "E014");
        var entry = Flow("E004", "E013");
        var exit = Flow("E014", "E006");
        var frame = Id();
        records.Add(new Dissolution(frame, RootMap, dissolved, batch, At(60), Bruno, null, null) { Version = 2, UpdatedAt = At(61), UpdatedBy = Bruno });
        records.Add(new DissolutionStep(frame, Steps["E013"], detailLane, 1, 0));
        records.Add(new DissolutionStep(frame, Steps["E014"], detailLane, 2, 0));
        foreach (var flow in new[] { created, entry, exit })
            records.Add(new DissolutionObject(frame, DissolutionObjectTypes.Flow, flow));
        records.Add(new DissolutionObject(frame, DissolutionObjectTypes.Lane, Lanes["C06"]));
        records.Add(new Document(Id(), dissolved, DocumentDirection.Output, T("Relevé des soldes"), null, null, null, false, Language, At(15), Bruno, null, null, 1)
        {
            Medium = valueStream ? DocumentMedium.File : null,
        });
        records.Add(new PainPoint(Id(), Project, dissolved, $"{Prefix}-I002", T("Soldes recalculés à la main"), Language, 2m, PainPointStatus.Reported,
            At(16), Bruno, null, null, 1));
        records.Add(new StepSheet(Id(), dissolved, SheetStatus.Draft, T("Gestionnaire RH"), null, null, valueStream ? Frequency.PerCase : null, null, null, Language, null,
            At(17), Bruno, null, null, 1));
    }

    private void Content()
    {
        var validated = Id();
        // The decision is taken at each case, a few minutes each time, so that a case holds ten minutes of work (lot 14, K6);
        // without the value stream, the frequency at each case does not exist yet (2.1) and the decision stays weekly.
        var decided = valueStream ? Frequency.PerCase : Frequency.Weekly;
        records.Add(new StepSheet(validated, Steps["E004"], SheetStatus.Validated, T("Manager direct"), T("Accorder ou refuser la demande"),
            T("Messagerie"), decided, 2m, T("Vérifier le planning de l'équipe avant de répondre.\nRépondre sous 48 h."), Language, null,
            At(70), Bruno, At(75), Alice, 5)
        {
            LeadTime = valueStream ? 1m : null,
            LeadTimeUnit = valueStream ? LeadTimeUnit.Day : null,
            // The shortest and the longest time of the decision around its two minutes, longer when the planning conflicts (Makigami M5).
            DurationMinMinutes = valueStream ? 1m : null,
            DurationMaxMinutes = valueStream ? 10m : null,
        });
        records.Add(new SheetOperation(Id(), validated, 1, T("Ouvrir la demande"), T("Messagerie"), OperationNature.Check));
        records.Add(new SheetOperation(Id(), validated, 2, T("Consulter le planning"), null, null));
        records.Add(new StepSheetVersion(Id(), validated, 2, SheetJson.Freeze(new SheetContent(null, T("Accorder ou refuser"), null, decided, 1.5m,
            [new ProcedureTask(T("Ouvrir la demande"), T("Messagerie"), OperationNature.Check)], null)
            {
                LeadTime = valueStream ? new LeadTime(2m, LeadTimeUnit.Hour) : null,
                DurationMinMinutes = valueStream ? 1m : null,
                DurationMaxMinutes = valueStream ? 5m : null,
            }),
            decided, 1.5m, Alice, At(74)) { LeadTime = valueStream ? 2m : null, LeadTimeUnit = valueStream ? LeadTimeUnit.Hour : null, SourceLanguage = Language });
        records.Add(new StepSheetVersion(Id(), validated, 1, $"{{\"fields\":{{}},\"procedure\":[{{\"text\":\"{T("Ouvrir")}\"}}],\"filled_count\":1}}",
            null, null, Denis, At(72)) { SourceLanguage = Language });
        var review = Id();
        records.Add(new StepSheet(review, Steps["E010"], SheetStatus.NeedsReview, null, T("Décrire la demande"), null, valueStream ? Frequency.PerCase : Frequency.Occasional, 2m, null,
            Language, T("Préciser le délai de prévenance"), At(76), Chloe, null, null, 2));
        records.Add(new SheetOperation(Id(), review, 1, T("Choisir les dates"), T("Formulaire"), OperationNature.ReEnter));
        var form = Id();
        records.Add(new Document(form, Steps["E002"], DocumentDirection.Output, T("Formulaire de demande"), T("https://exemple.invalid/formulaire"),
            LocationType.Url, null, true, Language, At(80), Chloe, At(81), Bruno, 2) { Medium = valueStream ? DocumentMedium.Software : null });
        records.Add(new Document(Id(), Steps["E010"], DocumentDirection.Input, T("Planning d'équipe"), T("\\\\partage-fictif\\planning.xlsx"),
            LocationType.Path, 2.0m, false, Language, At(80), Chloe, null, null, 1) { Medium = valueStream ? DocumentMedium.Spreadsheet : null });
        if (valueStream)
        {
            // The manager receives the form on the software and answers by email: a break of medium (Makigami M3).
            records.Add(new Document(Id(), Steps["E004"], DocumentDirection.Output, T("Avis du manager"), null, null, null, false, Language, At(80), Bruno, null, null, 1)
            {
                Medium = DocumentMedium.Email,
            });
            records.Add(new Document(Id(), Steps["E003"], DocumentDirection.Input, T("Grille des congés"), null, null, null, false, Language, At(80), Alice, null, null, 1)
            {
                Medium = DocumentMedium.Other,
            });
        }
        var relances = Id();
        records.Add(new PainPoint(relances, Project, Steps["E004"], $"{Prefix}-I001", T("Relances multiples du manager"), Language, 3.50m, PainPointStatus.Scored,
            At(82), Chloe, At(83), Alice, 2)
        {
            // Its action plan (Makigami M7): an owner who is not a member, a day without time.
            Action = valueStream ? T("Rappel automatique au bout de 48 h") : null,
            Owner = valueStream ? T("Service RH") : null,
            DueDate = valueStream ? new DateOnly(2026, 12, 15) : null,
        });
        records.Add(new PainPointStatusChange(Id(), relances, PainPointStatus.Reported, PainPointStatus.Scored, T("Chiffré en atelier"), Alice, At(83)));
        records.Add(new PainPointStatusChange(Id(), relances, null, PainPointStatus.Reported, null, Chloe, At(82)));
        records.Add(new PainPoint(Id(), Project, null, $"{Prefix}-I003", T("Aucun outil unique pour les absences"), Language, null, PainPointStatus.UnderReview,
            At(84), Denis, null, null, 1));
        records.Add(new DocumentUse(form, Steps["E004"], 4m, 80, relances, At(85), Bruno, At(86), Bruno) { Version = 2 });
        records.Add(new DocumentUse(form, Steps["E003"], null, null, null, At(85), Bruno, null, null));
        if (valueStream)
            StreamSheets();
    }

    /// <summary>
    /// The sheets that give each other task and the decision their duration, at each case, a lead time to those that receive
    /// the case from other hands and to the wait (F-110, with the value stream only): validated, each with its version, so
    /// that the lead time, the work and the share of the value added of the sample are known, in its photo and in the
    /// Analysis panel (with the shares of the inclusive OR and a frequency at each case for the form).
    /// </summary>
    private void StreamSheets()
    {
        void Sheet(string step, string purpose, decimal? minutes, LeadTime? lead, int minute)
        {
            var id = Id();
            records.Add(new StepSheet(id, Steps[step], SheetStatus.Validated, null, T(purpose), null, Frequency.PerCase, minutes, null, Language, null,
                At(minute), Bruno, null, null, 2) { LeadTime = lead?.Value, LeadTimeUnit = lead?.Unit });
            var content = new SheetContent(null, T(purpose), null, Frequency.PerCase, minutes, [], null) { LeadTime = lead };
            records.Add(new StepSheetVersion(Id(), id, 1, SheetJson.Freeze(content), Frequency.PerCase, minutes, Alice, At(minute))
            {
                LeadTime = lead?.Value,
                LeadTimeUnit = lead?.Unit,
                SourceLanguage = Language,
            });
        }
        Sheet("E008", "Reprendre la demande refusée", 5m, new LeadTime(1m, LeadTimeUnit.Day), 77);
        Sheet("E013", "Consulter le solde du salarié", 1m, new LeadTime(4m, LeadTimeUnit.Hour), 77);
        Sheet("E014", "Rapprocher le solde et la demande", 1m, new LeadTime(1m, LeadTimeUnit.Day), 78);
        Sheet("E006", "Intégrer les congés dans la paie", 1m, new LeadTime(1m, LeadTimeUnit.Day), 78);
        Sheet("E018", "Scanner le justificatif", 1m, null, 79);
        Sheet("E019", "Informer l'équipe des dates", 1m, null, 79);
        // The decision has its duration; the wait has only its lead time, it holds no work.
        Sheet("E003", "Vérifier que la demande est complète", 1m, null, 80);
        Sheet("E022", "Attendre l'accusé de réception du portail", null, new LeadTime(4m, LeadTimeUnit.Hour), 80);
        // The headcount of the other lanes of people, so that the workload of the sample is complete: 120 employees, 2 controllers.
        foreach (var (lane, headcount) in new[] { ("C01", 120), ("C05", 120), ("C06", 2) })
            Change<Lane>(Lanes[lane], item => item with { Headcount = headcount });
    }

    /// <summary>
    /// The translations into the other language, a few manual, the others automatic: every live text, so that the sample
    /// shows translated under an interface in that language (ADR 083, half of the texts at least).
    /// </summary>
    private void Translations()
    {
        var language = second.Language;
        void Add(TranslationObject type, Guid id, TranslationField field, string french, TranslationSource source, Guid? author) =>
            records.Add(new Translation(type, id, field, language, Other(french), source, At(90), author));
        Add(TranslationObject.Project, Project, TranslationField.Name, "Demande de congés", TranslationSource.Manual, Alice);
        Add(TranslationObject.Map, RootMap, TranslationField.Name, "Demande de congés", TranslationSource.Auto, null);
        Add(TranslationObject.Map, DetailMap, TranslationField.Name, "Saisir la demande", TranslationSource.Auto, null);
        Add(TranslationObject.Lane, Lanes["C01"], TranslationField.Name, "Salarié", TranslationSource.Manual, Bruno);
        Add(TranslationObject.Step, Steps["E002"], TranslationField.Label, "Saisir la demande", TranslationSource.Auto, null);
        Add(TranslationObject.Step, Steps["E012"], TranslationField.Label, "Contrôler les soldes", TranslationSource.Manual, Bruno);
        Guid FlowLabelled(string french) => records.OfType<Flow>().Single(flow => flow.Label == T(french)).Id;
        Add(TranslationObject.Flow, FlowLabelled("oui"), TranslationField.Label, "oui", TranslationSource.Manual, Bruno);
        Add(TranslationObject.Map, EmptySubMap, TranslationField.Name, "Valider la demande", TranslationSource.Auto, null);
        foreach (var (lane, name) in new[] { ("C02", "Manager"), ("C03", "Ressources humaines"), ("C04", "Logiciel de paie"), ("C05", "Salarié"), ("C06", "Comptabilité") })
            Add(TranslationObject.Lane, Lanes[lane], TranslationField.Name, name, TranslationSource.Auto, null);
        foreach (var (step, label) in new[]
        {
            ("E001", "Besoin de congés"), ("E003", "Demande conforme ?"), ("E004", "Valider la demande"), ("E008", "Corriger la demande"),
            ("E006", "Enregistrer dans la paie"), ("E007", "Congés posés"), ("E013", "Lire le solde"), ("E014", "Comparer à la demande"),
            ("E009", "Début de saisie"), ("E010", "Remplir le formulaire"), ("E017", "En même temps"), ("E018", "Joindre le justificatif"),
            ("E019", "Prévenir l'équipe"), ("E020", "Fin des tâches simultanées"), ("E021", "Pièces à fournir ?"), ("E022", "Attendre l'accusé de réception"),
            ("E023", "Fin des pièces"), ("E011", "Demande envoyée"),
        })
            Add(TranslationObject.Step, Steps[step], TranslationField.Label, label, TranslationSource.Auto, null);
        foreach (var label in new[] { "non", "justificatif", "aucun" })
            Add(TranslationObject.Flow, FlowLabelled(label), TranslationField.Label, label, TranslationSource.Auto, null);
        if (valueStream)
        {
            Add(TranslationObject.Summary, RootMap, TranslationField.Label, RootSummary, TranslationSource.Auto, null);
            Add(TranslationObject.Summary, DetailMap, TranslationField.Label, DetailSummary, TranslationSource.Manual, Bruno);
        }
    }

    /// <summary>
    /// The summaries of the root map and of the detail of « Saisir la demande » (format 2.3, plan 3.1, lot R): one written by
    /// the AI and kept, one by hand, both describing their map as it is; none for a package before the summaries.
    /// </summary>
    private void Summaries()
    {
        if (!valueStream)
            return;
        var workspace = new ProjectWorkspace(Project, records);
        void Add(Guid map, string french, SummaryOrigin origin, Guid author, int minute) =>
            records.Add(new MapSummary(Id(), map, T(french), Language, origin, null, MapFingerprint.Of(workspace, map), At(minute), author, null, null, 1));
        Add(RootMap, RootSummary, SummaryOrigin.Ai, Alice, 95);
        Add(DetailMap, DetailSummary, SummaryOrigin.Manual, Bruno, 96);
    }

    /// <summary>
    /// A photo of the indicators taken before the workshop (format 2.3, Makigami M8, ADR 095, F-110): computed by the core on
    /// the project as it is, as its facilitator sees it, never written by hand, so that the comparison with now starts at
    /// zero and a change of the computation shows in the shipped samples; none for a package before 2.3.
    /// </summary>
    private void Photos()
    {
        if (!valueStream)
            return;
        var indicators = StreamFacts.IndicatorsOf(new ProjectWorkspace(Project, records), MemberRole.Facilitator, Alice);
        records.Add(indicators.On(new StreamSnapshot(Id(), Project, T(PhotoLabel), SnapshotOrigin.Photo, At(99), Alice, null, null, 1)));
    }

    private const string PhotoLabel = "Avant l'atelier";

    private const string RootSummary = "Le salarié saisit sa demande de congés, le manager la valide si elle est conforme, sinon le salarié la corrige ; la paie enregistre les congés posés.";

    private const string DetailSummary = "Le salarié remplit le formulaire, joint le justificatif et prévient son équipe en même temps, puis envoie sa demande.";

    /// <summary>What the package leaves out: a deleted lane, a deleted step and what hangs on it, a closed frame, the log.</summary>
    private void Trash()
    {
        var batch = Id();
        records.Add(new DeletionBatch(batch, Project, Id(), At(95), Alice, null, null));
        Lane(RootMap, "C07", "Prestataire", LaneType.Department, 5, deletedAt: At(95), batch: batch);
        // Under the step it leaves, so that its flow, live in the milestone of the sample, goes straight down and crosses none (3.7).
        var deleted = Step("E015", "C07", placedAs36 ? 6 : 3, "Archiver le papier", deletedAt: At(95), batch: batch, datedAs: 6);
        records.Add(new Flow(Id(), RootMap, Steps["E004"], deleted, T("archive"), At(20), Bruno, null, null, At(95), batch, 1));
        records.Add(new StepSheet(Id(), deleted, SheetStatus.Draft, T("Archiviste"), null, null, null, null, null, Language, null, At(18), Bruno, null, null, 1));
        records.Add(new Document(Id(), deleted, DocumentDirection.Output, T("Bordereau d'archive"), null, null, null, false, Language, At(19), Bruno, null, null, 1)
        {
            Medium = valueStream ? DocumentMedium.Paper : null,
        });
        records.Add(new PainPoint(Id(), Project, deleted, $"{Prefix}-I004", T("Papier égaré"), Language, null, PainPointStatus.Dropped, At(19), Bruno, null, null, 1)
        {
            // Its action plan, which its step went to the trash with: the summary sheet reads it in the milestone of the sample (3.6, lot 6), where the step still lives.
            Action = valueStream ? T("Supprimer l'archivage papier") : null,
            Owner = valueStream ? T("Service RH") : null,
            DueDate = valueStream ? new DateOnly(2026, 10, 15) : null,
        });
        records.Add(new Translation(TranslationObject.Step, deleted, TranslationField.Label, second.Language, Other("Archiver le papier"), TranslationSource.Manual, At(90), Bruno));
        records.Add(new StepRaci(Steps["E004"], Lanes["C07"], RaciRole.C, At(34), Bruno));
        var closedBatch = Id();
        records.Add(new DeletionBatch(closedBatch, Project, null, At(96), Bruno, null, null));
        var closedStep = Step("E016", "C05", 3, "Joindre un justificatif", deletedAt: At(96), batch: closedBatch);
        records.Add(new Dissolution(Id(), DetailMap, closedStep, closedBatch, At(96), Bruno, At(97), Bruno));
        records.Add(new OperationLogEntry(Id(), Project, RootMap, Bruno, "step.create", 1, "{}", "{}", "{}", At(98), null, null));
    }
}
