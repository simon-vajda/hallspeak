import { drawQr } from '@hallspeak/client-core/qr';
import { Image, Path, Svg, View } from '@react-pdf/renderer';
import logoMark from '@/assets/print/logo-mark.png?inline';
import { PRINT_PALETTE } from '@/lib/print/palette';
import { px } from '@/lib/print/units';

const LOGO_ASPECT = 421 / 640;

export function PrintLogo({ height }: { height: number }) {
  return <Image src={logoMark} style={{ width: px(height * LOGO_ASPECT), height: px(height) }} />;
}

export function PrintQr({
  url,
  size,
  logo = false,
}: {
  url: string;
  size: number;
  logo?: boolean;
}) {
  const qr = drawQr(url, { logo });
  const module = size / qr.size;

  return (
    <View style={{ width: px(size), height: px(size), flexShrink: 0 }}>
      <Svg viewBox={`0 0 ${qr.size} ${qr.size}`} style={{ width: px(size), height: px(size) }}>
        <Path d={qr.path} fill={PRINT_PALETTE.ink} fillRule="evenodd" />
      </Svg>
      {qr.logo ? (
        <View
          style={{
            position: 'absolute',
            top: px(qr.logo.offset * module),
            left: px(qr.logo.offset * module),
            width: px(qr.logo.size * module),
            height: px(qr.logo.size * module),
            alignItems: 'center',
          }}
        >
          <PrintLogo height={qr.logo.size * module} />
        </View>
      ) : null}
    </View>
  );
}
