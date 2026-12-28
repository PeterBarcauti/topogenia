// SampleProjectJapanese.cs
// The Japanese of every text of the fictional project of the samples: the sample written in Japanese (samples/kyuka).

namespace Topogenia.Interchange.Tests.Support;

/// <summary>
/// Each French text of <see cref="SampleProject"/> and its Japanese, written by the tools of the pieces from the controlled piece.
/// </summary>
public static class SampleProjectJapanese
{
    internal static readonly Dictionary<string, string> Texts = new(StringComparer.Ordinal)
    {
        // The project, its maps, its lanes.
        ["Demande de congés"] = "休暇申請",
        ["Du besoin du salarié à l'enregistrement en paie."] = "従業員が休暇を必要としてから、給与システムに登録されるまでの流れです。",
        ["\\\\partage-fictif\\conges"] = "\\\\fictitious-share\\leave",
        ["Équipe RH"] = "人事チーム",
        ["congé payé = paid leave\nsolde de congés = leave balance"] = "有給休暇 = paid leave\n休暇残日数 = leave balance",
        ["Salarié"] = "従業員",
        ["Manager"] = "上長",
        ["Ressources humaines"] = "人事",
        ["Logiciel de paie"] = "給与システム",
        ["Comptabilité"] = "経理",
        ["Prestataire"] = "委託先",
        // The steps.
        ["Besoin de congés"] = "休暇が必要",
        ["Saisir la demande"] = "申請を入力",
        // The summaries of the maps (plan 3.1, lot R).
        ["Le salarié saisit sa demande de congés, le manager la valide si elle est conforme, sinon le salarié la corrige ; la paie enregistre les congés posés."] = "従業員が休暇申請を入力し、規定どおりであれば上長が承認し、そうでなければ従業員が修正します。確定した休暇は給与システムに登録されます。",
        ["Le salarié remplit le formulaire, joint le justificatif et prévient son équipe en même temps, puis envoie sa demande."] = "従業員はフォームに記入し、証明書の添付とチームへの連絡を同時に行ってから、申請を送信します。",
        ["Demande conforme ?"] = "申請は規定どおりか？",
        ["Valider la demande"] = "申請を承認",
        ["Corriger la demande"] = "申請を修正",
        ["Enregistrer dans la paie"] = "給与システムに登録",
        ["Congés posés"] = "休暇確定",
        ["Début de saisie"] = "入力開始",
        ["Remplir le formulaire"] = "フォームに記入",
        ["En même temps"] = "同時進行",
        ["Joindre le justificatif"] = "証明書を添付",
        ["Prévenir l'équipe"] = "チームに連絡",
        ["Fin des tâches simultanées"] = "同時進行の終了",
        ["Pièces à fournir ?"] = "提出が必要な文書は？",
        ["Attendre l'accusé de réception"] = "受領通知待ち",
        ["Fin des pièces"] = "文書提出の終了",
        ["Demande envoyée"] = "申請送信済み",
        ["Contrôler les soldes"] = "残日数を確認",
        ["Lire le solde"] = "残日数を参照",
        ["Comparer à la demande"] = "申請と比較",
        ["Archiver le papier"] = "紙の原本を保管",
        ["Joindre un justificatif"] = "証明となる文書を添付",
        // The labels of the flows.
        ["oui"] = "はい",
        ["non"] = "いいえ",
        ["justificatif"] = "証明書",
        ["aucun"] = "なし",
        ["archive"] = "保管",
        // The sheets, their operations and their versions.
        ["Gestionnaire RH"] = "人事担当",
        ["Manager direct"] = "直属の上長",
        ["Accorder ou refuser la demande"] = "申請を承認または却下",
        ["Messagerie"] = "メール",
        ["Vérifier le planning de l'équipe avant de répondre.\nRépondre sous 48 h."] = "回答する前に、チーム予定表を確認してください。\n48 時間以内に回答してください。",
        ["Ouvrir la demande"] = "申請を開く",
        ["Consulter le planning"] = "予定表を確認する",
        ["Accorder ou refuser"] = "承認または却下",
        ["Ouvrir"] = "開く",
        ["Décrire la demande"] = "申請内容を記述",
        ["Préciser le délai de prévenance"] = "事前申請の期限を明記してください。",
        ["Choisir les dates"] = "日程を選ぶ",
        ["Formulaire"] = "フォーム",
        ["Archiviste"] = "文書保管担当",
        // The documents.
        ["Relevé des soldes"] = "残日数一覧",
        ["Formulaire de demande"] = "申請フォーム",
        ["Avis du manager"] = "上長の意見",
        ["Grille des congés"] = "休暇管理表",
        ["https://exemple.invalid/formulaire"] = "https://example.invalid/form",
        ["Planning d'équipe"] = "チーム予定表",
        ["\\\\partage-fictif\\planning.xlsx"] = "\\\\fictitious-share\\schedule.xlsx",
        ["Bordereau d'archive"] = "保管依頼票",
        // The pain points and their history.
        ["Soldes recalculés à la main"] = "残日数を手作業で再計算",
        ["Relances multiples du manager"] = "上長への度重なる催促",
        ["Rappel automatique au bout de 48 h"] = "48 時間後に自動リマインド",
        ["Service RH"] = "人事部",
        ["Chiffré en atelier"] = "ワークショップで試算",
        ["Aucun outil unique pour les absences"] = "休暇と欠勤の一元管理ツールなし",
        ["Papier égaré"] = "原本の紛失",
        ["Supprimer l'archivage papier"] = "紙の原本保管を廃止",
    };

    /// <summary>The texts added with Makigami (F-110): the photo of the indicators and the sheets that give each task its duration.</summary>
    internal static readonly Dictionary<string, string> Makigami = new(StringComparer.Ordinal)
    {
        ["Avant l'atelier"] = "ワークショップ前",
        ["Reprendre la demande refusée"] = "差し戻された申請を手直し",
        ["Consulter le solde du salarié"] = "従業員の残日数を照会",
        ["Rapprocher le solde et la demande"] = "残日数と申請を突き合わせ",
        ["Intégrer les congés dans la paie"] = "休暇を給与計算に反映",
        ["Scanner le justificatif"] = "証明書をスキャン",
        ["Informer l'équipe des dates"] = "チームに休暇の日程を連絡",
        ["Vérifier que la demande est complète"] = "申請に記入漏れがないか確認",
        ["Attendre l'accusé de réception du portail"] = "ポータルの受領通知待ち",
    };

    /// <summary>The Japanese of a French text of the sample.</summary>
    public static string Of(string french) =>
        Texts.TryGetValue(french, out var japanese) || Makigami.TryGetValue(french, out japanese)
            ? japanese
            : throw new KeyNotFoundException($"The sample has no Japanese for « {french} ».");
}
