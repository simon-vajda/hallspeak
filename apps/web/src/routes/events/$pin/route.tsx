import { createFileRoute, Outlet, useSearch } from '@tanstack/react-router';
import { EventSessionProvider } from '@/components/guest/event-session-provider';

export const Route = createFileRoute('/events/$pin')({
  component: EventLayout,
});

function EventLayout() {
  const { pin } = Route.useParams();
  const { speaker_code: speakerCode } = useSearch({ strict: false });

  return (
    // An empty code is no code: the channel request drops it too.
    <EventSessionProvider key={pin} pin={pin} hasSpeakerCode={Boolean(speakerCode)}>
      <Outlet />
    </EventSessionProvider>
  );
}
