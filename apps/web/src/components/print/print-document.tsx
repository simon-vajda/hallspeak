import { Document, Page, View } from '@react-pdf/renderer';
import { CardsPage } from '@/components/print/cards-page';
import { PosterPage } from '@/components/print/poster-page';
import { SignPage } from '@/components/print/sign-page';
import type { FittedPage } from '@/lib/print/fit';
import { PRINT_FONT_STACK } from '@/lib/print/fonts';
import { type LayoutPosition, readLayoutPositions } from '@/lib/print/layout-positions';
import { PRINT_PALETTE } from '@/lib/print/palette';
import type { PrintTemplate } from '@/lib/print/texts';
import { A4 } from '@/lib/print/units';

export type PageProps = {
  fitted: FittedPage;
  /** Where the event's code leads. */
  url: string;
  /** Grouped for reading, with a space that does not break. */
  pin: string;
  address: string;
};

const PAGES = { poster: PosterPage, sign: SignPage, cards: CardsPage };

export function PrintDocument({
  template,
  title,
  onPositions,
  ...page
}: PageProps & {
  template: PrintTemplate;
  title: string;
  onPositions: (positions: LayoutPosition[]) => void;
}) {
  const landscape = template === 'sign';
  const Content = PAGES[template];

  return (
    <Document
      title={title}
      creator="Hallspeak"
      producer="Hallspeak"
      onRender={(result) =>
        onPositions(
          readLayoutPositions((result as Record<string, unknown>)._INTERNAL__LAYOUT__DATA_),
        )
      }
    >
      <Page
        size="A4"
        orientation={landscape ? 'landscape' : 'portrait'}
        wrap={false}
        style={{
          fontFamily: PRINT_FONT_STACK,
          color: PRINT_PALETTE.ink,
          backgroundColor: PRINT_PALETTE.paper,
        }}
      >
        {/* An unwrapped page is as tall as its content, so the content is what makes it A4. */}
        <View style={{ height: landscape ? A4.short : A4.long }}>
          <Content {...page} />
        </View>
      </Page>
    </Document>
  );
}
