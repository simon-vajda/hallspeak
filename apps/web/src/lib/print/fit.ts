import { AI_VOICE_LABEL } from '@hallspeak/client-core/channel';
import { type LanguagesBox, STACKS, type TextBox } from './boxes';
import type { PrintFontWeight } from './fonts';
import {
  editableFields,
  fillAddress,
  type PrintField,
  type PrintLanguage,
  type PrintTemplate,
  type PrintTexts,
  type TextField,
} from './texts';

/** Measurements of the fonts the page is printed with, in ems. */
export type PrintMetrics = {
  width: (text: string, weight: PrintFontWeight) => number;
  ascent: (text: string, weight: PrintFontWeight) => number;
  /** The characters no font in the stack can draw, each once. */
  missing: (text: string) => string[];
};

type FittedLine = { text: string; ascent: number };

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

type LanguageChip = {
  name: string;
  width: number;
  /** What stands after the name of an AI voice, and where in the chip it starts. */
  mark: { text: string; size: number; left: number } | null;
};

export type FittedLanguages = {
  size: number;
  height: number;
  gap: number;
  rows: LanguageChip[][];
  /** The last language printed in full before the list was cut. */
  stopsAt: string | null;
  /** A single name was too wide for the page and lost its end. */
  shortened: boolean;
  /** The mark of the AI voices was too wide and lost its end. */
  markShortened: boolean;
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
  mark: 0.76,
  markGap: 0.36,
} as const;

/** Small print on a card is read at arm's length, so the mark shrinks no further than this. */
const SMALLEST_MARK = 10.5;
/** What a mark too long for its chip may take of it, so that a name still stands before it. */
const MARK_SHARE = 0.5;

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

type MarkedLanguage = { name: string; mark: string | null };

function markSize(size: number) {
  return Math.min(size, Math.max(CHIP.mark * size, SMALLEST_MARK));
}

function markWidth(mark: string, size: number, metrics: PrintMetrics) {
  return metrics.width(mark, 500) * markSize(size);
}

function fitChip(
  { name, mark }: MarkedLanguage,
  size: number,
  metrics: PrintMetrics,
): LanguageChip {
  const nameEnd = (metrics.width(name, 600) + name.length * CHIP.tracking + CHIP.paddingX) * size;
  if (mark === null) {
    return { name, width: nameEnd + CHIP.paddingX * size, mark: null };
  }
  const left = nameEnd + CHIP.markGap * size;
  return {
    name,
    width: left + markWidth(mark, size, metrics) + CHIP.paddingX * size,
    mark: { text: mark, size: markSize(size), left },
  };
}

function chipRows(
  languages: MarkedLanguage[],
  size: number,
  width: number,
  metrics: PrintMetrics,
): LanguageChip[][] {
  const rows: LanguageChip[][] = [[]];
  let x = (CHIP.icon + CHIP.iconMargin) * size;
  for (const language of languages) {
    const chip = fitChip(language, size, metrics);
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
  languages: PrintLanguage[],
  mark: string,
  box: LanguagesBox,
  shrink: number,
  metrics: PrintMetrics,
): Omit<FittedLanguages, 'gap'> {
  const height = box.height * shrink + 0.5;
  const marked = languages.map(({ name, aiVoice }) => ({ name, mark: aiVoice ? mark : null }));
  // The icon opens the first row, so a chip that fits beside it fits anywhere.
  const chipRoom = (size: number) =>
    box.width * USABLE_WIDTH - (CHIP.icon + CHIP.iconMargin + CHIP.gap) * size;

  for (let size = Math.max(box.min, box.max * shrink); size >= box.min; size -= 0.5) {
    const rows = chipRows(marked, size, box.width, metrics);
    if (
      rowsHeight(rows, size) <= height &&
      rows.flat().every((chip) => chip.width <= chipRoom(size))
    ) {
      return {
        size,
        height: rowsHeight(rows, size),
        rows,
        stopsAt: null,
        shortened: false,
        markShortened: false,
      };
    }
  }

  const size = box.min;
  const fits = (language: MarkedLanguage) =>
    fitChip(language, size, metrics).width <= chipRoom(size);
  const fitsAsMark = (text: string) =>
    markWidth(text, size, metrics) <= chipRoom(size) * MARK_SHARE;
  // One mark for the whole list, and only where it leaves some name no room.
  const markShortened = !fitsAsMark(mark) && !marked.every(fits);
  const shortMark = markShortened
    ? prefixThatFits(mark, (part) => fitsAsMark(part + ELLIPSIS)) + ELLIPSIS
    : mark;
  let shortened = false;
  const whole = marked.map((language) => {
    const chip = { ...language, mark: language.mark === null ? null : shortMark };
    if (fits(chip)) {
      return chip;
    }
    shortened = true;
    const name = prefixThatFits(chip.name, (part) => fits({ ...chip, name: part + ELLIPSIS }));
    return { ...chip, name: name + ELLIPSIS };
  });
  const allRows = chipRows(whole, size, box.width, metrics);
  if (rowsHeight(allRows, size) <= height) {
    return {
      size,
      height: rowsHeight(allRows, size),
      rows: allRows,
      stopsAt: null,
      shortened,
      markShortened,
    };
  }

  let list = whole;
  const more = { name: ELLIPSIS, mark: null };
  let rows = chipRows([...list, more], size, box.width, metrics);
  while (list.length > 1 && rowsHeight(rows, size) > height) {
    list = list.slice(0, -1);
    rows = chipRows([...list, more], size, box.width, metrics);
  }
  return {
    size,
    height: rowsHeight(rows, size),
    rows,
    stopsAt: list.at(-1)?.name ?? null,
    shortened: false,
    markShortened,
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
  const languages = texts.languages
    .map((language) => ({ ...language, name: clean(language.name) }))
    .filter(({ name }) => name);
  const mark = clean(texts.aiMark).replace(/\s+/g, ' ') || AI_VOICE_LABEL;
  const single = languages.length === 1;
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
          if (languages.length < 2) {
            continue;
          }
          const gap = takeGap();
          page.languages = { ...fitLanguages(languages, mark, box, shrink, metrics), gap };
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

  const listed = languages.length > 1 ? languages.map(({ name }) => name).join('') : '';
  for (const field of editableFields(template, languages)) {
    const printed = field === 'languages' ? listed : texts[field];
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
  const cutList = languages !== null && (languages.stopsAt !== null || languages.shortened);
  return cutTexts + (cutList ? 1 : 0) + (languages?.markShortened ? 1 : 0);
}
