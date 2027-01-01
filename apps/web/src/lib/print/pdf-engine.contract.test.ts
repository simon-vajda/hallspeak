import { Document, Font, Page, renderToBuffer, Text, View } from '@react-pdf/renderer';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { type ComponentProps, createElement as h } from 'react';
import { beforeAll, describe, expect, it } from 'vitest';
import { PrintDocument } from '@/components/print/print-document';
import { fitPage } from './fit';
import { loadPrintFonts, PRINT_FONT_STACK, registerPrintFonts } from './fonts';
import { type LayoutPosition, readLayoutPositions } from './layout-positions';
import { createPrintMetrics } from './measure';
import {
  originalTexts,
  PRINT_TEMPLATES,
  type PrintTemplate,
  type PrintTexts,
  TEMPLATE_FIELDS,
} from './texts';
import { A4 } from './units';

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

const ADDRESS = 'listen.example.org';

const TEXTS = originalTexts({
  name: 'Sunday Service',
  description: 'Everyone is welcome to stay for coffee afterwards.',
  channels: ['English', 'Українська'].map((name) => ({
    name,
    enabled: true,
    hidden: false,
    kind: 'interpreted' as const,
  })),
});

async function print(template: PrintTemplate, texts: PrintTexts) {
  let positions: LayoutPosition[] = [];
  const fitted = fitPage(template, texts, ADDRESS, createPrintMetrics());
  const document = h(PrintDocument, {
    template,
    title: texts.eventName,
    fitted,
    url: `https://${ADDRESS}/events/481209`,
    pin: '481\u00a0209',
    address: ADDRESS,
    onPositions: (found) => {
      positions = found;
    },
  } satisfies ComponentProps<typeof PrintDocument>);
  const buffer = await renderToBuffer(document as Parameters<typeof renderToBuffer>[0]);
  const pdf = buffer.toString('latin1');
  const size = pdf.match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/);
  return {
    data: new Uint8Array(buffer),
    fitted,
    positions,
    pages: pdf.match(/\/Type \/Page\b/g)?.length,
    width: Number(size?.[1]),
    height: Number(size?.[2]),
  };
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

  it('has every fixed character the templates print', () => {
    expect(createPrintMetrics().missing('481\u00a0209 Hallspeak …')).toEqual([]);
    expect(createPrintMetrics().missing('Українська őű ع')).toEqual(['ع']);
  });
});

describe.each(PRINT_TEMPLATES)('the %s', (template) => {
  const [short, long] = [A4.short, A4.long];
  const copies = template === 'cards' ? 4 : 1;

  it.each([
    ['two languages', TEXTS],
    ['one language', { ...TEXTS, languages: [{ name: 'English', aiVoice: false }] }],
    [
      'the longest event the server accepts',
      { ...TEXTS, eventName: 'Long name '.repeat(12), description: 'Long text '.repeat(200) },
    ],
  ])('is one A4 page with every text placed on it, for %s', async (_, texts) => {
    const { positions, pages, width, height } = await print(template, texts);

    expect(pages).toBe(1);
    expect([width, height].map(Math.round)).toEqual(
      (template === 'sign' ? [long, short] : [short, long]).map(Math.round),
    );

    const listed = texts.languages.length > 1;
    for (const field of TEMPLATE_FIELDS[template]) {
      const placed = positions.filter((position) => position.field === field);
      expect(placed).toHaveLength(field === 'languages' && !listed ? 0 : copies);
      for (const { x, y, width: w, height: tall } of placed) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(x + w).toBeLessThanOrEqual(width);
        expect(y + tall).toBeLessThanOrEqual(height);
      }
    }
  });
});

describe('the printed text', () => {
  async function read(data: Uint8Array<ArrayBuffer>) {
    const page = await (await getDocument({ data }).promise).getPage(1);
    const { items } = await page.getTextContent();
    return items.map((item) => ('str' in item ? item.str : '')).join('');
  }
  const bare = (text: string) => text.replace(/\s+/g, '');

  it.each(PRINT_TEMPLATES)(
    'loses nothing on the %s at any size a list shrinks to',
    async (template) => {
      for (let count = 2; count <= 9; count += 1) {
        const languages = Array.from({ length: count }, (_, i) => ({
          name: `Français ${i}`,
          aiVoice: i % 2 === 1,
        }));
        const { data, fitted } = await print(template, {
          ...TEXTS,
          eventName: 'Name '.repeat(24),
          languages,
        });
        const listed =
          fitted.languages?.rows.flat().map(({ name, mark }) => name + (mark?.text ?? '')) ?? [];
        const text = bare(await read(data));

        expect(listed.length).toBeGreaterThan(1);
        for (const expected of [...listed, '481209', 'Hallspeak', ADDRESS]) {
          expect(text).toContain(bare(expected));
        }
      }
    },
  );

  it('keeps the PIN on a card whose address text is empty', async () => {
    const { data } = await print('cards', { ...TEXTS, addressLine: '' });

    expect(bare(await read(data)).split('481209')).toHaveLength(5);
  });
});

describe('the cards', () => {
  it('put one copy of a text in each quarter of the sheet', async () => {
    const { positions } = await print('cards', TEXTS);
    const quarters = positions
      .filter(({ field }) => field === 'headline')
      .map(({ x, y }) => `${x > A4.short / 2} ${y > A4.long / 2}`);

    expect(new Set(quarters).size).toBe(4);
  });
});
