// GuidedTour.test.tsx
// Guided tour behaviour: Home-to-Map first-visit sequence, PATCH /api/me rules, real HomeScreen and MapScreen mounting, measured card flip, backdrop focus retention, Tab focus recovery and F5 blocking.

import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '../../api/errors.ts';
import { Header } from '../../app/Header.tsx';
import { ProfileProvider } from '../../app/profile/ProfileProvider.tsx';
import type { Profile, ProfileSource } from '../../app/profile/profileStore.ts';
import { navigate } from '../../app/router.ts';
import { HomeScreen } from '../home/HomeScreen.tsx';
import { MapScreen } from '../map/MapScreen.tsx';
import { i18next, PRODUCT_NAME } from '../../shared/i18n/i18n.ts';
import { KeyboardProvider, useKeyLayer } from '../../shared/keyboard/KeyboardContext.tsx';
import { openProject, type OpenProject } from '../../shared/state/openProject.ts';
import { memoryStorage } from '../../test/editor.tsx';
import { fakeApi } from '../../test/fakeApi.ts';
import { MAP_ID, sampleMap } from '../../test/maps.ts';
import { fakeSource, profileOf } from '../../test/profiles.ts';
import { ANCHORED_WIDTH, CENTERED_WIDTH, GuidedTour } from './GuidedTour.tsx';
import { resetTourStore, tourPanel } from './tourStore.ts';
import { readHomeDialogs } from '../home/homeDialogs.ts';

// The dialogs of the home page are read after the page (F-26): read before the tests, as a browser has them a moment after the page, so that vitest transforming them is not in a test that opens one at once.
beforeAll(() => readHomeDialogs(), 120_000);

// Fallback texts until i18n-E.fr.json and i18n-E.en.json are merged into locales/; overwrite=false preserves merged bundles.
const TOUR_FR = {
  tour: {
    menu: 'Visite guidée',
    close: 'Fermer la visite guidée',
    skip: 'Passer',
    previous: 'Précédent',
    next: 'Suivant',
    done: 'Terminer',
    progress: '{{current}} sur {{total}}',
    steps: {
      home_welcome: {
        title: 'Bienvenue dans $t(app.name)',
        body: "Découvrons ensemble l’essentiel en quelques secondes. Vous pouvez quitter cette visite à tout moment.",
      },
      home_create: {
        title: 'Créer ou importer un projet',
        body: "Créez un processus vierge, ouvrez un fichier existant ou décrivez un processus avec l’assistant.",
      },
      home_sample: {
        title: "Découvrir avec le projet d’exemple",
        body: "Créez le projet d’exemple en un clic pour explorer une carte complète avec couloirs, fiches, documents et irritants.",
      },
      home_projects: {
        title: 'Ouvrir un projet',
        body: 'Cliquez sur un projet pour ouvrir sa carte. Vous pourrez à tout moment relancer la visite guidée depuis le menu Aide.',
      },
      home_help: {
        title: 'Aide et visite guidée à tout moment',
        body: "Ouvrez l’aide en ligne, les raccourcis clavier ou relancez cette visite guidée depuis ce menu, sur l’accueil comme sur une carte.",
      },
      map_canvas: {
        title: 'La carte du processus',
        body: "Les couloirs montrent qui agit, les étapes décrivent les actions et les flèches l’enchaînement. Le fil d’Ariane indique votre niveau ; faites défiler ou zoomez pour naviguer.",
      },
      map_add_step: {
        title: 'Ajouter une étape',
        body: 'Choisissez ici le type de la prochaine étape, puis double-cliquez dans un couloir.',
      },
      map_sheet: {
        title: "La fiche d’étape",
        body: 'Choisissez une étape, puis Entrée, pour ouvrir sa fiche à droite : acteurs, documents, outils, durée et irritants.',
      },
      map_assistant: {
        title: "L’assistant",
        body: "Éteint par défaut : l’administrateur le règle d’abord dans les Paramètres de l’IA (ou chacun l’utilise en copier-coller) pour poser une question, analyser la carte ou demander une proposition.",
      },
      map_present: {
        title: 'Présenter le processus',
        body: 'Dès que la carte comporte des étapes, lancez la présentation ({{start}}) pour parcourir le processus étape par étape devant votre auditoire.',
      },
      map_export: {
        title: 'Exporter et partager',
        body: "Depuis le menu Fichier, exportez la carte ou le projet complet en PDF, image PNG ou SVG, classeur Excel, Markdown, BPMN ou paquet d’échange.",
      },
      map_home_help: {
        title: 'Accueil et aide',
        body: "Cliquez sur le logo à gauche pour revenir à l’accueil. Retrouvez l’aide en ligne, les raccourcis clavier et cette visite guidée dans le menu Aide.",
      },
    },
  },
};

