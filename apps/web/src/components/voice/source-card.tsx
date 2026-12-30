import type { AnchoredVoice } from '@hallspeak/client-core/socket';
import { LiveBadge } from '@/components/live-badge';
import { MICRO_LABEL } from '@/components/micro-label';
import { languageName } from '@/lib/ai-text-setup';
import { cn } from '@/lib/utils';
import { sourceBadge } from '@/lib/voice-copy';

export function SourceCard({ voice, connected }: { voice: AnchoredVoice; connected: boolean }) {
  const { source, targetLanguage } = voice;

  if (source === null) {
    return (
      <section className="rounded-lg border border-dashed px-4.5 py-4">
        <h2 className={MICRO_LABEL}>Source</h2>
        <p className="mt-1.25 text-section text-muted-foreground">None chosen</p>
      </section>
    );
  }

  const badge = sourceBadge(source, connected);
  return (
    <section className="flex items-center justify-between gap-3 rounded-lg bg-secondary px-4.5 py-4">
      <div className="min-w-0">
        <h2 className={MICRO_LABEL}>Source</h2>
        <p className="mt-1.25 wrap-break-word text-section">{source.name}</p>
        <p className="text-note text-muted-foreground">
          Translated into {languageName(targetLanguage)}
        </p>
      </div>
      <LiveBadge
        live={badge.live}
        label={badge.label}
        showDot={badge.showDot}
        className={cn('shrink-0', !badge.live && 'bg-foreground/10')}
      />
    </section>
  );
}
