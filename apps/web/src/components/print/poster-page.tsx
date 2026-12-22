import { View } from '@react-pdf/renderer';
import { FittedText, FixedText } from '@/components/print/fitted-text';
import { LanguagesList } from '@/components/print/languages-list';
import type { PageProps } from '@/components/print/print-document';
import { PrintQr } from '@/components/print/print-qr';
import { PrintBrand, StoreCodes } from '@/components/print/store-codes';
import { PRINT_PALETTE } from '@/lib/print/palette';
import { px } from '@/lib/print/units';

export function PosterPage({ fitted, url, pin, address }: PageProps) {
  const { texts, languages } = fitted;

  return (
    <View
      style={{
        height: '100%',
        paddingTop: px(52),
        paddingHorizontal: px(56),
        paddingBottom: px(48),
        justifyContent: 'space-between',
      }}
    >
      <View>
        <FittedText fitted={texts.eventName} />
        <FittedText fitted={texts.description} color={PRINT_PALETTE.mutedInk} />
        <FittedText fitted={texts.headline} />
        <FittedText fitted={texts.subheading} />
        <LanguagesList fitted={languages} />
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: px(38) }}>
        <PrintQr url={url} size={308} logo />
        <View style={{ flex: 1 }}>
          <FittedText fitted={texts.scanTitle} />
          <FittedText fitted={texts.scanText} />
          <View
            style={{
              marginTop: px(18),
              paddingTop: px(16),
              borderTopWidth: px(1),
              borderTopColor: PRINT_PALETTE.rule,
              gap: px(8),
            }}
          >
            <FittedText
              fitted={texts.addressLine}
              color={PRINT_PALETTE.mutedInk}
              address={address}
            />
            <FixedText size={48} tracking={0.04} width={336}>
              {pin}
            </FixedText>
          </View>
        </View>
      </View>

      <View
        style={{
          paddingVertical: px(20),
          paddingHorizontal: px(26),
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderRadius: px(20),
          backgroundColor: PRINT_PALETTE.panel,
        }}
      >
        <View style={{ width: px(270), gap: px(14) }}>
          <PrintBrand height={30} size={23} gap={11} />
          <FittedText fitted={texts.appText} />
        </View>
        <StoreCodes codeSize={92} badgeHeight={40} gap={10} columnGap={22} platePadding={9} />
      </View>
    </View>
  );
}
