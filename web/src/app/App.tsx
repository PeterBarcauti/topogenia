// App.tsx
// The application: keyboard manager, profile provider, then the shell with the screen of the address (B-0-11); the screen of the map loaded when a map is opened (F-26).

import { lazy, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { HomeScreen } from '../features/home/HomeScreen.tsx';
import { MembersScreen } from '../features/project/MembersScreen.tsx';
import { NewProjectScreen } from '../features/project/NewProjectScreen.tsx';
import { KeyboardProvider } from '../shared/keyboard/KeyboardContext.tsx';
import { ErrorPage } from './ErrorPage.tsx';
import { ProfileProvider, useProfile } from './profile/ProfileProvider.tsx';
import type { ProfileSource } from './profile/profileStore.ts';
import { Shell, type Screens } from './Shell.tsx';

/**
 * The file of the editor that could not be read (an update while the page was open, the host stopped): the application
 * does not answer, and trying again reads the page again, with the names of the files of its version.
 */
function MapUnavailable() {
  const { t } = useTranslation();
  return <ErrorPage testId="map-error" message={t('errors.RESEAU')} actionLabel={t('app.retry')} onAction={() => { window.location.reload(); }} />;
}

/**
 * F-26: the editor of the map, the largest part of the interface, is a file of its own, read when a map is opened; the
 * home page and the projects are shown without it.
 */
const MapScreen = lazy(() => import('../features/map/MapScreen.tsx').then((module) => ({ default: module.MapScreen }), () => ({ default: MapUnavailable })));

/** While the editor is read: the line the screen of the map shows while it reads the map, so that nothing changes on the screen. */
function MapLoading() {
  const { t } = useTranslation();
  return <p className="page-loading" data-testid="map-loading">{t('map.loading')}</p>;
}

/**
 * The map of a route, its editor told whether the user is an administrator (the File menu, B-2.4-53, B-2.4-55), the
 * languages of the configuration (the translations, annex B 5) and whether the application runs on the computer of the
 * user (the folder of a document shown by the host, ADR 104).
 */
function MapRoute({ mapId }: { mapId: string }) {
  const admin = useProfile((state) => state.profile?.is_admin === true);
  const languages = useProfile((state) => state.profile?.languages);
  const desktop = useProfile((state) => state.profile?.desktop === true);
  return (
    <Suspense fallback={<MapLoading />}>
      <MapScreen mapId={mapId} admin={admin} languages={languages ?? []} desktop={desktop} />
    </Suspense>
  );
}

/** The screens of the features: the home page, the creation of a project and its members, the map (mounted again for each map: B-1.1-09). */
export const SCREENS: Screens = {
  home: () => <HomeScreen />,
  newProject: () => <NewProjectScreen />,
  members: (projectId) => <MembersScreen projectId={projectId} />,
  map: (mapId) => <MapRoute mapId={mapId} />,
};

export function App({ source, screens = SCREENS }: { source?: ProfileSource; screens?: Screens }) {
  return (
    <KeyboardProvider>
      <ProfileProvider source={source}>
        <Shell screens={screens} />
      </ProfileProvider>
    </KeyboardProvider>
  );
}
