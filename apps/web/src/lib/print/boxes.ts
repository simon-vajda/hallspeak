import type { PrintFontWeight } from './fonts';
import type { PrintTemplate, TextField } from './texts';

/** Lengths are CSS pixels at 96 per inch, the unit the templates are laid out in. */
export type TextBox = {
  field: TextField;
  width: number;
  height: number;
  /** Largest and smallest font size. */
  max: number;
  min: number;
  /** Largest font size when exactly one language is printed. */
  singleMax?: number;
  /** The languages icon that stands beside this text when exactly one language is printed. */
  singleIcon?: { size: number; gap: number };
  lineHeight: number;
  tracking: number;
  weight: PrintFontWeight;
  gap: number;
  /** Line breaks typed for a sheet have no room here and read as spaces. */
  flat?: boolean;
  /** Breaks into lines of similar length rather than filling each one. */
  balanced?: boolean;
};

export type LanguagesBox = {
  field: 'languages';
  width: number;
  height: number;
  max: number;
  min: number;
  gap: number;
};

/** Texts that share a height: a long one takes room from its neighbours before it is cut. */
export type Stack = { available: number; boxes: (TextBox | LanguagesBox)[] };

/** The PIN's line on a card. It is not part of any text, so no wording can push it out. */
export const CARD_PIN_HEIGHT = 22;

const CARD_STACK_HEIGHT = 200;

export const STACKS: Record<PrintTemplate, Stack[]> = {
  poster: [
    {
      available: 460,
      boxes: [
        {
          field: 'eventName',
          width: 682,
          height: 82,
          max: 34,
          min: 16,
          lineHeight: 1.2,
          tracking: -0.03,
          weight: 600,
          gap: 0,
        },
        {
          field: 'description',
          width: 682,
          height: 53,
          max: 18,
          min: 14,
          lineHeight: 1.45,
          tracking: 0,
          weight: 400,
          gap: 6,
        },
        {
          field: 'headline',
          width: 682,
          height: 246,
          max: 104,
          singleMax: 128,
          min: 34,
          lineHeight: 0.96,
          tracking: -0.05,
          weight: 600,
          gap: 28,
        },
        {
          field: 'subheading',
          width: 682,
          height: 66,
          max: 25,
          min: 15,
          singleIcon: { size: 40, gap: 14 },
          lineHeight: 1.3,
          tracking: -0.02,
          weight: 500,
          gap: 22,
        },
        { field: 'languages', width: 682, height: 104, max: 25, min: 12, gap: 18 },
      ],
    },
    {
      available: 238,
      boxes: [
        {
          field: 'scanTitle',
          width: 336,
          height: 95,
          max: 46,
          min: 22,
          lineHeight: 1.03,
          tracking: -0.045,
          weight: 600,
          gap: 0,
        },
        {
          field: 'scanText',
          width: 336,
          height: 110,
          max: 19,
          min: 13,
          lineHeight: 1.42,
          tracking: 0,
          weight: 400,
          gap: 11,
        },
        {
          field: 'addressLine',
          width: 336,
          height: 76,
          max: 17,
          min: 12,
          lineHeight: 1.45,
          tracking: 0,
          weight: 600,
          gap: 0,
          balanced: true,
        },
      ],
    },
    {
      available: 118,
      boxes: [
        {
          field: 'appText',
          width: 270,
          height: 118,
          max: 16,
          min: 11,
          lineHeight: 1.45,
          tracking: 0,
          weight: 400,
          gap: 0,
        },
      ],
    },
  ],
  sign: [
    {
      available: 206,
      boxes: [
        {
          field: 'scanTitle',
          width: 400,
          height: 118,
          max: 56,
          min: 24,
          lineHeight: 1.03,
          tracking: -0.045,
          weight: 600,
          gap: 0,
          balanced: true,
        },
        {
          field: 'scanText',
          width: 400,
          height: 90,
          max: 21,
          min: 13,
          lineHeight: 1.4,
          tracking: 0,
          weight: 400,
          gap: 0,
          balanced: true,
        },
      ],
    },
    {
      available: 396,
      boxes: [
        {
          field: 'eventName',
          width: 527,
          height: 68,
          max: 28,
          min: 15,
          lineHeight: 1.2,
          tracking: -0.03,
          weight: 600,
          gap: 0,
        },
        {
          field: 'description',
          width: 527,
          height: 50,
          max: 17,
          min: 13,
          lineHeight: 1.45,
          tracking: 0,
          weight: 400,
          gap: 4,
        },
        {
          field: 'headline',
          width: 527,
          height: 200,
          max: 82,
          singleMax: 104,
          min: 30,
          lineHeight: 0.96,
          tracking: -0.05,
          weight: 600,
          gap: 30,
        },
        {
          field: 'subheading',
          width: 527,
          height: 58,
          max: 22,
          min: 14,
          singleIcon: { size: 36, gap: 11 },
          lineHeight: 1.3,
          tracking: -0.02,
          weight: 500,
          gap: 20,
        },
        { field: 'languages', width: 527, height: 92, max: 22, min: 12, gap: 16 },
      ],
    },
    {
      available: 76,
      boxes: [
        {
          field: 'addressLine',
          width: 290,
          height: 76,
          max: 17,
          min: 12,
          lineHeight: 1.45,
          tracking: 0,
          weight: 600,
          gap: 0,
          balanced: true,
        },
      ],
    },
    {
      available: 114,
      boxes: [
        {
          field: 'appText',
          width: 226,
          height: 114,
          max: 16,
          min: 11,
          lineHeight: 1.4,
          tracking: 0,
          weight: 400,
          gap: 0,
        },
      ],
    },
  ],
  cards: [
    {
      available: CARD_STACK_HEIGHT - CARD_PIN_HEIGHT,
      boxes: [
        {
          field: 'eventName',
          width: 329,
          height: 38,
          max: 15,
          min: 11,
          lineHeight: 1.25,
          tracking: 0,
          weight: 500,
          gap: 0,
        },
        {
          field: 'headline',
          width: 329,
          height: 64,
          max: 30,
          singleMax: 40,
          min: 16,
          lineHeight: 1.05,
          tracking: -0.045,
          weight: 600,
          gap: 5,
          flat: true,
          balanced: true,
        },
        { field: 'languages', width: 329, height: 60, max: 14, min: 10, gap: 10 },
        {
          field: 'cardTitle',
          width: 329,
          height: 44,
          max: 18,
          min: 12,
          lineHeight: 1.2,
          tracking: -0.03,
          weight: 600,
          gap: 0,
        },
        {
          field: 'cardText',
          width: 329,
          height: 41,
          max: 14,
          min: 11,
          lineHeight: 1.45,
          tracking: 0,
          weight: 400,
          gap: 4,
        },
        {
          field: 'addressLine',
          width: 329,
          height: 41,
          max: 14,
          min: 11,
          lineHeight: 1.45,
          tracking: 0,
          weight: 600,
          gap: 1,
          balanced: true,
        },
      ],
    },
    {
      available: 88,
      boxes: [
        {
          field: 'cardApp',
          width: 124,
          height: 88,
          max: 13,
          min: 10,
          lineHeight: 1.35,
          tracking: 0,
          weight: 400,
          gap: 0,
        },
      ],
    },
  ],
};
