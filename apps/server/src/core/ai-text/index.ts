import type { Db } from '../../db/client';
import { aiTextKey } from '../ai-settings';
import { aiTextProviders } from './registry';
import { AiTextStreams, type Panel } from './streams';

let streams: AiTextStreams | null = null;

export function startAiText(db: Db): void {
  streams = new AiTextStreams({ db, key: aiTextKey, providers: aiTextProviders });
}

export function stopAiText(): void {
  streams?.close();
  streams = null;
}

/** The studio showed or hid its panel; a socket that goes away hides it. */
export function setAiTextPanel(panel: Panel, on: boolean): void {
  streams?.setPanel(panel, on);
}