function mapProject(canEdit = true): OpenProject {
  return {
    id: '0190a1b2-0000-7000-8000-00000000b001',
    code: 'VIS',
    canEdit,
    breadcrumb: [{ mapId: MAP_ID, name: 'Processus principal', sourceLanguage: 'fr', translations: {} }],
    openFileMenu: vi.fn(),
    languages: { origin: 'fr', total: 1, written: { fr: 1 } },
  };
}

interface HomeFixtureProps {
  readonly isAdmin?: boolean;
  readonly withSample?: boolean;
  readonly sampleHidden?: boolean;
  readonly withProject?: boolean;
  readonly loading?: boolean;
}

function HomeFixtures({ isAdmin = true, withSample = true, sampleHidden = false, withProject = false, loading = false }: HomeFixtureProps) {
  return (
    <div data-testid="home">
      <button type="button" data-testid="header-help">{'Aide'}</button>
      {isAdmin && <button type="button" data-testid="home-new-project">{'Nouveau projet'}</button>}
      {!loading && !withProject && <p data-testid="home-empty">{'Aucun projet'}</p>}
      {!loading && isAdmin && withSample && <section data-testid="home-sample" hidden={sampleHidden}>{'Exemple'}</section>}
      {!loading && withProject && (
        <div data-testid="project-VIS">
          <a href={`/maps/${MAP_ID}`} data-testid="project-VIS-open">{'Visite'}</a>
        </div>
      )}
    </div>
  );
}

interface MapFixtureProps {
  readonly canEdit?: boolean;
  readonly ribbonFolded?: boolean;
  readonly withStep?: boolean;
  readonly bpmn?: boolean;
  readonly translationBanner?: boolean;
}

function MapFixtures({ canEdit = true, ribbonFolded = false, withStep = true, bpmn = false, translationBanner = false }: MapFixtureProps) {
  return (
    <div data-testid="map-screen">
      <button type="button" data-testid="header-file">{'Fichier'}</button>
      <nav data-testid="breadcrumb">{'Processus principal'}</nav>
      <button type="button" data-testid="header-help">{'Aide'}</button>
      {ribbonFolded ? (
        <div data-testid="ribbon-folded">
          <button type="button" data-testid="ribbon-present">{'Présenter'}</button>
          <button type="button" data-testid="ribbon-assistant">{'Assistant'}</button>
        </div>
      ) : (
        <div data-testid="ribbon">
          {canEdit && !bpmn && <div data-testid="ribbon-group-shapes">{'Formes'}</div>}
          <button type="button" data-testid="ribbon-present">{'Présenter'}</button>
          <button type="button" data-testid="ribbon-assistant">{'Assistant'}</button>
        </div>
      )}
      {!canEdit && <p data-testid="map-read-only">{'Lecture seule'}</p>}
      {translationBanner && <div data-testid="map-translation">{'Traduction verrouillée'}</div>}
      {bpmn && <div data-testid="bpmn-toolbar">{'BPMN'}</div>}
      <div data-testid="map-canvas">
        {withStep && <div className="step" data-testid="step-E1">{'Étape 1'}</div>}
      </div>
    </div>
  );
}

