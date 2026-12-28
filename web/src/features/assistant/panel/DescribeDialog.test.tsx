// DescribeDialog.test.tsx
// « Décrire un processus » from the home page: settings read, streamed exchange stopped when the dialog closes or unmounts, the line of the place of the data following a switch to copy and paste (spec 3.0 section 3.2, P1-WEB-01, ADR 142).

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Schema } from '../../../api/client.ts';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../../../shared/keyboard/KeyboardContext.tsx';
import { fakeApi } from '../../../test/fakeApi.ts';
import { DescribeDialog } from './DescribeDialog.tsx';

const SETTINGS: Schema<'AssistantSettingsView'> = {
  connector: 'anthropic',
  model: 'claude-opus-5-5',
  region: null,
  aws_profile: null,
  max_output_tokens: 16_000,
  allowed_classifications: ['public', 'internal'],
  has_secret: true,
  secret_hint: null,
  resource: null,
  port: null,
  files: {
    files: 5, file_bytes: 10 * 1024 * 1024, image_bytes: 7 * 1024 * 1024, total_bytes: 20 * 1024 * 1024,
    extensions: ['.pdf', '.png', '.docx', '.xlsx', '.vsdx'], outdated: { '.doc': 'docx', '.xls': 'xlsx', '.vsd': 'vsdx' },
  },
  version: 1,
  updated_at: null,
  connectors: ['none', 'anthropic'],
};

/** Stubs fetch so settings resolve and the exchange stream stays open after its first progress chunk until aborted. */
function stubOpenExchange(): { readonly signals: AbortSignal[] } {
  const signals: AbortSignal[] = [];
  vi.stubGlobal('fetch', vi.fn((input: string, init?: RequestInit) => {
    const url = new URL(input, 'http://localhost');
    if (url.pathname === '/api/admin/assistant') {
      return Promise.resolve(new Response(JSON.stringify(SETTINGS), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    }
    if (url.pathname === '/api/assistant/exchanges') {
      const signal = init?.signal ?? undefined;
      if (signal !== undefined) signals.push(signal);
      const encoder = new TextEncoder();
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(encoder.encode(`${JSON.stringify({ type: 'started', destination: null })}\n`));
          controller.enqueue(encoder.encode(`${JSON.stringify({ type: 'progress', phase: 'writing', thought: null, characters: 18, elapsed_milliseconds: 400 })}\n`));
          signal?.addEventListener('abort', () => {
            try {
              controller.error(new DOMException('The operation was aborted.', 'AbortError'));
            } catch {
              // Already closed.
            }
          });
        },
      });
      return Promise.resolve(new Response(body, { status: 200, headers: { 'Content-Type': 'application/x-ndjson' } }));
    }
    return Promise.reject(new Error(`Unexpected call to ${url.pathname}.`));
  }));
  return { signals };
}

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('DescribeDialog stream cancellation (P1-WEB-01)', () => {
  it('aborts the running exchange stream as soon as the dialog is closed', async () => {
    const { signals } = stubOpenExchange();
    const onClose = vi.fn();
    render(<KeyboardProvider><DescribeDialog onClose={onClose} /></KeyboardProvider>);

    await screen.findByTestId('assistant-destination');
    await userEvent.type(screen.getByTestId('assistant-field'), 'Décrire les achats.{Enter}');
    await screen.findByTestId('assistant-stop');
    expect(signals).toHaveLength(1);
    expect(signals[0]?.aborted).toBe(false);

    await userEvent.click(screen.getByTestId('describe-dialog-close'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(signals[0]?.aborted).toBe(true);
  });

  it('aborts the running exchange stream when the dialog unmounts without onClose', async () => {
    const { signals } = stubOpenExchange();
    const { unmount } = render(<KeyboardProvider><DescribeDialog onClose={vi.fn()} /></KeyboardProvider>);

    await screen.findByTestId('assistant-destination');
    await userEvent.type(screen.getByTestId('assistant-field'), 'Décrire les visites.{Enter}');
    await screen.findByTestId('assistant-stop');
    expect(signals).toHaveLength(1);
    expect(signals[0]?.aborted).toBe(false);

    unmount();
    expect(signals[0]?.aborted).toBe(true);
  });
});

describe('DescribeDialog line of the place of the data (ADR 142 point 3)', () => {
  it('says the copy and paste once a request refused as IA_INDISPONIBLE went by copy and paste, without opening the dialog again', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText, readText: () => Promise.reject(new Error('no')) } });
    fakeApi({
      'GET /api/admin/assistant': { json: SETTINGS },
      'POST /api/assistant/exchanges': { refused: 400, code: 'IA_INDISPONIBLE', message: 'Aucune IA n’est configurée pour l’appeler depuis l’application : le volet fonctionne par copier-coller.' },
      'POST /api/assistant/prompt': { json: { prompt: 'LA CONSIGNE DU PROJET' } },
    });
    render(<KeyboardProvider><DescribeDialog onClose={vi.fn()} /></KeyboardProvider>);
    expect(await screen.findByTestId('assistant-destination')).toHaveTextContent('Envoyé à Claude par l’API Anthropic');

    await userEvent.type(screen.getByTestId('assistant-field'), 'Décrire les achats.{Enter}');
    await screen.findByTestId('assistant-copied');
    expect(writeText).toHaveBeenCalledWith('LA CONSIGNE DU PROJET');
    const line = screen.getByTestId('assistant-destination');
    expect(line).toHaveTextContent('Copier-coller : rien ne part');
    expect(line).not.toHaveTextContent('Envoyé à');
  });
});
