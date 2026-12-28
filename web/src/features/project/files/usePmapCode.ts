// usePmapCode.ts
// The code of the project a file opens as (decision 137, point 4): the code written in the file kept; a file without code asks the host for the code of the name read, the same proposal as for a new project of that name; a code typed by the person never replaced (B-1.6-09).

import { useState } from 'react';
import { useCodeProposal } from '../useCodeProposal.ts';
import { headerOf, typedCode } from './pmapText.ts';

/** The code and the name of the project read in a content, as `headerOf` gives them. */
type Header = ReturnType<typeof headerOf>;

/** The code shown, whether the host proposed it for the name shown, the content read again, and the typing of the person in the field. */
export interface PmapCode {
  readonly code: string;
  readonly proposed: boolean;
  readonly read: (header: Header) => void;
  readonly type: (value: string) => void;
}

const NO_HEADER: Header = { code: '', name: '' };

/**
 * The code of the dialog, which follows the content until the person types in the field: the code written in the file;
 * without one, the proposal of the host for the name read (the name of the project the content carries, which a table
 * or a Mermaid takes from its file, else the name by default), asked by `useCodeProposal` as a new project asks it. A
 * file that carries a code asks nothing, a .pmap without project name has no name read and no proposal. Once the person
 * types, even to empty the field or to begin a composition, neither a file nor a proposal replaces the code, and the
 * request under way is cancelled. The code is said proposed from the name while the name shown is the name read.
 */
export function usePmapCode(given: string | undefined, shownName: string): PmapCode {
  const [header, setHeader] = useState(() => (given === undefined ? NO_HEADER : headerOf(given)));
  const [own, setOwn] = useState<string | null>(null);
  const asking = own === null && header.code === '';
  const proposal = useCodeProposal(asking ? header.name : '');
  return {
    code: own ?? (asking ? proposal.code : header.code),
    proposed: asking && proposal.proposed && shownName.trim() === header.name,
    read: setHeader,
    type: (value) => { setOwn(typedCode(value)); },
  };
}
