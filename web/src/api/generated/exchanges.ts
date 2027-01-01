// exchanges.ts
// Operations of the API whose reply or body is not JSON, generated from openapi.json (D09): never edited by hand.

import type { Exchange } from '../exchange.ts';

/** Keyed `METHOD /path` as the contract writes them; an operation that is not listed takes and gives JSON. */
export const EXCHANGES: Readonly<Record<string, Exchange>> = {
  'GET /api/attachments/{id}/content': { reply: 'blob', accept: 'image/png' },
  'GET /api/attachments/{id}/thumbnail': { reply: 'blob', accept: 'image/jpeg' },
  'GET /api/maps/{id}/pmap': { reply: 'text', accept: 'text/plain' },
  'GET /api/projects/{id}/pmap': { reply: 'text', accept: 'text/plain' },
  'POST /api/assistant/capture': { reply: 'blob', accept: 'application/x-ndjson' },
  'POST /api/assistant/exchanges': { reply: 'blob', accept: 'application/x-ndjson' },
  'POST /api/maps/{id}/assistant/capture': { reply: 'blob', accept: 'application/x-ndjson' },
  'POST /api/maps/{id}/assistant/exchanges': { reply: 'blob', accept: 'application/x-ndjson' },
  'POST /api/maps/{id}/assistant/translations': { reply: 'blob', accept: 'application/x-ndjson' },
  'POST /api/maps/{id}/attachments': { body: 'binary' },
  'POST /api/maps/{id}/speech': { reply: 'blob', accept: 'audio/wav' },
  'POST /api/projects/import': { body: 'binary' },
  'POST /api/projects/import/preview': { body: 'binary' },
  'POST /api/projects/{id}/export': { reply: 'blob', accept: 'application/zip' },
  'POST /api/projects/{id}/import': { body: 'binary' },
  'POST /api/projects/{id}/import/preview': { body: 'binary' },
  'POST /api/projects/{id}/rules/preview': { body: 'binary' },
  'PUT /api/attachments/{id}/content': { body: 'binary' },
  'PUT /api/attachments/{id}/thumbnail': { body: 'binary' },
  'PUT /api/projects/{id}/rules': { body: 'binary' },
};
