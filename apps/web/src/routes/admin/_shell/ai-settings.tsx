import { shouldThrowSettledQueryError } from '@hallspeak/client-core/query-retry';
import { useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { AiFeatureSettings } from '@/components/admin/ai-feature-settings';
import { Button } from '@/components/ui/button';
import { aiSettingsQueryOptions } from '@/lib/ai-settings';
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
        Both features are optional and work without each other: save either key, both, or none. They
        apply to every event on this server.
      </p>

      <div className="mt-6.5 flex flex-col gap-5.5">
        <AiFeatureSettings feature="aiText" settings={data} />
        <AiFeatureSettings feature="aiVoice" settings={data} />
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
