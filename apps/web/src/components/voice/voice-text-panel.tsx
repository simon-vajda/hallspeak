import type { AiTextState } from '@hallspeak/client-core/channel';
import type { AnchoredVoice } from '@hallspeak/client-core/socket';
import { Captions } from 'lucide-react';
import { useState } from 'react';
import { AiTextBox } from '@/components/ai-text-box';
import { MICRO_LABEL } from '@/components/micro-label';
import { Button } from '@/components/ui/button';
import { voiceTextCopy, voiceTextInvitation } from '@/lib/voice-copy';
import { readVoiceTextShown, writeVoiceTextShown } from '@/lib/voice-text-preference';

/** Shows words the voice produces anyway, so opening it starts and costs nothing. */
export function VoiceTextPanel({
  voice,
  connected,
  text,
}: {
  voice: AnchoredVoice;
  connected: boolean;
  text: AiTextState;
}) {
  const [shown, setShown] = useState(readVoiceTextShown);
  const show = (next: boolean) => {
    setShown(next);
    writeVoiceTextShown(next);
  };

  if (!shown) {
    return (
      <section className="flex items-center justify-between gap-3.5 rounded-lg border py-3.5 pr-4 pl-4.5">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">Check it by reading</h2>
          <p className="mt-px text-pretty text-note text-muted-foreground">
            {voiceTextInvitation(voice.targetLanguage)}
          </p>
        </div>
        <Button variant="outline" size="action" className="shrink-0" onClick={() => show(true)}>
          <Captions aria-hidden />
          Show text
        </Button>
      </section>
    );
  }

  const { state } = voice.condition;
  return (
    <section aria-label="What the voice says" className="rounded-lg bg-secondary p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className={MICRO_LABEL}>What the voice says</h2>
        <button
          type="button"
          className="-mx-2.5 -my-3 min-h-touch shrink-0 cursor-pointer px-2.5 text-meta font-semibold text-muted-foreground hover:text-foreground hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
          onClick={() => show(false)}
        >
          Hide text
        </button>
      </div>
      <AiTextBox
        copy={voiceTextCopy(connected ? voice : null)}
        text={text}
        targetLanguage={voice.targetLanguage}
        starting={connected && state === 'starting'}
        changing={connected && state === 'speaking'}
      />
      <p className="mt-2.5 text-note text-muted-foreground">
        Only on this page. Hallspeak does not save the words.
      </p>
    </section>
  );
}
