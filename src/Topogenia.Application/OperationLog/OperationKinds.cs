// OperationKinds.cs
// The kinds of the logged operations: the codes of the 1.x `historique.action.*`, written once (spec 4.6, S-4.6-02).

namespace Topogenia.Application.OperationLog;

/// <summary>
/// The `kind` of an entry of the operation log: the same codes as the 1.x `historique.action.*`
/// (`web/src/i18n/fr.json`, `action`), so that the interface names the operation undone or redone (the message
/// "undone: {action}", annex B 2.6). They are data, not identifiers of the code: they stay in French as the 1.x wrote them.
/// </summary>
public static class OperationKinds
{
    public const string InsertStep = "inserer";
    public const string DeleteDetail = "supprimer_detail";
    public const string CreateStep = "creer_etape";
    public const string UpdateStep = "modifier_etape";
    public const string Move = "deplacer";
    public const string Delete = "supprimer";
    public const string CreateFlow = "creer_lien";
    public const string UpdateFlow = "modifier_lien";
    public const string Command = "commande";
    public const string CreateLane = "creer_couloir";
    public const string UpdateLane = "modifier_couloir";
    public const string LaneOrder = "ordre_couloirs";
    public const string Detail = "detailler";
    public const string Raci = "raci";
    public const string Paste = "coller";
    public const string MoveBlock = "deplacer_bloc";
    public const string Group = "regrouper";
    public const string Align = "aligner";
    public const string Dissolve = "remonter";
    public const string Assign = "affecter";
    public const string FinishDissolution = "terminer_remontee";

    /// <summary>New in 2.0, without a 1.x code: a flow reversed (AR-155), written in French as the others.</summary>
    public const string ReverseFlow = "inverser_lien";

    /// <summary>New in 3.0: a proposal of the assistant applied to a map (ADR 079), one operation undone by one undo.</summary>
    public const string Proposal = "proposition_ia";

    /// <summary>New in 3.1: the route a user chooses for a flow, its sides and its passage (ADR 091), one gesture undone by one undo.</summary>
    public const string RouteFlow = "tracer_lien";

    /// <summary>New in 3.1: the drawing given back to several flows at once, their sides and passages left to it (plan 3.1, L2 C), one operation undone by one undo.</summary>
    public const string ResetRoutes = "retracer_liens";

    /// <summary>New in 3.1: empty rows inserted into a lane, what was under them gone down (lot G, ADR 096), one gesture undone by one undo.</summary>
    public const string InsertRows = "inserer_rangees";

    /// <summary>New in 3.1: an empty row taken out of a lane, what was under it gone up (lot G, ADR 096), one gesture undone by one undo.</summary>
    public const string RemoveRow = "retirer_rangee";

    /// <summary>New in 3.3: a `.pmap` file copied as the detail of a step, new or replaced (F-208), one operation undone by one undo.</summary>
    public const string InsertFile = "inserer_fichier";

    /// <summary>New in 3.7 (lot B): the detail of a step filled from the answer read on a photo of a whiteboard, its photos joined, one operation undone by one undo.</summary>
    public const string DetailFromPhoto = "detailler_photo";

    /// <summary>New in 3.5: one end of a flow moved to another step of its map, its route left to the drawing (ADR 119), one gesture undone by one undo.</summary>
    public const string ReconnectFlow = "changer_extremite_lien";

    /// <summary>New in 3.6 (lot 13, cadrage 3.6): a note of a map created by the facilitator; the gestures of a contributor on his notes are not logged.</summary>
    public const string CreateNote = "creer_note";

    /// <summary>New in 3.6: the text of a note changed, with what the same request changed of its place.</summary>
    public const string UpdateNote = "modifier_note";

    /// <summary>New in 3.6: a note moved away from its object, or given another anchor.</summary>
    public const string MoveNote = "deplacer_note";

    /// <summary>New in 3.6: a note put at another rank among the notes of its anchor.</summary>
    public const string RankNote = "ordonner_notes";

    /// <summary>New in 3.6: a note put in the trash.</summary>
    public const string DeleteNote = "supprimer_note";

    /// <summary>New in 3.6 (task 13.11): a note filed into the sheet of its step, one gesture on the note and the sheet undone by one undo.</summary>
    public const string FileNote = "ranger_note";

    /// <summary>New in 3.6 (cadrage 2.9): the mark "to check" taken off one element, or off a whole map at once.</summary>
    public const string ClearReview = "lever_marque";

    /// <summary>New in 3.6 (cadrage 2.10): an image attached to a map.</summary>
    public const string Attach = "joindre_image";

    /// <summary>New in 3.6: an image of a map put in the trash.</summary>
    public const string RemoveAttachment = "retirer_image";

    /// <summary>New in 3.6: an image of a map replaced by another file, one gesture undone by one undo.</summary>
    public const string ReplaceAttachment = "remplacer_image";

    /// <summary>New in 3.7 (lot A, cadrage C7): an image linked to a step, with or without a document of it, moved to another one, or unlinked.</summary>
    public const string LinkAttachment = "lier_image";

    /// <summary>New in 3.7 (lot A, cadrage C7): an image shown under another step as well, a new header on the content already kept.</summary>
    public const string AttachAlso = "associer_image";
}
