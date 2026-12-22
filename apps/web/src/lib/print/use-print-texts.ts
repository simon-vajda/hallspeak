import { useMemo, useState } from 'react';
import {
  type EventEdits,
  isWordingField,
  originalTexts,
  type PrintableEvent,
  type PrintField,
  type PrintTexts,
  resolveTexts,
  sameText,
  wordingChannel,
} from './texts';
import { usePrintWording } from './use-print-wording';
import { wordingFor } from './wording-storage';

/** One set of texts for every template: wording is kept for the next event, the rest is not. */
export function usePrintTexts(event: PrintableEvent) {
  const { wording, change } = usePrintWording();
  const [edits, setEdits] = useState<EventEdits>({});

  const channel = wordingChannel(event);
  const originals = useMemo(() => originalTexts(event), [event]);
  const texts = useMemo(
    () => resolveTexts(event, wordingFor(wording, channel), edits),
    [event, wording, channel, edits],
  );

  /** A text typed back to its original follows the event or the defaults again. */
  function edit<Field extends PrintField>(field: Field, value: PrintTexts[Field]) {
    const kept = sameText(value, originals[field]) ? undefined : value;
    if (isWordingField(field)) {
      change({ channel, field, value: kept as string | undefined });
      return;
    }
    setEdits(({ [field as keyof EventEdits]: _, ...others }) =>
      kept === undefined ? others : { ...others, [field]: kept },
    );
  }

  return {
    texts,
    edit,
    putBack: (field: PrintField) => edit(field, originals[field]),
    isChanged: (field: PrintField) => !sameText(texts[field], originals[field]),
  };
}
