// PresenterRules.tsx
// Inset of the rules cited by the currently presented step on the presentation stage (lot 8, P-regles2, contrat-api-A.md, 4.01 to 4.03): reads the project rule set via `readRules` (`features/rules/rulesApi.ts`), shows role-filtered pills, reuses `RuleDefinition` (`RuleAddress`) from `features/rules/` to unfold one plain-text `pre-wrap` definition at a time, and folds on Escape via the stage's single keyboard handler (`usePresenterKeys`).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useStore } from 'zustand';
import type { Translate } from '../../../shared/i18n/i18n.ts';
import { Icon } from '../../../shared/ui/Icon.tsx';
import type { RulesView } from '../../rules/model/rulesTypes.ts';
import { RuleDefinition } from '../../rules/RuleDefinition.tsx';
import { readRules } from '../../rules/rulesApi.ts';
import type { MapEditor } from '../state/editor.ts';
import { useEscapeHeld } from './escapeKey.ts';
import { citedRulesForStep, type CitedPresenterRule } from './presenterRules.ts';
import type { Presentation } from './usePresentation.ts';
import { stepDocument } from './stepDocument.ts';

function pillAccessibleName(item: CitedPresenterRule, t: Translate): string {
  const status = item.kind === 'unknown'
    ? t('presenter.rules.status_unknown')
    : t(`rules.status.${item.rule.status}`);
  return t('presenter.rules.pill_aria', { id: item.id, status });
}

function useLoadedRules(projectId: string, language: string, disabled: boolean): RulesView | null {
  const [loaded, setLoaded] = useState<{ key: string; view: RulesView } | null>(null);
  const requestKey = `${projectId}:${language}`;
  useEffect(() => {
    if (disabled) return undefined;
    const control = new AbortController();
    readRules(projectId, language, control.signal).then((view) => {
      if (!control.signal.aborted) setLoaded({ key: requestKey, view });
    }, () => undefined);
    return () => {
      control.abort();
    };
  }, [projectId, language, requestKey, disabled]);
  if (disabled || loaded === null || loaded.key !== requestKey) return null;
  return loaded.view;
}

function OpenRulePopover({
  item,
  t,
  language,
  onClose,
}: {
  item: CitedPresenterRule;
  t: Translate;
  language: string;
  onClose: (ruleId: string) => void;
}) {
  useEscapeHeld();
  return (
    <div className="presenter-rule-card" data-testid="presenter-rule-definition">
      <div className="presenter-rule-card-bar">
        {item.kind === 'unknown' && (
          <>
            <strong className="presenter-rule-id">{item.id}</strong>
            <span className="presenter-rule-badge is-unknown">{t('presenter.rules.status_unknown')}</span>
          </>
        )}
        <button type="button" className="presenter-rule-close" aria-label={t('presenter.rules.close')} data-testid="presenter-rule-close"
          onClick={() => { onClose(item.id); }}>
          <Icon icon={X} size={14} />
        </button>
      </div>
      {item.kind === 'unknown' ? (
        <p className="presenter-rule-unknown-note">{t('presenter.rules.unknown_help')}</p>
      ) : (
        <RuleDefinition rule={item.rule} shown={{ t, language }} />
      )}
    </div>
  );
}

export function PresenterRules({
  editor,
  presentation,
  rootProjectId,
}: {
  editor: MapEditor;
  presentation: Presentation;
  rootProjectId: string;
}) {
  const beforeAfter = presentation.beforeAfter;
  const onPastSide = beforeAfter?.active === true && beforeAfter.side === 'before';
  const matchByCode = beforeAfter?.active === true;
  const rulesView = useLoadedRules(rootProjectId, presentation.language, onPastSide);
  const sceneIndex = useStore(editor.presenter, (state) => state.player.scene);
  const boxRef = useRef<HTMLDivElement>(null);
  // The document of the step, open, covers the rules: they leave the walk of Tab and the pointer meanwhile (3.7, lot A).
  const covered = useStore(stepDocument, (state) => state.shown !== null);
  const [opened, setOpened] = useState<{ stepKey: string; ruleId: string } | null>(null);

  const scene = presentation.scenes[sceneIndex];
  const stepId = scene?.kind === 'step' ? presentation.tour.stops[scene.stop]?.stepId ?? null : null;
  const presentedStep = useMemo(
    () => (stepId === null ? null : presentation.map.steps.find((candidate) => candidate.id === stepId) ?? null),
    [presentation.map.steps, stepId],
  );
  const stepKey = `${presentation.map.id}:${presentedStep?.id ?? ''}`;
  const cited = useMemo(() => citedRulesForStep(rulesView, presentedStep, matchByCode), [rulesView, presentedStep, matchByCode]);
  const openRuleId = opened !== null && opened.stepKey === stepKey ? opened.ruleId : null;
  const openItem = useMemo(() => cited.find((item) => item.id === openRuleId) ?? null, [cited, openRuleId]);

  const foldAndRestore = useCallback((ruleId: string) => {
    setOpened(null);
    const pills = boxRef.current?.querySelectorAll<HTMLButtonElement>('[data-rule-pill]');
    const match = pills === undefined ? undefined : [...pills].find((btn) => btn.getAttribute('data-rule-pill') === ruleId);
    match?.focus();
  }, []);

  if (cited.length === 0) return null;
  const { t, language } = presentation;
  return (
    <aside ref={boxRef} className="presenter-rules" lang={language} aria-label={t('presenter.rules.region')} inert={covered} data-testid="presenter-rules">
      <div className="presenter-rules-pills">
        <span className="presenter-rules-heading">{t('presenter.rules.heading')}</span>
        {cited.map((item) => {
          const isOpen = openItem?.id === item.id;
          const toneClass = item.kind === 'unknown' ? 'is-unknown' : `is-${item.rule.status}`;
          return (
            <button key={item.id} type="button" className={['presenter-rule-pill', toneClass, isOpen && 'is-open'].filter(Boolean).join(' ')}
              aria-expanded={isOpen} aria-label={pillAccessibleName(item, t)} data-rule-pill={item.id} data-testid={`presenter-rule-pill-${item.id}`}
              onClick={() => { setOpened(isOpen ? null : { stepKey, ruleId: item.id }); }}>
              <span className="presenter-rule-pill-id">{item.id}</span>
              {item.kind === 'unknown' && <span className="presenter-rule-pill-tag">{t('presenter.rules.status_unknown')}</span>}
              {item.kind === 'known' && item.rule.status !== 'approved' && (
                <span className="presenter-rule-pill-tag">{t(`rules.status.${item.rule.status}`)}</span>
              )}
            </button>
          );
        })}
      </div>
      {openItem !== null && <OpenRulePopover item={openItem} t={t} language={language} onClose={foldAndRestore} />}
    </aside>
  );
}
