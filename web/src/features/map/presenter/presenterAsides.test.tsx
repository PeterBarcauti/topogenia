// presenterAsides.test.tsx
// The precisions and the labels of the bar of a presentation, by the language of the screen (task 2.22, reprise b): a button and its key, the speed and its keys, the voice and its key, a voice and where it speaks, the chapters and the step aimed; the French as the 3.5 wrote it; a key, where a voice speaks, between full-width parentheses and the step after the full-width colon without a space in Japanese, the English label without a space before its colon, the Chinese in the English form until its own.

import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schema } from '../../../api/client.ts';
import { i18next, loadLanguage } from '../../../shared/i18n/i18n.ts';
import { memoryComments, showEditor, showEditorWith } from '../../../test/editor.tsx';
import { laneOf, mapOf, sampleMap, stepOf } from '../../../test/maps.ts';
import { key } from '../../../test/presenterStage.tsx';
import { fakeSpeech } from '../../../test/speech.ts';

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const titleOf = (testId: string) => screen.getByTestId(testId).getAttribute('title');

/** A map of twenty steps in one lane: the chapters become a track. */
function twentyStepMap(): Schema<'MapView'> {
  const lane = laneOf('l1', 0, { name: 'Atelier' });
  const steps = Array.from({ length: 20 }, (_, index) => stepOf(`s${String(index + 1)}`, 'l1', index, { label: `Étape ${String(index + 1)}` }));
  return mapOf({ lanes: [lane], steps });
}

/** The texts of the bar once the presentation opened: three buttons and their keys, the speed, the voice. */
async function barTitles(): Promise<(string | null)[]> {
  fakeSpeech();
  await showEditor(sampleMap());
  key('F5');
  return ['presenter-subtitles', 'presenter-exit', 'presenter-restart', 'presenter-speed', 'presenter-voice'].map(titleOf);
}

/** The voices offered in the settings, once the voice of the computer chosen. */
async function voiceOptions(): Promise<string[]> {
  fakeSpeech();
  await showEditor(sampleMap());
  key('F5');
  key('v');
  const local = screen.queryByTestId('presenter-voice-local');
  if (local !== null) act(() => { local.click(); });
  act(() => { screen.getByTestId('presenter-voice-settings').click(); });
  return within(screen.getByTestId('presenter-voice-choice')).getAllByRole('option').map((option) => option.textContent);
}

/** The name the track of the chapters gives a screen reader, the seventh step shown. */
async function trackName(): Promise<string | null> {
  await showEditorWith({ comments: memoryComments().source }, twentyStepMap());
  key('F5');
  for (let step = 0; step < 7; step++) key('ArrowRight');
  return screen.getByTestId('presenter-chapters-track').getAttribute('aria-label');
}

describe('the bar of a presentation in French, as the 3.5 wrote it', () => {
  it('gives each button its key between parentheses, the speed its keys, the voice its key', async () => {
    expect(await barTitles()).toEqual(['Sous-titres (C)', 'Quitter la présentation (Échap)', 'Revenir au début', 'Vitesse (+ −)', 'Voix (V)']);
  });

  it('says where a voice speaks between parentheses', async () => {
    expect(await voiceOptions()).toEqual(['Hortense (sur le poste)']);
  });

  it('names the track of the chapters with the step shown after « : »', async () => {
    expect(await trackName()).toBe('Les étapes du parcours : Étape 7');
  });
});

describe('the bar of a presentation in Japanese, in English and in Chinese', () => {
  afterEach(async () => {
    await i18next.changeLanguage('fr');
  });

  /** The screen put in a language, its texts loaded. */
  async function inLanguage(language: string): Promise<void> {
    await loadLanguage(language);
    await i18next.changeLanguage(language);
  }

  it('gives each key between full-width parentheses without a space in Japanese', async () => {
    await inLanguage('ja');
    expect(await barTitles()).toEqual(['字幕（C）', '発表を終了（Esc）', '最初に戻る', '速度（+ −）', '読み上げ（V）']);
  });

  it('says where a voice speaks between full-width parentheses without a space in Japanese', async () => {
    await inLanguage('ja');
    expect(await voiceOptions()).toEqual(['Hortense（この PC）']);
  });

  it('names the track with the step after the full-width colon without a space in Japanese', async () => {
    await inLanguage('ja');
    expect(await trackName()).toBe('流れのステップ：Étape 7');
  });

  it('keeps the keys as they were in English and writes the step after « : » without a space before it', async () => {
    await inLanguage('en');
    expect(await barTitles()).toEqual(['Subtitles (C)', 'Leave the presentation (Esc)', 'Back to the start', 'Speed (+ −)', 'Voice (V)']);
  });

  it('names the track with the step after « : » without a space before it in English', async () => {
    await inLanguage('en');
    expect(await trackName()).toBe('The steps of the journey: Étape 7');
  });

  it('keeps the English form in Chinese until its own', async () => {
    await inLanguage('zh');
    expect(await barTitles()).toEqual(['字幕 (C)', '退出演示 (Esc)', '回到开头', '速度 (+ −)', '朗读 (V)']);
  });

  it('says where a voice speaks in the English form in Chinese until its own', async () => {
    await inLanguage('zh');
    expect(await voiceOptions()).toEqual(['Hortense (本机)']);
  });

  it('names the track in the English form in Chinese until its own', async () => {
    await inLanguage('zh');
    expect(await trackName()).toBe('流程的各个步骤: Étape 7');
  });
});
