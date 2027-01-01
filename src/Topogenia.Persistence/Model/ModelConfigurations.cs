// ModelConfigurations.cs
// The list of the configurations of the model, one per record of the domain (the rule set and the rules of a project included) plus the history of the schema, the settings of the assistant, the comments of presentation of the steps and of the flows, the voices of the projects, the frozen contents of the milestones, the contents of the attachments and their thumbnails.

using Microsoft.EntityFrameworkCore;

namespace Topogenia.Persistence.Model;

/// <summary>
/// Applies the configuration of every table (`docs/modele-donnees.md`), in the order of the 1.x schema, then the converter
/// of the texts (ADR 038).
/// </summary>
public static class ModelConfigurations
{
    public static void Apply(ModelBuilder modelBuilder)
    {
        ArgumentNullException.ThrowIfNull(modelBuilder);
        modelBuilder.ApplyConfiguration(new AppUserConfiguration());
        modelBuilder.ApplyConfiguration(new ProjectConfiguration());
        modelBuilder.ApplyConfiguration(new ProjectCounterConfiguration());
        modelBuilder.ApplyConfiguration(new ProjectMemberConfiguration());
        modelBuilder.ApplyConfiguration(new DeletionBatchConfiguration());
        modelBuilder.ApplyConfiguration(new ProcessMapConfiguration());
        modelBuilder.ApplyConfiguration(new LaneConfiguration());
        modelBuilder.ApplyConfiguration(new StepConfiguration());
        modelBuilder.ApplyConfiguration(new FlowConfiguration());
        modelBuilder.ApplyConfiguration(new StepRaciConfiguration());
        modelBuilder.ApplyConfiguration(new StepSheetConfiguration());
        modelBuilder.ApplyConfiguration(new SheetOperationConfiguration());
        modelBuilder.ApplyConfiguration(new StepSheetVersionConfiguration());
        modelBuilder.ApplyConfiguration(new StepSheetVersionTranslationConfiguration());
        modelBuilder.ApplyConfiguration(new ProjectToolConfiguration());
        modelBuilder.ApplyConfiguration(new DocumentConfiguration());
        modelBuilder.ApplyConfiguration(new PainPointConfiguration());
        modelBuilder.ApplyConfiguration(new PainPointStatusChangeConfiguration());
        modelBuilder.ApplyConfiguration(new DocumentUseConfiguration());
        modelBuilder.ApplyConfiguration(new TranslationConfiguration());
        modelBuilder.ApplyConfiguration(new MapSummaryConfiguration());
        modelBuilder.ApplyConfiguration(new StreamSnapshotConfiguration());
        modelBuilder.ApplyConfiguration(new RuleSetConfiguration());
        modelBuilder.ApplyConfiguration(new RuleConfiguration());
        modelBuilder.ApplyConfiguration(new DissolutionConfiguration());
        modelBuilder.ApplyConfiguration(new DissolutionStepConfiguration());
        modelBuilder.ApplyConfiguration(new DissolutionObjectConfiguration());
        modelBuilder.ApplyConfiguration(new OperationLogEntryConfiguration());
        modelBuilder.ApplyConfiguration(new AuditEventConfiguration());
        modelBuilder.ApplyConfiguration(new SchemaHistoryEntryConfiguration());
        modelBuilder.ApplyConfiguration(new AssistantSettingsConfiguration());
        modelBuilder.ApplyConfiguration(new PresentationCommentConfiguration());
        modelBuilder.ApplyConfiguration(new FlowPresentationCommentConfiguration());
        modelBuilder.ApplyConfiguration(new PresentationVoiceConfiguration());
        modelBuilder.ApplyConfiguration(new MilestoneConfiguration());
        modelBuilder.ApplyConfiguration(new MilestoneDocumentConfiguration());
        modelBuilder.ApplyConfiguration(new MapNoteConfiguration());
        modelBuilder.ApplyConfiguration(new MapAttachmentConfiguration());
        modelBuilder.ApplyConfiguration(new MilestoneAttachmentConfiguration());
        modelBuilder.ApplyConfiguration(new AttachmentContentConfiguration());
        modelBuilder.ApplyConfiguration(new AttachmentThumbnailConfiguration());
        StoredTexts.Apply(modelBuilder);
    }
}
