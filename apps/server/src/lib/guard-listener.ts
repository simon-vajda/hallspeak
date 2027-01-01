import type { logger } from './log';

function nameOf(cause: unknown): string {
  return cause instanceof Error ? cause.name : typeof cause;
}

/**
 * Node ends the process when an exception escapes a WebSocket listener or a timer, and
 * with it every broadcast on the server. The error itself is not logged: a JSON syntax
 * error quotes the text it failed on, which is somebody's speech.
 */
export function guardListener<Args extends unknown[]>(
  log: ReturnType<typeof logger>,
  messages: { broke: string; unreported: string },
  onBroken: () => void,
  listener: (...args: Args) => void,
): (...args: Args) => void {
  return (...args) => {
    try {
      listener(...args);
    } catch (cause) {
      log.error({ cause: nameOf(cause) }, messages.broke);
      try {
        onBroken();
      } catch (again) {
        log.error({ cause: nameOf(again) }, messages.unreported);
      }
    }
  };
}
