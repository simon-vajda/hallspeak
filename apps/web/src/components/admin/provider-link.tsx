import { ExternalLink } from 'lucide-react';

export function ProviderLink({ label, href }: { label: string; href: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1.5 rounded-sm text-meta font-semibold whitespace-nowrap text-muted-foreground underline underline-offset-3 outline-offset-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
    >
      {label}
      <ExternalLink aria-hidden className="size-3.25" />
    </a>
  );
}
