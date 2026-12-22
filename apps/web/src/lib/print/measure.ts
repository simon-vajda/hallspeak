import { Font } from '@react-pdf/renderer';
import type { PrintMetrics } from './fit';
import { PRINT_FONT_STACK, type PrintFontWeight } from './fonts';

type FontData = NonNullable<NonNullable<ReturnType<typeof Font.getFont>>['data']>;

/** The renderer's last resort draws nothing useful; its real widths do not matter. */
const FALLBACK = { width: 0.6, ascent: 0.9 };

function stackFor(fontWeight: PrintFontWeight): FontData[] {
  return PRINT_FONT_STACK.map((fontFamily) => {
    const data = Font.getFont({ fontFamily, fontWeight })?.data;
    if (!data) {
      throw new Error(`Print font not loaded: ${fontFamily} ${fontWeight}`);
    }
    return data;
  });
}

/** Splits a text the way the renderer does: each character takes the first font that has it. */
function fontRuns(text: string, stack: FontData[]) {
  const runs: { font: FontData | undefined; text: string }[] = [];
  for (const character of text) {
    const codePoint = character.codePointAt(0) ?? 0;
    const font = stack.find((candidate) => candidate.hasGlyphForCodePoint(codePoint));
    const last = runs.at(-1);
    if (last && last.font === font) {
      last.text += character;
    } else {
      runs.push({ font, text: character });
    }
  }
  return runs;
}

/** Call only once the print fonts are loaded. */
export function createPrintMetrics(): PrintMetrics {
  const stacks = { 400: stackFor(400), 500: stackFor(500), 600: stackFor(600) };
  const widths = new Map<string, number>();

  return {
    width(text, weight) {
      const key = `${weight}${text}`;
      const known = widths.get(key);
      if (known !== undefined) {
        return known;
      }
      const width = fontRuns(text, stacks[weight]).reduce(
        (sum, run) =>
          sum +
          (run.font
            ? run.font.layout(run.text).advanceWidth / run.font.unitsPerEm
            : run.text.length * FALLBACK.width),
        0,
      );
      widths.set(key, width);
      return width;
    },
    ascent(text, weight) {
      return fontRuns(text, stacks[weight]).reduce(
        (highest, { font }) =>
          Math.max(highest, font ? font.ascent / font.unitsPerEm : FALLBACK.ascent),
        0,
      );
    },
    missing(text) {
      const lost = fontRuns(text, stacks[400])
        .filter((run) => run.font === undefined)
        .flatMap((run) => [...run.text])
        .filter((character) => character.trim() !== '');
      return [...new Set(lost)];
    },
  };
}
