import { createFileRoute, redirect } from '@tanstack/react-router';

// /admin has no surface of its own: the layout route would render an empty column.
export const Route = createFileRoute('/admin/_shell/')({
  beforeLoad: () => {
    throw redirect({ to: '/admin/events' });
  },
});
