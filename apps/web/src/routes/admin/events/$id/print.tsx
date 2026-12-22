import { apiProblemCode } from '@hallspeak/client-core/query-retry';
import { useSuspenseQuery } from '@tanstack/react-query';
import {
  createFileRoute,
  type ErrorComponentProps,
  useNavigate,
  useRouter,
} from '@tanstack/react-router';
import { useRef } from 'react';
import { AdminHeader } from '@/components/admin/admin-header';
import { EventDetailRouteError } from '@/components/admin/event-detail-route-error';
import { AppPending } from '@/components/app-pending';
import { PrintEditor } from '@/components/print/print-editor';
import { eventDetailQueryOptions } from '@/lib/admin-queries';
import { eventIdParams } from '@/lib/event-id-params';
import { parsePrintSearch } from '@/lib/print/editor-search';

export const Route = createFileRoute('/admin/events/$id/print')({
  params: eventIdParams,
  validateSearch: parsePrintSearch,
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(eventDetailQueryOptions(params.id)),
  pendingComponent: AppPending,
  errorComponent: PrintRouteError,
  component: PrintPage,
});

function PrintPage() {
  const { id } = Route.useParams();
  const { template, step } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const router = useRouter();
  const steppedHere = useRef(false);

  const { data, error } = useSuspenseQuery(eventDetailQueryOptions(id));

  // Any other failed refetch keeps the editor up: leaving it would lose what was typed.
  if (apiProblemCode(error) === 'not_found') {
    throw error;
  }

  return (
    <PrintEditor
      key={id}
      event={data}
      template={template}
      step={step}
      onTemplate={(next) =>
        navigate({ search: (previous) => ({ ...previous, template: next }), replace: true })
      }
      onPreview={() => {
        steppedHere.current = true;
        void navigate({ search: { template, step: 'preview' } });
      }}
      onTexts={() => {
        // Stepping back keeps the history short; a preview opened from a link has no step behind.
        if (steppedHere.current) {
          router.history.back();
        } else {
          void navigate({ search: { template }, replace: true });
        }
      }}
    />
  );
}

function PrintRouteError(props: ErrorComponentProps) {
  return (
    <div className="flex min-h-dvh flex-col">
      <AdminHeader innerClassName="py-4 lg:py-3" />
      <main className="mx-auto w-full max-w-shell grow px-gutter py-8 lg:px-10 lg:py-9">
        <EventDetailRouteError {...props} />
      </main>
    </div>
  );
}
