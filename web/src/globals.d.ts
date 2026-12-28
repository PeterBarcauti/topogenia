// globals.d.ts
// The values that the build writes into the bundle (vite.config.ts `define`), and the modules it serves from the language files (`virtual:language-data`) and from the fonts of the PDF (`virtual:font-coverage`, `virtual:pdf-fonts`).

/** The version of the application, from package.json (B-0-10). */
declare const __APP_VERSION__: string;

/** The day of the release of the version, `yyyy-mm-dd` without hour, from package.json (ADR 111). */
declare const __APP_RELEASE_DATE__: string;

/**
 * ADR 134, 149: the extract of the languages, served by web/scripts/languageExtract.ts: for each language file, under
 * its name without `.json`, its section locale whole and the texts web/src/shared/i18n/languageData.ts lists, nested as
 * in the file.
 */
declare module 'virtual:language-data' {
  type Texts = { readonly [key: string]: string | Texts };
  const extract: { readonly [language: string]: Texts | undefined };
  export default extract;
}

/**
 * ADR 139, 148: the table of the characters each font of the PDF carries as jsPDF writes them, served by
 * web/scripts/fontCoverage.ts: under the name of the font, the ranges of its characters, the first and the last code
 * point of each, in order.
 */
declare module 'virtual:font-coverage' {
  const coverage: { readonly [font: string]: readonly (readonly [number, number])[] | undefined };
  export default coverage;
}

/**
 * ADR 139, 154: the faces of the fonts of the PDF reduced at the build, served by the plugin of web/vite.config.ts:
 * under the id of each reduced font, its regular and its bold face, each with its name in the document and the address
 * it is read from, a file of the built interface (in development and in the tests, the bytes themselves).
 */
declare module 'virtual:pdf-fonts' {
  interface ReducedFace {
    readonly name: string;
    readonly address: string;
  }
  const faces: { readonly [font: string]: { readonly regular: ReducedFace; readonly bold: ReducedFace } | undefined };
  export default faces;
}