function CanvasKeyProbe({ onShortcut }: { onShortcut: (chord: string) => void }) {
  useKeyLayer('canvas', (event, chord) => {
    if (event.type !== 'keydown') return false;
    onShortcut(chord);
    return true;
  });
  return null;
}

function mountTour(source: ProfileSource, fixture: React.ReactNode, onCanvasShortcut?: (chord: string) => void) {
  return render(
    <KeyboardProvider>
      <ProfileProvider source={source}>
        {fixture}
        {onCanvasShortcut === undefined ? <GuidedTour /> : <><CanvasKeyProbe onShortcut={onCanvasShortcut} /><GuidedTour /></>}
      </ProfileProvider>
    </KeyboardProvider>,
  );
}

beforeAll(() => {
  i18next.addResourceBundle('fr', 'translation', TOUR_FR, true, false);
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  window.history.replaceState(null, '', '/');
  act(() => {
    resetTourStore();
    openProject.setState({ project: null });
  });
});

afterEach(() => {
  act(() => {
    resetTourStore();
    openProject.setState({ project: null });
  });
  window.history.replaceState(null, '', '/');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('first-visit auto-launch and async DOM readiness', () => {
  it('opens automatically on Home when first_visit_done is false, without patching until closed', async () => {
    const profile: Profile = profileOf({ first_visit_done: false, is_admin: true, desktop: true, version: 3 });
    const { source, sent } = fakeSource([profile]);
    mountTour(source, <HomeFixtures isAdmin withSample />);

    const dialog = await screen.findByTestId('tour-dialog');
    expect(dialog).toHaveAttribute('role', 'dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveStyle({ width: `${String(CENTERED_WIDTH)}px` });
    const titleId = dialog.getAttribute('aria-labelledby');
    const descId = dialog.getAttribute('aria-describedby');
    expect(document.getElementById(titleId ?? '')).toHaveTextContent(`Bienvenue dans ${PRODUCT_NAME}`);
    expect(document.getElementById(descId ?? '')).toHaveTextContent(/Découvrons ensemble/);
    expect(within(dialog).getByTestId('tour-progress')).toHaveTextContent('1 sur 4');
    expect(within(dialog).getByTestId('tour-previous')).toBeDisabled();
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(sent).toEqual([]);
  });

  it('waits for Home targets to finish loading before opening directly at 1 sur 4 and ignores hidden targets', async () => {
    const profile = profileOf({ first_visit_done: false, is_admin: true, desktop: true });
    const { source } = fakeSource([profile]);
    const view = mountTour(source, <HomeFixtures loading />);
    await waitFor(() => {
      expect(source.read).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByTestId('tour-dialog')).not.toBeInTheDocument();

    view.rerender(
      <KeyboardProvider>
        <ProfileProvider source={source}>
          <HomeFixtures isAdmin withSample />
          <GuidedTour />
        </ProfileProvider>
      </KeyboardProvider>,
    );
    const dialog = await screen.findByTestId('tour-dialog');
    expect(within(dialog).getByTestId('tour-progress')).toHaveTextContent('1 sur 4');

    view.rerender(
      <KeyboardProvider>
        <ProfileProvider source={source}>
          <HomeFixtures isAdmin withSample sampleHidden />
          <GuidedTour />
        </ProfileProvider>
      </KeyboardProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('tour-progress')).toHaveTextContent('1 sur 3');
    });
  });
});

describe('auto-open guards across profile, routes and loading states', () => {
  it('does not auto-open when first_visit_done is true, on non-Home/Map screens, or before map loading completes', async () => {
    const { source, sent } = fakeSource([profileOf({ first_visit_done: true })]);
    const view = mountTour(source, <HomeFixtures />);
    await waitFor(() => {
      expect(source.read).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByTestId('tour-dialog')).not.toBeInTheDocument();
    expect(sent).toEqual([]);
    view.unmount();

    window.history.replaceState(null, '', '/projects/new');
    const fresh = fakeSource([profileOf({ first_visit_done: false })]);
    const newProjectView = mountTour(fresh.source, <div data-testid="new-project" />);
    await waitFor(() => {
      expect(fresh.source.read).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByTestId('tour-dialog')).not.toBeInTheDocument();
    newProjectView.unmount();

    window.history.replaceState(null, '', `/maps/${MAP_ID}`);
    const mapLoading = fakeSource([profileOf({ first_visit_done: false })]);
    mountTour(mapLoading.source, <p data-testid="map-loading">{'Chargement'}</p>);
    await waitFor(() => {
      expect(mapLoading.source.read).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByTestId('tour-dialog')).not.toBeInTheDocument();
  });
});

describe('Home-to-Map chaining versus early dismissal', () => {
  it('completes Home with Done without patching, then auto-opens on the first Map and patches on Map Done', async () => {
    const profile = profileOf({ first_visit_done: false, is_admin: false, version: 2 });
    const { source, sent } = fakeSource([profile], [{ ...profile, first_visit_done: true, version: 3 }]);
    const view = mountTour(source, <HomeFixtures isAdmin={false} withSample={false} />);

    await screen.findByTestId('tour-dialog');
    expect(screen.getByTestId('tour-progress')).toHaveTextContent('1 sur 2');
    await userEvent.click(screen.getByTestId('tour-next'));
    expect(screen.getByTestId('tour-progress')).toHaveTextContent('2 sur 2');
    await userEvent.click(screen.getByTestId('tour-done'));

    expect(screen.queryByTestId('tour-dialog')).not.toBeInTheDocument();
    expect(tourPanel.getState().homeSeen).toBe(true);
    expect(tourPanel.getState().dismissed).toBe(false);
    expect(sent).toEqual([]);

    act(() => {
      openProject.setState({ project: mapProject(false) });
      navigate(`/maps/${MAP_ID}`);
    });
    view.rerender(
      <KeyboardProvider>
        <ProfileProvider source={source}>
          <MapFixtures canEdit={false} />
          <GuidedTour />
        </ProfileProvider>
      </KeyboardProvider>,
    );

    const mapDialog = await screen.findByTestId('tour-dialog');
    expect(mapDialog).toHaveAttribute('data-step', 'map_canvas');
    expect(within(mapDialog).getByTestId('tour-progress')).toHaveTextContent('1 sur 6');
    for (let step = 0; step < 5; step++) await userEvent.click(screen.getByTestId('tour-next'));
    await userEvent.click(screen.getByTestId('tour-done'));
    expect(screen.queryByTestId('tour-dialog')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(sent).toEqual([[{ first_visit_done: true }, 2]]);
    });
  });
});

describe('early dismissal and network resilience', () => {
  it('patches immediately on Home Skip, Close or Escape and never re-opens on the Map afterwards', async () => {
    for (const gesture of ['skip', 'close', 'escape'] as const) {
      act(() => {
        resetTourStore();
        openProject.setState({ project: null });
      });
      window.history.replaceState(null, '', '/');
      const profile = profileOf({ first_visit_done: false, is_admin: true, version: 7 });
      const { source, sent } = fakeSource([profile], [{ ...profile, first_visit_done: true, version: 8 }]);
      const view = mountTour(source, <HomeFixtures />);

      await screen.findByTestId('tour-dialog');
      if (gesture === 'skip') await userEvent.click(screen.getByTestId('tour-skip'));
      else if (gesture === 'close') await userEvent.click(screen.getByTestId('tour-close'));
      else await userEvent.keyboard('{Escape}');

      expect(screen.queryByTestId('tour-dialog')).not.toBeInTheDocument();
      await waitFor(() => {
        expect(sent).toEqual([[{ first_visit_done: true }, 7]]);
      });

      act(() => {
        openProject.setState({ project: mapProject(true) });
        navigate(`/maps/${MAP_ID}`);
      });
      view.rerender(
        <KeyboardProvider>
          <ProfileProvider source={source}>
            <MapFixtures canEdit />
            <GuidedTour />
          </ProfileProvider>
        </KeyboardProvider>,
      );
      expect(screen.queryByTestId('tour-dialog')).not.toBeInTheDocument();
      view.unmount();
    }
  });

  it('stays closed for the session if PATCH /api/me fails on dismissal', async () => {
    const profile = profileOf({ first_visit_done: false, is_admin: false, version: 2 });
    const { source } = fakeSource([profile], [new ApiError(0, 'RESEAU', '')]);
    mountTour(source, <HomeFixtures isAdmin={false} withSample={false} />);

    await screen.findByTestId('tour-dialog');
    await userEvent.click(screen.getByTestId('tour-close'));
    await waitFor(() => {
      expect(source.change).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByTestId('tour-dialog')).not.toBeInTheDocument();
  });
});

describe('keyboard layer, backdrop focus retention, outside focus recovery and listeners', () => {
  it('blocks F5 reload, keeps focus on backdrop click, pulls escaped focus back on Tab/Shift+Tab, and silences canvas shortcuts', async () => {
    const profile = profileOf({ first_visit_done: false, is_admin: true, version: 4 });
    const { source } = fakeSource([profile], [{ ...profile, first_visit_done: true, version: 5 }]);
    const canvasShortcut = vi.fn();
    mountTour(source, <HomeFixtures />, canvasShortcut);

    const dialog = await screen.findByTestId('tour-dialog');
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByTestId('tour-progress')).toHaveTextContent('2 sur 4');
    expect(dialog).toHaveStyle({ width: `${String(ANCHORED_WIDTH)}px` });
    await userEvent.keyboard('v');
    expect(canvasShortcut).not.toHaveBeenCalled();

    const f5 = new KeyboardEvent('keydown', { key: 'F5', bubbles: true, cancelable: true });
    window.dispatchEvent(f5);
    expect(f5.defaultPrevented).toBe(true);

    // MT2: clicking the backdrop must not steal focus from the card controls.
    await userEvent.click(screen.getByTestId('tour-backdrop'));
    expect(dialog.contains(document.activeElement)).toBe(true);

    // MT3: if focus slips outside the card, Tab and Shift+Tab pull it straight back inside.
    const outsideButton = screen.getByTestId('header-help');
    outsideButton.focus();
    expect(dialog.contains(document.activeElement)).toBe(false);
    await userEvent.tab();
    expect(document.activeElement).toBe(within(dialog).getByTestId('tour-close'));

    outsideButton.focus();
    expect(dialog.contains(document.activeElement)).toBe(false);
    await userEvent.tab({ shift: true });
    expect(document.activeElement).toBe(within(dialog).getByTestId('tour-next'));
  });

  it('attaches resize and scroll listeners only while the tour is open', async () => {
    const addSpy = vi.spyOn(window, 'addEventListener');
    const removeSpy = vi.spyOn(window, 'removeEventListener');
    const { source } = fakeSource([profileOf({ first_visit_done: true })]);
    mountTour(source, <HomeFixtures />);
    await waitFor(() => {
      expect(source.read).toHaveBeenCalledTimes(1);
    });
    expect(addSpy.mock.calls.filter(([type]) => type === 'resize' || type === 'scroll')).toEqual([]);

    act(() => {
      tourPanel.getState().replay();
    });
    await screen.findByTestId('tour-dialog');
    expect(addSpy.mock.calls.filter(([type]) => type === 'resize' || type === 'scroll')).toHaveLength(2);

    await userEvent.click(screen.getByTestId('tour-close'));
    expect(removeSpy.mock.calls.filter(([type]) => type === 'resize' || type === 'scroll')).toHaveLength(2);
  });
});

describe('contextual map track and read-only modes', () => {
  it('runs 7 steps for an editor, skips add-step in Reader, BPMN or translation modes, and centers when ribbon is folded', async () => {
    window.history.replaceState(null, '', `/maps/${MAP_ID}`);
    act(() => {
      openProject.setState({ project: mapProject(true) });
    });
    const { source } = fakeSource([profileOf({ first_visit_done: true })]);
    const view = mountTour(source, <MapFixtures canEdit ribbonFolded />);
    await waitFor(() => {
      expect(source.read).toHaveBeenCalledTimes(1);
    });

    act(() => {
      tourPanel.getState().replay();
    });
    const dialog = await screen.findByTestId('tour-dialog');
    expect(within(dialog).getByTestId('tour-progress')).toHaveTextContent('1 sur 7');
    await userEvent.click(screen.getByTestId('tour-next'));
    expect(screen.getByTestId('tour-dialog')).toHaveAttribute('data-step', 'map_add_step');
    expect(screen.getByTestId('tour-dialog')).toHaveAttribute('data-anchored', 'false');

    view.rerender(
      <KeyboardProvider>
        <ProfileProvider source={source}>
          <MapFixtures canEdit bpmn />
          <GuidedTour />
        </ProfileProvider>
      </KeyboardProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('tour-progress')).toHaveTextContent('2 sur 6');
    });

    view.rerender(
      <KeyboardProvider>
        <ProfileProvider source={source}>
          <MapFixtures canEdit translationBanner />
          <GuidedTour />
        </ProfileProvider>
      </KeyboardProvider>,
    );
    expect(screen.getByTestId('tour-dialog')).toHaveAttribute('data-step', 'map_sheet');
  });
});

describe('measured card flip and Help replay', () => {
  it('flips a 260 px bubble above a target at y=470 where the 210 px fallback would fit below (MH)', async () => {
    window.history.replaceState(null, '', `/maps/${MAP_ID}`);
    act(() => {
      openProject.setState({ project: mapProject(true) });
    });
    const { source } = fakeSource([profileOf({ first_visit_done: false, is_admin: true })]);
    mountTour(source, <MapFixtures canEdit />);

    const dialog = await screen.findByTestId('tour-dialog');
    const breadcrumb = screen.getByTestId('breadcrumb');
    // In a 768 px viewport, target bottom 500 -> card top 514: 514 + 210 = 724 <= 752 fits below, whereas 514 + 260 = 774 > 752 flips to top.
    vi.spyOn(breadcrumb, 'getBoundingClientRect').mockReturnValue(new DOMRect(300, 470, 200, 30));
    Object.defineProperty(dialog, 'offsetHeight', { configurable: true, value: 260 });

    await userEvent.click(screen.getByTestId('tour-next'));
    await userEvent.click(screen.getByTestId('tour-previous'));

    await waitFor(() => {
      expect(screen.getByTestId('tour-dialog')).toHaveAttribute('data-side', 'top');
    });
    expect(screen.getByTestId('tour-arrow')).toBeInTheDocument();
    expect(screen.getByTestId('tour-spotlight')).toBeInTheDocument();
  });

  it('replays from Help without modifying profile or session flags and restores focus on close', async () => {
    const profile = profileOf({ first_visit_done: false, is_admin: false });
    const { source, sent } = fakeSource([profile]);
    mountTour(source, <HomeFixtures isAdmin={false} withSample={false} />);

    await screen.findByTestId('tour-dialog');
    await userEvent.click(screen.getByTestId('tour-next'));
    await userEvent.click(screen.getByTestId('tour-done'));
    expect(sent).toEqual([]);

    const helpButton = screen.getByTestId('header-help');
    helpButton.focus();
    act(() => {
      tourPanel.getState().replay();
    });
    await screen.findByTestId('tour-dialog');
    await userEvent.keyboard('{Escape}');

    expect(screen.queryByTestId('tour-dialog')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(helpButton);
    expect(tourPanel.getState().dismissed).toBe(false);
    expect(sent).toEqual([]);
  });
});

describe('mounting against real HomeScreen, Header and MapScreen components', () => {
  it('opens on real HomeScreen + Header targets, then on real MapScreen + Ribbon controls with accurate gesture copy', async () => {
    fakeApi({
      'GET /api/projects': { json: [] },
      'GET /api/trash': { json: { retention_days: 30, projects: [] } },
    });
    const homeSource = fakeSource([profileOf({ first_visit_done: false, is_admin: true, desktop: true })]).source;
    const homeView = mountTour(homeSource, <><Header /><HomeScreen /></>);

    const homeDialog = await screen.findByTestId('tour-dialog');
    // Both home_create and home_sample use onMissing: 'skip', so 1 sur 4 proves real HomeScreen mounted both targets.
    expect(within(homeDialog).getByTestId('tour-progress')).toHaveTextContent('1 sur 4');
    vi.spyOn(screen.getByTestId('home-new-project'), 'getBoundingClientRect').mockReturnValue(new DOMRect(120, 80, 150, 34));
    await userEvent.click(screen.getByTestId('tour-next'));
    expect(screen.getByTestId('tour-dialog')).toHaveAttribute('data-step', 'home_create');
    expect(screen.getByTestId('tour-dialog')).toHaveAttribute('data-anchored', 'true');
    await userEvent.click(screen.getByTestId('tour-next'));
    expect(screen.getByTestId('tour-dialog')).toHaveAttribute('data-step', 'home_sample');
    await userEvent.click(screen.getByTestId('tour-next'));
    expect(screen.getByTestId('tour-dialog')).toHaveAttribute('data-step', 'home_help');
    homeView.unmount();

    act(() => {
      resetTourStore();
    });
    window.history.replaceState(null, '', `/maps/${MAP_ID}`);
    const mapSource = () => Promise.resolve({ map: sampleMap(), history: { undo: [], redo: [] } });
    const mapProfileSource = fakeSource([profileOf({ first_visit_done: false, is_admin: true, desktop: true })]).source;
    mountTour(mapProfileSource, <><Header /><MapScreen mapId={MAP_ID} admin desktop source={mapSource} storage={memoryStorage()} /></>);

    const mapDialog = await screen.findByTestId('tour-dialog');
    expect(within(mapDialog).getByTestId('tour-progress')).toHaveTextContent('1 sur 7');
    vi.spyOn(screen.getByTestId('ribbon-group-shapes'), 'getBoundingClientRect').mockReturnValue(new DOMRect(90, 52, 110, 32));
    await userEvent.click(screen.getByTestId('tour-next'));
    expect(screen.getByTestId('tour-dialog')).toHaveAttribute('data-step', 'map_add_step');
    expect(screen.getByTestId('tour-dialog')).toHaveAttribute('data-anchored', 'true');
    expect(screen.getByTestId('tour-dialog')).toHaveTextContent('Choisissez ici le type de la prochaine étape, puis double-cliquez dans un couloir');
    await userEvent.click(screen.getByTestId('tour-next'));
    expect(screen.getByTestId('tour-dialog')).toHaveAttribute('data-step', 'map_sheet');
    expect(screen.getByTestId('tour-dialog')).toHaveTextContent('Choisissez une étape, puis Entrée, pour ouvrir sa fiche');
    await userEvent.click(screen.getByTestId('tour-next'));
    expect(screen.getByTestId('tour-dialog')).toHaveAttribute('data-step', 'map_assistant');
    expect(screen.getByTestId('tour-dialog')).toHaveTextContent('Éteint par défaut');
    await userEvent.click(screen.getByTestId('tour-next'));
    expect(screen.getByTestId('tour-dialog')).toHaveAttribute('data-step', 'map_present');
    expect(screen.getByTestId('tour-dialog')).toHaveTextContent('(F5)');
  });
});
