import { Document, Font, Page, renderToBuffer, Text, View } from '@react-pdf/renderer';
import { createElement as h } from 'react';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadPrintFonts, PRINT_FONT_STACK, registerPrintFonts } from './fonts';
import { readLayoutPositions } from './layout-positions';

const FONTS = decodeURIComponent(
  new URL('../../../node_modules/@fontsource', import.meta.url).pathname,
);

function fontPath(fileName: string) {
  const family = fileName.startsWith('noto-sans') ? 'noto-sans' : 'space-grotesk';
  return `${FONTS}/${family}/files/${fileName}`;
}

function familyFor(character: string) {
  return PRINT_FONT_STACK.find((fontFamily) =>
    Font.getFont({ fontFamily, fontWeight: 400 })?.data?.hasGlyphForCodePoint(
      character.codePointAt(0) ?? 0,
    ),
  );
}

beforeAll(async () => {
  registerPrintFonts(fontPath);
  await loadPrintFonts();
});

describe('the PDF renderer', () => {
  it('reports the absolute position and size of a nested text', async () => {
    let layout: unknown;
    const document = h(
      Document,
      {
        onRender: (result) => {
          layout = (result as Record<string, unknown>)._INTERNAL__LAYOUT__DATA_;
        },
      },
      h(
        Page,
        { size: 'A4', style: { padding: 10 } },
        h(
          View,
          { style: { padding: 20 } },
          h(Text, { id: 'headline', style: { width: 200, height: 30 } }, 'Listen'),
        ),
      ),
    );
    const buffer = await renderToBuffer(document);

    expect(buffer.subarray(0, 5).toString()).toBe('%PDF-');
    expect(readLayoutPositions(layout)).toEqual([
      { field: 'headline', x: 30, y: 30, width: 200, height: 30 },
    ]);
  });

  it('falls back to the subset that has the glyph', () => {
    expect(familyFor('e')).toBe('space-grotesk-latin');
    expect(familyFor('ő')).toBe('space-grotesk-latin-ext');
    expect(familyFor('Ж')).toBe('noto-sans-cyrillic');
    expect(familyFor('Ω')).toBe('noto-sans-greek');
    expect(familyFor('ع')).toBeUndefined();
  });
});
