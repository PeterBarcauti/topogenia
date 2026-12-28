// ProfileProvider.tsx
// Gives the store of the profile to the application, reads the profile when the application starts and follows its writes as writes waiting (B-0-11, B-1.2-01, F-299); the configured languages read without it (plan III.C, C2).

import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useStore } from 'zustand';
import type { StoreApi } from 'zustand/vanilla';
import { applyLanguage, i18next } from '../../shared/i18n/i18n.ts';
import { trackWrites } from '../../shared/state/pendingWrites.ts';
import { apiProfileSource, createProfileStore, type ProfileSource, type ProfileState } from './profileStore.ts';

const ProfileContext = createContext<StoreApi<ProfileState> | null>(null);

export function ProfileProvider({ source = apiProfileSource, children }: { source?: ProfileSource; children: ReactNode }) {
  const [store] = useState(() => createProfileStore(source, applyLanguage, i18next.language));
  useEffect(() => {
    void store.getState().load();
  }, [store]);
  // Every write of the person in the profile waits for « Quit » and for the closing tab as the typing of a sheet does (F-299); the last project opened is no such write (decision 142, amendment 1).
  useEffect(() => trackWrites(store.writes), [store]);
  return <ProfileContext.Provider value={store}>{children}</ProfileContext.Provider>;
}

/** A part of the profile state, followed by the component that reads it. */
export function useProfile<T>(select: (state: ProfileState) => T): T {
  const store = useContext(ProfileContext);
  if (store === null) throw new Error('useProfile outside ProfileProvider.');
  return useStore(store, select);
}

/** No store to follow: nothing ever changes. */
const UNFOLLOWED = () => () => undefined;

/**
 * The languages of the configuration, read without requiring the provider (plan III.C, C2): the dialogs of the files are
 * rendered without it by their tests. Undefined without the provider, and before the profile is read.
 */
export function useConfiguredLanguages(): readonly string[] | undefined {
  const store = useContext(ProfileContext);
  return useSyncExternalStore(store?.subscribe ?? UNFOLLOWED, () => store?.getState().profile?.languages);
}
