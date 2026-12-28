// pdfFonts.ts
// The faces of Inter for the PDF (AR-52): the TrueType files of the package inter-font, served with the application and read only when a PDF is made; the source of the fonts of a PDF, which reads a face of a reduced font only when a document asks it, at the address the build gives it, once a face (ADR 154, point 4).

import boldAddress from 'inter-font/ttf/Inter-Bold.ttf?url';
import regularAddress from 'inter-font/ttf/Inter-Regular.ttf?url';
import type { PdfFonts, PdfFontSource } from './pdf.ts';

/** The bytes turned into characters by slices: one call per byte would overflow the stack of the arguments. */
const SLICE = 0x8000;

/** The bytes of a file as the binary string jsPDF keeps in its files: one character a byte. */
export function binaryString(bytes: Uint8Array): string {
  let text = '';
  for (let start = 0; start < bytes.length; start += SLICE) text += String.fromCharCode(...bytes.subarray(start, start + SLICE));
  return text;
}

/** A file of the application, from its own address (`connect-src 'self'` of the policy of the host). */
async function read(address: string): Promise<string> {
  const reply = await fetch(address);
  if (!reply.ok) throw new Error(`The font file cannot be read (${String(reply.status)}).`);
  return binaryString(new Uint8Array(await reply.arrayBuffer()));
}

/** Both faces, read when a PDF is made: the files are not loaded with the application (B-0-04). */
export async function pdfFonts(): Promise<PdfFonts> {
  const [regular, bold] = await Promise.all([read(regularAddress), read(boldAddress)]);
  return { regular, bold };
}

/**
 * The source of the fonts of a PDF: the faces of Inter, read now; a face of a reduced font read when the document asks it,
 * at the address of the application the build gives it (`virtual:pdf-fonts`), once a face. A face that cannot be read
 * fails the PDF, as a face of Inter does.
 */
export async function pdfFontSource(): Promise<PdfFontSource> {
  const inter = await pdfFonts();
  const asked = new Map<string, Promise<string>>();
  const reducedFace = (font: string, face: keyof PdfFonts): Promise<string> => {
    const key = `${font}/${face}`;
    const known = asked.get(key);
    if (known !== undefined) return known;
    const file = (async () => {
      const { default: faces } = await import('virtual:pdf-fonts');
      const address = faces[font]?.[face].address;
      if (address === undefined) throw new Error(`The reduced font ${font} has no ${face} face.`);
      return read(address);
    })();
    asked.set(key, file);
    // A face that could not be read is read again when asked again.
    file.catch(() => asked.delete(key));
    return file;
  };
  return { ...inter, reducedFace };
}
