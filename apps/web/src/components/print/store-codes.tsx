import { Image, View } from '@react-pdf/renderer';
import appStoreBadge from '@/assets/print/app-store-badge.png?inline';
import googlePlayBadge from '@/assets/print/google-play-badge.png?inline';
import { FixedText } from '@/components/print/fitted-text';
import { PrintLogo } from '@/components/print/print-logo';
import { PrintQr } from '@/components/print/print-qr';
import { PRINT_PALETTE } from '@/lib/print/palette';
import { px } from '@/lib/print/units';
import { APP_STORE_URL, GOOGLE_PLAY_URL } from '@/lib/store-links';

const APP_STORE_ASPECT = 718 / 240;
const GOOGLE_PLAY_ASPECT = 646 / 250;

/** Google's file carries clear space on every side, which must not push its neighbours away. */
const GOOGLE_PLAY_BADGE_SCALE = 250 / 168;

export function StoreCodes({
  codeSize,
  badgeHeight,
  gap,
  columnGap,
  platePadding = 0,
}: {
  codeSize: number;
  badgeHeight: number;
  gap: number;
  columnGap: number;
  /** White around each code, for a template that prints them on a tinted panel. */
  platePadding?: number;
}) {
  const playHeight = badgeHeight * GOOGLE_PLAY_BADGE_SCALE;
  const playMargin = -(playHeight - badgeHeight) / 2;

  const column = { alignItems: 'center', gap: px(gap) } as const;
  const plate = {
    padding: px(platePadding),
    borderRadius: px(12),
    backgroundColor: PRINT_PALETTE.paper,
  };

  return (
    <View style={{ flexDirection: 'row', gap: px(columnGap), flexShrink: 0 }}>
      <View style={column}>
        <View style={plate}>
          <PrintQr url={APP_STORE_URL} size={codeSize} />
        </View>
        <Image
          src={appStoreBadge}
          style={{ width: px(badgeHeight * APP_STORE_ASPECT), height: px(badgeHeight) }}
        />
      </View>
      <View style={column}>
        <View style={plate}>
          <PrintQr url={GOOGLE_PLAY_URL} size={codeSize} />
        </View>
        <Image
          src={googlePlayBadge}
          style={{
            width: px(playHeight * GOOGLE_PLAY_ASPECT),
            height: px(playHeight),
            margin: px(playMargin),
          }}
        />
      </View>
    </View>
  );
}

export function PrintBrand({ height, size, gap }: { height: number; size: number; gap: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: px(gap) }}>
      <PrintLogo height={height} />
      <FixedText size={size} tracking={-0.03} width={size * 5}>
        Hallspeak
      </FixedText>
    </View>
  );
}
