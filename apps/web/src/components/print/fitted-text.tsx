import { Text, View } from '@react-pdf/renderer';
import type { ReactNode } from 'react';
import { LanguagesIcon } from '@/components/print/languages-icon';
import type { FittedText as Fitted } from '@/lib/print/fit';
import type { PrintFontWeight } from '@/lib/print/fonts';
import { PRINT_PALETTE } from '@/lib/print/palette';
import { px } from '@/lib/print/units';

/** Space Grotesk's vertical metrics in ems; every line sits as if set in it. */
const ASCENT = 0.984;
const DESCENT = 0.292;

/** The renderer puts a line's ascent at its top edge, where CSS shares the leading both ways. */
function baselineShift(lineHeight: number, ascent = ASCENT) {
  return (lineHeight + ASCENT - DESCENT) / 2 - ascent;
}

/** Puts a smaller line on the baseline of a larger one set at `top`. */
export function topOnBaseline(top: number, size: number, smaller: number, lineHeight: number) {
  return top + ((lineHeight + ASCENT - DESCENT) / 2) * (size - smaller);
}

/**
 * One line of text, placed on its baseline inside a parent of the line's own size. It runs in a
 * box far wider than that parent: sized to its text, a rounding error is enough for the renderer
 * to break the line and print nothing.
 */
export function PrintedLine({
  children,
  top = 0,
  left = 0,
  width,
  size,
  weight,
  tracking,
  lineHeight,
  ascent,
  align = 'left',
  color,
}: {
  children: ReactNode;
  top?: number;
  left?: number;
  /** Of the parent, or of the part of it that starts at `left`. */
  width: number;
  size: number;
  weight: PrintFontWeight;
  tracking: number;
  lineHeight: number;
  ascent?: number;
  align?: 'left' | 'center' | 'right';
  color?: string;
}) {
  const offset = { left: 0, center: -width, right: -2 * width }[align];

  return (
    <Text
      style={{
        position: 'absolute',
        top: px(top + baselineShift(lineHeight, ascent) * size),
        left: px(left + offset),
        width: px(width * 3),
        textAlign: align,
        color,
        fontSize: px(size),
        fontWeight: weight,
        letterSpacing: px(tracking * size),
        lineHeight,
      }}
    >
      {children}
    </Text>
  );
}

/** Text no one can edit: the PIN and the product name. */
export function FixedText({
  children,
  size,
  tracking,
  width,
  align,
}: {
  children: string;
  size: number;
  tracking: number;
  width: number;
  align?: 'left' | 'center' | 'right';
}) {
  return (
    <View style={{ width: px(width), height: px(size) }}>
      <PrintedLine
        width={width}
        size={size}
        weight={600}
        tracking={tracking}
        lineHeight={1}
        align={align}
      >
        {children}
      </PrintedLine>
    </View>
  );
}

/** Prints the lines the fitting decided on, each on its own. */
export function FittedText({
  fitted,
  color = PRINT_PALETTE.ink,
  align = 'left',
  address,
}: {
  fitted: Fitted | undefined;
  color?: string;
  align?: 'left' | 'center';
  /** Set in the ink colour and semibold wherever it appears, with the rest regular. */
  address?: string;
}) {
  if (!fitted) {
    return null;
  }
  const { box, size, lines, icon, gap } = fitted;

  const text = (
    <View
      id={box.field}
      style={{
        width: px(box.width),
        height: px(fitted.height),
        marginTop: icon ? 0 : px(gap),
      }}
    >
      {lines.map((line, index) => (
        <PrintedLine
          // biome-ignore lint/suspicious/noArrayIndexKey: a line has no identity beyond its place
          key={index}
          top={index * box.lineHeight * size}
          width={box.width}
          size={size}
          weight={address ? 400 : box.weight}
          tracking={box.tracking}
          lineHeight={box.lineHeight}
          ascent={line.ascent}
          align={align}
          color={color}
        >
          {address ? <Emphasised text={line.text} address={address} /> : line.text}
        </PrintedLine>
      ))}
    </View>
  );

  if (!icon) {
    return text;
  }
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: px(icon.gap),
        marginTop: px(gap),
      }}
    >
      <LanguagesIcon size={icon.size} />
      {text}
    </View>
  );
}

function Emphasised({ text, address }: { text: string; address: string }) {
  const parts = text.split(address);
  return parts.map((part, index) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: a part has no identity beyond its place
    <Text key={index}>
      {part}
      {index < parts.length - 1 ? (
        <Text style={{ color: PRINT_PALETTE.ink, fontWeight: 600 }}>{address}</Text>
      ) : null}
    </Text>
  ));
}
