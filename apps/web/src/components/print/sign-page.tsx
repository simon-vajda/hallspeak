import { View } from '@react-pdf/renderer';
import { FittedText, FixedText } from '@/components/print/fitted-text';
import { LanguagesList } from '@/components/print/languages-list';
import type { PageProps } from '@/components/print/print-document';
import { PrintQr } from '@/components/print/print-qr';
import { PrintBrand, StoreCodes } from '@/components/print/store-codes';
import { PRINT_PALETTE } from '@/lib/print/palette';
import { px } from '@/lib/print/units';

export function SignPage({ fitted, url, pin, address }: PageProps) {
  const { texts, languages } = fitted;

  return (
    <View style={{ height: '100%', padding: px(44), flexDirection: 'row', gap: px(48) }}>
      <View
        style={{
          width: px(460),
          flexShrink: 0,
          paddingVertical: px(34),
          paddingHorizontal: px(30),
          alignItems: 'center',
          justifyContent: 'space-between',
          borderRadius: px(28),
          backgroundColor: PRINT_PALETTE.panel,
        }}
      >
        <FittedText fitted={texts.scanTitle} align="center" />
        <View
          style={{ padding: px(28), borderRadius: px(20), backgroundColor: PRINT_PALETTE.paper }}
        >
          <PrintQr url={url} size={344} logo />
        </View>
        <FittedText fitted={texts.scanText} align="center" />
      </View>

      <View
        style={{
          flex: 1,
          paddingTop: px(4),
          paddingBottom: px(2),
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

        <View>
          <View
            style={{
              paddingVertical: px(18),
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              borderTopWidth: px(1),
              borderBottomWidth: px(1),
              borderColor: PRINT_PALETTE.rule,
            }}
          >
            <View>
              <FittedText
                fitted={texts.addressLine}
                color={PRINT_PALETTE.mutedInk}
                address={address}
              />
            </View>
            <FixedText size={46} tracking={0.04} width={220} align="right">
              {pin}
            </FixedText>
          </View>
          <View
            style={{
              paddingTop: px(22),
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <View style={{ gap: px(12) }}>
              <PrintBrand height={28} size={21} gap={10} />
              <FittedText fitted={texts.appText} />
            </View>
            <StoreCodes codeSize={96} badgeHeight={40} gap={12} columnGap={22} />
          </View>
        </View>
      </View>
    </View>
  );
}
