import { shouldThrowSettledQueryError } from '@hallspeak/client-core/query-retry';
import { useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { AiTextSettings } from '@/components/admin/ai-text-settings';
import { Button } from '@/components/ui/button';
import { aiSettingsQueryOptions, PROVIDER_NAMES } from '@/lib/ai-settings';
import { useRouteQueryRetry } from '@/lib/use-route-query-retry';

export const Route = createFileRoute('/admin/_shell/ai-settings')({
  loader: ({ context }) => context.queryClient.ensureQueryData(aiSettingsQueryOptions()),
  errorComponent: AiSettingsRouteError,
  component: AiSettingsPage,
});

function AiSettingsPage() {
  const { data, error, isFetching } = useSuspenseQuery(aiSettingsQueryOptions());

  if (shouldThrowSettledQueryError(error, isFetching)) {
    throw error;
  }

  return (
    <div>
      <h1 className="text-screen">AI settings</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        These apply to every event on this server.
      </p>

      <div className="mt-6.5 grid items-start gap-5.5 lg:grid-cols-[1fr_330px]">
        <AiTextSettings settings={data.aiText} />

        <section className="rounded-lg border border-border px-5 py-4.5">
          <h2 className="text-section">What {PROVIDER_NAMES[data.aiText.provider]} charges for</h2>
          <p className="mt-0.5 text-note text-muted-foreground">
            Time, not words: pauses in the speech count too. Translation runs only while a source
            channel is on air and unmuted, and an interpreter is on air with the AI text panel on.
          </p>
        </section>
      </div>
    </div>
  );
}

function AiSettingsRouteError() {
  const retry = useRouteQueryRetry();

  return (
    <div>
      <h1 className="text-screen">AI settings</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Could not load the AI settings — the request to the server failed.
      </p>
      <Button type="button" variant="outline" size="action" onClick={retry} className="mt-8">
        Try again
      </Button>
    </div>
  );
}
