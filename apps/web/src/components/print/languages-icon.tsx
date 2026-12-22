import { Path, Svg } from '@react-pdf/renderer';
import { PRINT_PALETTE } from '@/lib/print/palette';
import { px } from '@/lib/print/units';

const ICON_PATHS = [
  'm5 8 6 6',
  'm4 14 6-6 2-3',
  'M2 5h12',
  'M7 2h1',
  'm22 22-5-10-5 10',
  'M14 18h6',
];

export function LanguagesIcon({ size }: { size: number }) {
  return (
    <Svg viewBox="0 0 24 24" style={{ width: px(size), height: px(size), flexShrink: 0 }}>
      {ICON_PATHS.map((path) => (
        <Path
          key={path}
          d={path}
          stroke={PRINT_PALETTE.ink}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </Svg>
  );
}
