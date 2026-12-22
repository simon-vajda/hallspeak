import { type LanguagesBox, STACKS, type TextBox } from './boxes';
import type { PrintFontWeight } from './fonts';
import {
  fillAddress,
  type PrintField,
  type PrintTemplate,
  type PrintTexts,
  printedLanguages,
  TEMPLATE_FIELDS,
  type TextField,
} from './texts';

/** Measurements of the fonts the page is printed with, in ems. */
export type PrintMetrics = {
  width: (text: string, weight: PrintFontWeight) => number;
  ascent: (text: string, weight: PrintFontWeight) => number;
  /** The characters no font in the stack can draw, each once. */
  missing: (text: string) => string[];
};

export type FittedLine = { text: string; ascent: number };

export type FittedText = {
  box: TextBox;
  size: number;
  height: number;
  gap: number;
  lines: FittedLine[];
  icon: { size: number; gap: number } | null;
  /** The last words printed before the cut, or null when the whole text fits. */
  stopsAt: string | null;
};

export type FittedLanguages = {
  size: number;
  height: number;
  gap: number;
  rows: { name: string; width: number }[][];
  /** The last language printed in full before the list was cut. */
  stopsAt: string | null;
  /** A single name was too wide for the page and lost its end. */
  shortened: boolean;
};

export type FittedPage = {
  texts: Partial<Record<TextField, FittedText>>;
  languages: FittedLanguages | null;
  missing: Partial<Record<PrintField, string[]>>;
};

/** Chip geometry in ems of the list's own size. */
export const CHIP = {
  paddingX: 0.88,
  paddingY: 0.36,
  lineHeight: 1.2,
  tracking: -0.02,
  gap: 0.4,
  icon: 1.6,
  iconMargin: 0.2,
} as const;

const CHIP_HEIGHT = CHIP.lineHeight + 2 * CHIP.paddingY;

/** Lines are broken a little early, so rounding in the renderer never makes one spill. */
const USABLE_WIDTH = 0.985;

const SHRINK_STEP = 0.04;
const SMALLEST_SHRINK = 0.38;
const SMALLEST_GAP_SHRINK = 0.6;
const ELLIPSIS = '…';
const WORDS_IN_WARNING = 4;

function clean(text: string): string {
  return text
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, ' ')
    .replace(/(?!\n)(?:[\p{Cc}\p{Cf}]|[\u{fe00}-\u{fe0f}])/gu, '')
    .trim();
}

function widthAt(text: string, size: number, box: TextBox, metrics: PrintMetrics): number {
  return (metrics.width(text, box.weight) + text.length * box.tracking) * size;
}

/** How many characters of `text` fit in `room`, never splitting a surrogate pair. */
function prefixThatFits(text: string, fits: (prefix: string) => boolean): string {
  const characters = [...text];
  let low = 1;
  let high = characters.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (fits(characters.slice(0, middle).join(''))) {
      low = middle;
    } else {
      high = middle - 1;
    }
  }
  return characters.slice(0, low).join('');
}

function wrap(text: string, size: number, width: number, box: TextBox, metrics: PrintMetrics) {
  const room = width * USABLE_WIDTH;
  const space = widthAt(' ', size, box, metrics);
  const lines: string[] = [];
  let broken = false;

  for (const paragraph of text.split('\n')) {
    let line = '';
    let lineWidth = 0;
    for (const word of paragraph.split(/ +/)) {
      const wordWidth = widthAt(word, size, box, metrics);
      if (line && lineWidth + space + wordWidth <= room) {
        line = `${line} ${word}`;
        lineWidth += space + wordWidth;
        continue;
      }
      if (line) {
        lines.push(line);
      }
      line = word;
      lineWidth = wordWidth;
      while (lineWidth > room) {
        const head = prefixThatFits(line, (part) => widthAt(part, size, box, metrics) <= room);
        if (head === line) {
          break;
        }
        broken = true;
        lines.push(head);
        line = line.slice(head.length);
        lineWidth = widthAt(line, size, box, metrics);
      }
    }
    lines.push(line);
  }
  return { lines, broken };
}

