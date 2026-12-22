import { Font } from '@react-pdf/renderer';

const FAMILIES = [
  { name: 'space-grotesk', subsets: ['latin', 'latin-ext', 'vietnamese'] },
  {
    name: 'noto-sans',
    subsets: ['latin', 'latin-ext', 'vietnamese', 'cyrillic', 'cyrillic-ext', 'greek', 'greek-ext'],
  },
] as const;

export const PRINT_FONT_WEIGHTS = [400, 500, 600] as const;

export type PrintFontWeight = (typeof PRINT_FONT_WEIGHTS)[number];

/** One family per subset file: the renderer takes the first in the stack that has the glyph. */
export const PRINT_FONT_STACK: string[] = FAMILIES.flatMap(({ name, subsets }) =>
  subsets.map((subset) => `${name}-${subset}`),
);

let registered = false;

/**
 * `sourceFor` receives a file name such as `noto-sans-greek-400-normal.woff`. In a browser it
 * must answer with an absolute URL: the renderer opens anything else as a local file.
 */
export function registerPrintFonts(sourceFor: (fileName: string) => string) {
  if (registered) {
    return;
  }
  for (const family of PRINT_FONT_STACK) {
    Font.register({
      family,
      fonts: PRINT_FONT_WEIGHTS.map((fontWeight) => ({
        src: sourceFor(`${family}-${fontWeight}-normal.woff`),
        fontWeight,
      })),
    });
  }
  Font.registerHyphenationCallback((word) => [word]);
  registered = true;
}

/** The renderer loads the whole stack for any text; loading it first makes it measurable too. */
export async function loadPrintFonts() {
  await Promise.all(
    PRINT_FONT_STACK.flatMap((fontFamily) =>
      PRINT_FONT_WEIGHTS.map((fontWeight) => Font.load({ fontFamily, fontWeight })),
    ),
  );
}
