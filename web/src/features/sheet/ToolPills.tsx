// ToolPills.tsx
// The tools of a step as pills (essai J10): each one in its tint, read at a glance in the head of its section, folded or not, and in the sheet read; read in another language, each in the tint of its name of origin, with its mark and the correction of its translation (3.6, lot 13).

import { useTextLanguage } from '../../shared/i18n/textLanguage.ts';
import type { SheetTool } from './model/translated.ts';
import { toolTint } from './model/tools.ts';
import { hasMarks, TextMarks } from './translation/TextMarks.tsx';

/** The pills of the tools, in the order of the field, in the language they are typed in when it is given; nothing drawn without a tool. */
export function ToolPills({ tools, language }: { tools: readonly string[]; language?: string | undefined }) {
  if (tools.length === 0) return null;
  return (
    <span className="tool-pills" lang={language} data-testid="sheet-tool-pills">
      {tools.map((tool, index) => <span key={`${String(index)}-${tool}`} className={`tool-pill is-tint-${String(toolTint(tool))}`}><bdi>{tool}</bdi></span>)}
    </span>
  );
}

/** The pills of the tools read in the language shown: that language declared once for all when nothing follows any of them, else by each, for one may lack a translation. */
export function ShownToolPills({ tools }: { tools: readonly SheetTool[] }) {
  const tag = useTextLanguage();
  const [first] = tools;
  if (first === undefined) return null;
  const whole = tools.every((tool) => !hasMarks(tool) && tool.shown.language === first.shown.language);
  return (
    <span className="tool-pills" lang={whole ? tag(first.shown.language) : undefined} data-testid="sheet-tool-pills">
      {tools.map((tool, index) => (
        <span key={`${String(index)}-${tool.name}`} className={`tool-pill is-tint-${String(toolTint(tool.name))}`}>
          <bdi lang={whole ? undefined : tag(tool.shown.language)}>{tool.shown.text}</bdi>
          <TextMarks text={tool} label={tool.name} compact />
        </span>
      ))}
    </span>
  );
}