function balance(lines: string[], text: string, size: number, box: TextBox, metrics: PrintMetrics) {
  let best = lines;
  let low = 0;
  let high = box.width;
  while (high - low > 1) {
    const width = (low + high) / 2;
    const attempt = wrap(text, size, width, box, metrics);
    if (!attempt.broken && attempt.lines.length === lines.length) {
      best = attempt.lines;
      high = width;
    } else {
      low = width;
    }
  }
  return best;
}

function cut(lines: string[], box: TextBox, metrics: PrintMetrics) {
  const room = box.width * USABLE_WIDTH;
  const kept = lines.slice(0, -1);
  const last = lines.at(-1) ?? '';
  let end = last.replace(/\s+\S*$/, '').replace(/[\s,.;:]+$/, '');
  while (end && widthAt(end + ELLIPSIS, box.min, box, metrics) > room) {
    end = [...end].slice(0, -1).join('');
  }
  return {
    lines: [...kept, end + ELLIPSIS],
    stopsAt: [...kept, end]
      .join(' ')
      .split(/\s+/)
      .filter(Boolean)
      .slice(-WORDS_IN_WARNING)
      .join(' '),
  };
}

function fitText(text: string, box: TextBox, shrink: number, metrics: PrintMetrics) {
  const height = box.height * shrink + 0.5;
  const largest = Math.max(box.min, box.max * shrink);
  const finish = (size: number, lines: string[], stopsAt: string | null) => ({
    size,
    height: lines.length * size * box.lineHeight,
    lines: lines.map((line) => ({ text: line, ascent: metrics.ascent(line, box.weight) })),
    stopsAt,
  });

  for (let size = largest; size >= box.min; size -= size > 40 ? 1 : 0.5) {
    const { lines, broken } = wrap(text, size, box.width, box, metrics);
    if (!broken && lines.length * size * box.lineHeight <= height) {
      return finish(
        size,
        box.balanced && lines.length > 1 ? balance(lines, text, size, box, metrics) : lines,
        null,
      );
    }
  }

  const { lines } = wrap(text, box.min, box.width, box, metrics);
  const room = Math.max(1, Math.floor(height / (box.min * box.lineHeight)));
  if (lines.length <= room) {
    return finish(box.min, lines, null);
  }
  const shortened = cut(lines.slice(0, room), box, metrics);
  return finish(box.min, shortened.lines, shortened.stopsAt);
}

function chipWidth(name: string, size: number, metrics: PrintMetrics) {
  return (metrics.width(name, 600) + name.length * CHIP.tracking + 2 * CHIP.paddingX) * size;
}

function chipRows(
  names: string[],
  size: number,
  width: number,
  metrics: PrintMetrics,
): FittedLanguages['rows'] {
  const rows: FittedLanguages['rows'] = [[]];
  let x = (CHIP.icon + CHIP.iconMargin) * size;
  for (const name of names) {
    const chip = { name, width: chipWidth(name, size, metrics) };
    if (x + CHIP.gap * size + chip.width > width * USABLE_WIDTH) {
      rows.push([chip]);
      x = chip.width;
    } else {
      rows.at(-1)?.push(chip);
      x += CHIP.gap * size + chip.width;
    }
  }
  return rows;
}

function rowsHeight(rows: unknown[], size: number) {
  return (rows.length * CHIP_HEIGHT + (rows.length - 1) * CHIP.gap) * size;
}

