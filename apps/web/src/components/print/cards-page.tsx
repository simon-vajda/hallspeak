import { View } from '@react-pdf/renderer';
import { FittedText, FixedText } from '@/components/print/fitted-text';
import { LanguagesList } from '@/components/print/languages-list';
import type { PageProps } from '@/components/print/print-document';
import { PrintQr } from '@/components/print/print-qr';
import { PrintBrand, StoreCodes } from '@/components/print/store-codes';
import { CARD_PIN_HEIGHT } from '@/lib/print/boxes';
import { PRINT_PALETTE } from '@/lib/print/palette';
import { A4, px } from '@/lib/print/units';

const CUT_LINE = {
  position: 'absolute',
  borderColor: PRINT_PALETTE.cutLine,
  borderStyle: 'dashed',
} as const;

const CUT_WIDTH = px(1);

export function CardsPage(props: PageProps) {
  return (
    <View style={{ height: '100%', flexDirection: 'row', flexWrap: 'wrap' }}>
      {[0, 1, 2, 3].map((card) => (
        <Card key={card} {...props} />
      ))}
      <View
        style={{
          ...CUT_LINE,
          top: 0,
          bottom: 0,
          left: (A4.short - CUT_WIDTH) / 2,
          borderLeftWidth: CUT_WIDTH,
        }}
      />
      <View
        style={{
          ...CUT_LINE,
          left: 0,
          right: 0,
          top: (A4.long - CUT_WIDTH) / 2,
          borderTopWidth: CUT_WIDTH,
        }}
      />
    </View>
  );
}

function Card({ fitted, url, pin, address }: PageProps) {
  const { texts, languages } = fitted;

  return (
    <View
      style={{
        width: A4.short / 2,
        height: A4.long / 2,
        paddingTop: px(28),
        paddingBottom: px(26),
        alignItems: 'center',
        justifyContent: 'space-between',
      }}
    >
      <View style={{ width: px(329) }}>
        <FittedText fitted={texts.eventName} color={PRINT_PALETTE.mutedInk} align="center" />
        <FittedText fitted={texts.headline} align="center" />
        <LanguagesList fitted={languages} align="center" />
      </View>

      <PrintQr url={url} size={168} logo />

      <View style={{ width: px(329) }}>
        <FittedText fitted={texts.cardTitle} align="center" />
        <FittedText fitted={texts.cardText} align="center" />
        <FittedText fitted={texts.addressLine} align="center" address={address} />
        <View
          style={{ height: px(CARD_PIN_HEIGHT), alignItems: 'center', justifyContent: 'center' }}
        >
          <FixedText size={18} tracking={0.04} width={329} align="center">
            {pin}
          </FixedText>
        </View>
      </View>

      <View
        style={{
          width: px(329),
          paddingTop: px(13),
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderTopWidth: px(1),
          borderTopColor: PRINT_PALETTE.rule,
        }}
      >
        <View style={{ width: px(124), gap: px(8) }}>
          <PrintBrand height={20} size={16} gap={7} />
          <FittedText fitted={texts.cardApp} />
        </View>
        <StoreCodes codeSize={74} badgeHeight={27} gap={8} columnGap={12} />
      </View>
    </View>
  );
}
