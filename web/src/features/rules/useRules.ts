// useRules.ts
// The rule set of a project for a component: read in the language of the interface when the project is shown and again when that language changes, one reading shared by the components; or read afresh when a dialog of a write opens, so that the version it sends is the one of the moment; the view, the refusal and the gestures of the store.

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import { ensureRulesOf, readRulesOf, rulesActions, rulesStore } from './rulesStore.ts';

/** The view and the refusal of the project given, null for another project. */
function useShown(projectId: string | null) {
  const view = useStore(rulesStore, (state) => (state.projectId === projectId ? state.view : null));
  const error = useStore(rulesStore, (state) => (state.projectId === projectId ? state.error : null));
  return { view, error };
}

/** The rule set of the project given, read in the language of the interface (null: nothing read). */
export function useRules(projectId: string | null) {
  const { i18n } = useTranslation();
  const language = i18n.language;
  const shown = useShown(projectId);
  useEffect(() => {
    if (projectId !== null) ensureRulesOf(projectId, language);
  }, [projectId, language]);
  return { ...shown, ...rulesActions };
}

/** The rule set read again as the component opens (a dialog of a load or of a removal): null until that reading ends; `read` once it has, refused or not. */
export function useFreshRules(projectId: string) {
  const { i18n } = useTranslation();
  // Read once, as the dialog opens, in the language of that moment: a language changed meanwhile is read by the panel.
  const [language] = useState(i18n.language);
  const [read, setRead] = useState(false);
  const shown = useShown(projectId);
  useEffect(() => {
    let live = true;
    void readRulesOf(projectId, language).then(() => {
      if (live) setRead(true);
    });
    return () => {
      live = false;
    };
  }, [projectId, language]);
  return { read, view: read ? shown.view : null, error: read ? shown.error : null, ...rulesActions };
}