function fitLanguages(
  names: string[],
  box: LanguagesBox,
  shrink: number,
  metrics: PrintMetrics,
): Omit<FittedLanguages, 'gap'> {
  const height = box.height * shrink + 0.5;
  // The icon opens the first row, so a chip that fits beside it fits anywhere.
  const chipRoom = (size: number) =>
    box.width * USABLE_WIDTH - (CHIP.icon + CHIP.iconMargin + CHIP.gap) * size;

  for (let size = Math.max(box.min, box.max * shrink); size >= box.min; size -= 0.5) {
    const rows = chipRows(names, size, box.width, metrics);
    if (
      rowsHeight(rows, size) <= height &&
      names.every((name) => chipWidth(name, size, metrics) <= chipRoom(size))
    ) {
      return { size, height: rowsHeight(rows, size), rows, stopsAt: null, shortened: false };
    }
  }

  const size = box.min;
  const fits = (name: string) => chipWidth(name, size, metrics) <= chipRoom(size);
  const whole = names.map((name) =>
    fits(name) ? name : prefixThatFits(name, (part) => fits(part + ELLIPSIS)) + ELLIPSIS,
  );
  const allRows = chipRows(whole, size, box.width, metrics);
  if (rowsHeight(allRows, size) <= height) {
    return {
      size,
      height: rowsHeight(allRows, size),
      rows: allRows,
      stopsAt: null,
      shortened: true,
    };
  }

  let list = whole;
  let rows = chipRows([...list, ELLIPSIS], size, box.width, metrics);
  while (list.length > 1 && rowsHeight(rows, size) > height) {
    list = list.slice(0, -1);
    rows = chipRows([...list, ELLIPSIS], size, box.width, metrics);
  }
  return {
    size,
    height: rowsHeight(rows, size),
    rows,
    stopsAt: list.at(-1) ?? null,
    shortened: false,
  };
}

/**
 * Decides every size, line break and cut on a page before the renderer sees it, so what is
 * reported beside a field is what the page shows.
 */
export function fitPage(
  template: PrintTemplate,
  texts: PrintTexts,
  address: string,
  metrics: PrintMetrics,
): FittedPage {
  const names = printedLanguages(texts.languages).map(clean).filter(Boolean);
  const single = names.length === 1;
  const page: FittedPage = { texts: {}, languages: null, missing: {} };

  for (const stack of STACKS[template]) {
    for (let shrink = 1; shrink > SMALLEST_SHRINK; shrink -= SHRINK_STEP) {
      let used = 0;
      let first = true;
      for (const box of stack.boxes) {
        const takeGap = () => {
          const gap = first ? 0 : box.gap * Math.max(shrink, SMALLEST_GAP_SHRINK);
          first = false;
          return gap;
        };

        if (box.field === 'languages') {
          if (names.length < 2) {
            continue;
          }
          const gap = takeGap();
          page.languages = { ...fitLanguages(names, box, shrink, metrics), gap };
          used += gap + page.languages.height;
          continue;
        }

        const cleaned = clean(texts[box.field]);
        const flat = box.flat ? cleaned.replace(/\s*\n\s*/g, ' ') : cleaned;
        const text = box.field === 'addressLine' ? fillAddress(flat, address) : flat;
        if (!text) {
          continue;
        }
        const icon = single ? (box.singleIcon ?? null) : null;
        const sized: TextBox = {
          ...box,
          max: single ? (box.singleMax ?? box.max) : box.max,
          width: box.width - (icon ? icon.size + icon.gap : 0),
        };
        const gap = takeGap();
        const fitted = fitText(text, sized, shrink, metrics);
        page.texts[box.field] = { ...fitted, box: sized, gap, icon };
        used += gap + Math.max(fitted.height, icon?.size ?? 0);
      }
      if (used <= stack.available) {
        break;
      }
    }
  }

  for (const field of TEMPLATE_FIELDS[template]) {
    const printed = field === 'languages' ? (names.length > 1 ? names.join('') : '') : texts[field];
    const missing = metrics.missing(clean(printed));
    if (missing.length > 0) {
      page.missing[field] = missing;
    }
  }
  return page;
}

/** How many texts on the page lost their end. */
export function countCuts({ texts, languages }: FittedPage): number {
  const cutTexts = Object.values(texts).filter((text) => text.stopsAt !== null).length;
  return cutTexts + (languages && (languages.stopsAt !== null || languages.shortened) ? 1 : 0);
}
