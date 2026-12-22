import type { PrintTemplate } from '@/lib/print/texts';

const PAPER = 'fill-card stroke-muted-foreground';
const LINE = 'fill-none stroke-muted-foreground';
const HEADLINE = 'fill-none stroke-foreground';

export function TemplateIcon({ template }: { template: PrintTemplate }) {
  return (
    <svg aria-hidden viewBox="0 0 64 64" className="size-16">
      {template === 'poster' && (
        <>
          <rect className={PAPER} x="10.5" y="2.5" width="43" height="59" rx="3.5" />
          <path className={LINE} d="M16 10h16M36 35h12M36 39h9M36 44h12" strokeWidth="2" />
          <path className={HEADLINE} d="M16 17h26M16 23.5h31" strokeWidth="4" />
          <rect className="fill-foreground" x="16" y="31" width="16" height="16" rx="2" />
          <rect className="fill-border" x="16" y="51" width="32" height="6" rx="2" />
        </>
      )}
      {template === 'sign' && (
        <>
          <rect className={PAPER} x="2.5" y="10.5" width="59" height="43" rx="3.5" />
          <rect className="fill-border" x="7" y="15" width="24" height="34" rx="3" />
          <rect className="fill-foreground" x="11" y="23" width="16" height="16" rx="2" />
          <path className={LINE} d="M36 18h12M36 40h20M36 45h13" strokeWidth="2" />
          <path className={HEADLINE} d="M36 25h15M36 31.5h20" strokeWidth="4" />
        </>
      )}
      {template === 'cards' && (
        <>
          <rect className={PAPER} x="10.5" y="2.5" width="43" height="59" rx="3.5" />
          <path className={LINE} d="M32 3v58M11 32h42" strokeDasharray="2.5 2.5" />
          <path
            className={HEADLINE}
            d="M15.5 8h12M36.5 8h12M15.5 37.5h12M36.5 37.5h12"
            strokeWidth="2.5"
          />
          <path
            className="fill-foreground"
            d="M16.5 13h10v10h-10zM37.5 13h10v10h-10zM16.5 42.5h10v10h-10zM37.5 42.5h10v10h-10z"
          />
        </>
      )}
    </svg>
  );
}
