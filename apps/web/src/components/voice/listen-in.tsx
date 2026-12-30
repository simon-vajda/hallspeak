import type { SocketClient } from '@hallspeak/client-core/socket';
import { Headphones, LoaderCircle } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { useMediaSessionCarrier } from '@/lib/audio/use-media-session-carrier';
import { useChannelAudio } from '@/lib/media/use-channel-audio';
import { useMedia } from '@/lib/media/use-media';
import { type KnownVoice, listenInBlocker, listenInCopy } from '@/lib/voice-copy';

export function ListenIn({
  socket,
  slug,
  voice,
  listening,
  onListeningChange,
}: {
  /** The page's own connection: the server knows a listen-in by it and leaves it uncounted. */
  socket: SocketClient | null;
  slug: string;
  voice: KnownVoice;
  listening: boolean;
  onListeningChange: (listening: boolean) => void;
}) {
  const media = useMedia(socket);
  const audio = useRef<HTMLAudioElement | null>(null);
  const {
    audio: carrierAudio,
    play: playCarrier,
    pause: pauseCarrier,
  } = useMediaSessionCarrier(() => onListeningChange(false));

  useChannelAudio({
    audio,
    media,
    slug,
    wanted: listening,
    online: voice !== null && voice.onAirStartedAt !== null,
    producerId: null,
    incomingProducerId: null,
  });

  useEffect(() => {
    if (!listening) {
      audio.current?.pause();
      pauseCarrier();
    }
  }, [listening, pauseCarrier]);

  const copy = listenInCopy({
    voice,
    listening,
    receiving: media.state.consumers[slug] !== undefined,
    failed: media.health === 'failed',
  });

  return (
    <section className="flex items-center justify-between gap-3.5 rounded-lg border py-3.5 pr-4 pl-4.5">
      <div className="min-w-0" aria-live="polite">
        <h2 className="flex items-center gap-2.25 text-sm font-semibold">
          {copy.state === 'starting' ? (
            <LoaderCircle aria-hidden className="size-4 shrink-0 motion-safe:animate-spin" />
          ) : null}
          {copy.state === 'playing' ? <SoundBars /> : null}
          {copy.title}
        </h2>
        <p className="mt-px text-pretty text-note text-muted-foreground">{copy.note}</p>
      </div>
      {listening ? (
        <Button
          variant="outline"
          size="action"
          className="shrink-0"
          onClick={() => onListeningChange(false)}
        >
          Stop
        </Button>
      ) : (
        <Button
          variant="outline"
          size="action"
          className="shrink-0"
          disabled={listenInBlocker(voice) !== null}
          onClick={() => {
            // Inside the press: Safari starts a stream by itself only on a page that
            // already plays something.
            playCarrier();
            onListeningChange(true);
          }}
        >
          <Headphones aria-hidden />
          Listen in
        </Button>
      )}
      {/* biome-ignore lint/a11y/useMediaCaption: the words are in the text panel above. */}
      <audio ref={audio} autoPlay className="hidden" />
      {/* biome-ignore lint/a11y/useMediaCaption: digital silence contains no speech. */}
      <audio ref={carrierAudio} loop preload="auto" className="hidden" />
    </section>
  );
}

const BARS = ['h-1.25', 'h-2', 'h-2.75', 'h-3.5', 'h-4', 'h-3.5', 'h-2.75', 'h-2', 'h-1.25'];

function SoundBars() {
  return (
    <span aria-hidden className="flex shrink-0 items-end gap-0.5">
      {BARS.map((height, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed-length static bar row.
        <span key={index} className={`w-0.75 rounded-full bg-live ${height}`} />
      ))}
    </span>
  );
}
