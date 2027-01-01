import { View } from '@react-pdf/renderer';
import { PrintedLine, topOnBaseline } from '@/components/print/fitted-text';
import { LanguagesIcon } from '@/components/print/languages-icon';
import { CHIP, type FittedLanguages } from '@/lib/print/fit';
import { PRINT_PALETTE } from '@/lib/print/palette';
import { px } from '@/lib/print/units';

/** Rows come decided from the fitting; a wrapping row would let the renderer decide again. */
export function LanguagesList({
  fitted,
  align = 'left',
}: {
  fitted: FittedLanguages | null;
  align?: 'left' | 'center';
}) {
  if (!fitted) {
    return null;
  }
  const em = (value: number) => px(value * fitted.size);

  return (
    <View
      id="languages"
      style={{
        width: '100%',
        marginTop: px(fitted.gap),
        height: px(fitted.height),
        gap: em(CHIP.gap),
      }}
    >
      {fitted.rows.map((row, index) => (
        <View
          // biome-ignore lint/suspicious/noArrayIndexKey: a row has no identity beyond its place
          key={index}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: align === 'center' ? 'center' : 'flex-start',
            gap: em(CHIP.gap),
            height: em(CHIP.lineHeight + 2 * CHIP.paddingY),
          }}
        >
          {index === 0 ? (
            <View style={{ marginRight: em(CHIP.iconMargin) }}>
              <LanguagesIcon size={CHIP.icon * fitted.size} />
            </View>
          ) : null}
          {row.map(({ name, width, mark }, chip) => (
            <View
              // biome-ignore lint/suspicious/noArrayIndexKey: two languages may share a name
              key={chip}
              style={{
                width: px(width),
                height: '100%',
                borderRadius: em(1),
                backgroundColor: PRINT_PALETTE.panel,
              }}
            >
              <PrintedLine
                top={CHIP.paddingY * fitted.size}
                width={mark ? mark.left - (CHIP.paddingX + CHIP.markGap) * fitted.size : width}
                left={mark ? CHIP.paddingX * fitted.size : 0}
                size={fitted.size}
                weight={600}
                tracking={CHIP.tracking}
                lineHeight={CHIP.lineHeight}
                align="center"
              >
                {name}
              </PrintedLine>
              {mark ? (
                <PrintedLine
                  top={topOnBaseline(
                    CHIP.paddingY * fitted.size,
                    fitted.size,
                    mark.size,
                    CHIP.lineHeight,
                  )}
                  left={mark.left}
                  width={width - mark.left}
                  size={mark.size}
                  weight={500}
                  tracking={0}
                  lineHeight={CHIP.lineHeight}
                  color={PRINT_PALETTE.mutedInk}
                >
                  {mark.text}
                </PrintedLine>
              ) : null}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}
