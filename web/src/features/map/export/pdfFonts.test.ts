// pdfFonts.test.ts
// The faces of Inter read for the PDF: the two TrueType files of the package, read from the application when a PDF is made, as the binary strings of jsPDF (AR-52); the source of the fonts, which reads a face of a reduced font only when a document asks it, at the address the build gives it (ADR 154, point 4).

import faces from 'virtual:pdf-fonts';
import { binaryString, pdfFonts, pdfFontSource } from './pdfFonts.ts';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the faces of Inter for the PDF (AR-52)', () => {
  it('turns the bytes into one character a byte, past the slices of 32 768', () => {
    const bytes = Uint8Array.from({ length: 70_000 }, (_, index) => index % 256);
    const text = binaryString(bytes);
    expect(text.length).toBe(70_000);
    expect(Array.from(text.slice(0, 256), (character) => character.charCodeAt(0))).toEqual(Array.from({ length: 256 }, (_, index) => index));
    expect([text.charCodeAt(32_768), text.charCodeAt(69_999)]).toEqual([32_768 % 256, 69_999 % 256]);
  });

  it('reads the regular and the bold faces of the package from the application, once a PDF is asked', async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', (address: string) => {
      asked.push(address);
      return Promise.resolve(new Response(new Uint8Array([0, 1, 0, 0, address.includes('Bold') ? 2 : 1])));
    });
    const fonts = await pdfFonts();
    expect(asked.map((address) => address.split('?')[0]?.split('/').slice(-3).join('/'))).toEqual(['inter-font/ttf/Inter-Regular.ttf', 'inter-font/ttf/Inter-Bold.ttf']);
    expect([fonts.regular, fonts.bold]).toEqual([String.fromCharCode(0, 1, 0, 0, 1), String.fromCharCode(0, 1, 0, 0, 2)]);
  });

  it('a file that cannot be read stops the PDF', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('', { status: 404 })));
    await expect(pdfFonts()).rejects.toThrow('The font file cannot be read (404).');
  });
});

/** The first reduced font of the build and its two faces, as the module of the faces gives them. */
function firstReduced(): readonly [string, { readonly regular: { readonly address: string }; readonly bold: { readonly address: string } }] {
  const [entry] = Object.entries(faces).flatMap(([font, pair]) => (pair === undefined ? [] : [[font, pair] as const]));
  if (entry === undefined) throw new Error('The build has no reduced font.');
  return entry;
}

describe('the source of the fonts of a PDF (ADR 154, point 4)', () => {
  it('reads a reduced face only when asked, at the address of the application, once a face', async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', (address: string) => {
      asked.push(address);
      return Promise.resolve(new Response(new Uint8Array([0, 1, 0, 0, asked.length])));
    });
    const source = await pdfFontSource();
    // Inter alone is read when the source is made, as pdfFonts reads it.
    expect(asked.map((address) => address.includes('inter-font/ttf/'))).toEqual([true, true]);
    expect([source.regular, source.bold]).toEqual([String.fromCharCode(0, 1, 0, 0, 1), String.fromCharCode(0, 1, 0, 0, 2)]);
    const [font, pair] = firstReduced();
    const addresses = [pair.regular.address, pair.bold.address];
    const bold = await source.reducedFace(font, 'bold');
    expect(await source.reducedFace(font, 'bold')).toBe(bold);
    expect(bold).toBe(String.fromCharCode(0, 1, 0, 0, 3));
    expect(await source.reducedFace(font, 'regular')).toBe(String.fromCharCode(0, 1, 0, 0, 4));
    // Each face at the address the module of the faces gives it, once.
    expect(asked.slice(2).map((address) => addresses.indexOf(address))).toEqual([1, 0]);
  });

  it('a reduced face that cannot be read stops the PDF', async () => {
    vi.stubGlobal('fetch', (address: string) => Promise.resolve(address.includes('inter-font/ttf/') ? new Response(new Uint8Array([0, 1, 0, 0])) : new Response('', { status: 404 })));
    const source = await pdfFontSource();
    const [font] = firstReduced();
    await expect(source.reducedFace(font, 'regular')).rejects.toThrow('The font file cannot be read (404).');
    await expect(source.reducedFace('no-such-font', 'bold')).rejects.toThrow('The reduced font no-such-font has no bold face.');
  });
});
