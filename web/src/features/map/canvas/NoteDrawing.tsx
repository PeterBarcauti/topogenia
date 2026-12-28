// NoteDrawing.tsx
// One layer of the workshop notes in a view of React Flow (3.6, lot 13), drawn by the drawing of the image SVG: what the image captured and the presentation share; it takes no click.

import { useCallback } from 'react';

/** The pieces of SVG read as XML and put in the page as elements: never as the HTML of the page; `drawn` is told of the layer once it holds them. */
export function NoteDrawing({ className, language, pieces, silent = false, drawn }: {
  className: string; language: string; pieces: string; silent?: boolean; drawn?: (layer: SVGSVGElement) => void;
}) {
  const draw = useCallback((layer: SVGSVGElement | null) => {
    if (layer === null) return;
    const drawing = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg">${pieces}</svg>`, 'image/svg+xml');
    layer.replaceChildren(...[...drawing.documentElement.childNodes].map((node) => document.importNode(node, true)));
    drawn?.(layer);
  }, [pieces, drawn]);
  return <svg ref={draw} className={className} lang={language} {...(silent ? { 'aria-hidden': true } : {})} />;
}
