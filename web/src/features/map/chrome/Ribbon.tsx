// Ribbon.tsx
// The ribbon of the map: named zones of icon buttons drawn from the commands, folded to a thin line by its button or Ctrl+F1 (annex B 2.1, spec 9.5, AR-90); at its right margin, « Présenter » and the assistant (ADR 097).

import { PanelTopClose, PanelTopOpen, Presentation, Sparkles } from 'lucide-react';
import { useStore } from 'zustand';
import { useTranslation } from 'react-i18next';
import { aside } from '../../../shared/i18n/assembly.ts';
import { Icon } from '../../../shared/ui/Icon.tsx';
import { Toolbar } from '../../../shared/ui/Toolbar.tsx';
import { useShortcutLabel } from '../../../shared/ui/useShortcutLabel.ts';
import { bpmnView } from '../bpmn/bpmnState.ts';
import { ribbonGroups } from '../state/commands/mapCommands.ts';
import { runMapCommand, useCommandContext, useEditor, useMapState } from '../state/EditorContext.tsx';
import { PhotoButton } from './PhotoButton.tsx';

/** The button that folds or unfolds the ribbon, its name and its shortcut in its tooltip (AR-90). */
function FoldButton({ folded }: { folded: boolean }) {
  const { t } = useTranslation();
  const shortcut = useShortcutLabel();
  const editor = useEditor();
  const name = t(folded ? 'ribbon.unfold' : 'ribbon.fold');
  return (
    <button type="button" className="ribbon-fold" aria-label={name} title={aside(name, shortcut('Ctrl+F1'), t)} aria-expanded={!folded} data-testid="ribbon-fold"
      onClick={() => {
        runMapCommand(editor, 'ribbon');
      }}>
      <Icon icon={folded ? PanelTopOpen : PanelTopClose} size={16} />
    </button>
  );
}

/**
 * The button of the assistant at the right margin of the ribbon, folded or not (spec 3.0 section 3.4): it opens and closes
 * the panel, as Ctrl+I; a reader sees it too, for the questions and the analyses.
 */
function AssistantButton() {
  const { t } = useTranslation();
  const shortcut = useShortcutLabel();
  const editor = useEditor();
  const open = useStore(editor.assistant, (state) => state.open);
  const name = t('assistant.panel.name');
  return (
    <button type="button" className={`ribbon-assistant${open ? ' is-open' : ''}`} aria-pressed={open} data-testid="ribbon-assistant"
      title={aside(name, shortcut('Ctrl+I'), t)} aria-label={name}
      onClick={() => {
        runMapCommand(editor, 'assistant');
      }}>
      <Icon icon={Sparkles} size={17} />
    </button>
  );
}

/**
 * « Présenter » at the right margin of the ribbon, folded or not, for a reader too, as PowerPoint puts it at the top right
 * (ADR 097): an icon as every button of the ribbon (B-2.1-12), the presentation from the start as F5, from the step chosen
 * as Shift+F5; nothing to present on a map without steps.
 */
function PresentButton() {
  const { t } = useTranslation();
  const shortcut = useShortcutLabel();
  const editor = useEditor();
  const empty = useMapState((state) => (state.map?.steps.length ?? 0) === 0);
  const name = t('presenter.present');
  const help = t('presenter.present_help', { start: shortcut('F5'), from: shortcut('Shift+F5') });
  return (
    <button type="button" className="ribbon-present" title={help} aria-label={name} disabled={empty} data-testid="ribbon-present"
      onClick={() => {
        runMapCommand(editor, 'present');
      }}>
      <Icon icon={Presentation} size={16} />
    </button>
  );
}

export function Ribbon() {
  const editor = useEditor();
  const context = useCommandContext();
  const bpmn = useStore(bpmnView, (state) => state.open);
  if (context === null) return null;
  if (context.preferences.ribbonCollapsed)
    return (
      <div className="ribbon-folded" data-testid="ribbon-folded">
        <PresentButton />
        <AssistantButton />
        <FoldButton folded />
      </div>
    );
  return (
    <Toolbar label="ribbon.name" testId="ribbon" groups={ribbonGroups(context, bpmn)} end={<><PhotoButton /><PresentButton /><AssistantButton /><FoldButton folded={false} /></>}
      onRun={(id) => {
        runMapCommand(editor, id);
      }} />
  );
}
