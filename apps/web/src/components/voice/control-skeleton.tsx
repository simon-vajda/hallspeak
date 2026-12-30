import { AppHeader } from '@/components/app-header';
import { Skeleton } from '@/components/ui/skeleton';
import { VersionFooter } from '@/components/version-footer';

export function ControlSkeleton() {
  return (
    <div className="relative flex min-h-dvh flex-col">
      <AppHeader />
      <main
        aria-busy="true"
        className="mx-auto flex w-full max-w-shell flex-1 flex-col px-gutter pt-4 pb-7.5 lg:px-10 lg:pt-11 lg:pb-12"
      >
        <p role="status" className="sr-only">
          Loading the control page
        </p>
        <div
          aria-hidden
          className="flex flex-col lg:grid lg:grid-cols-[320px_minmax(0,1fr)] lg:items-start lg:gap-x-8.5"
        >
          <div className="flex flex-col items-center">
            <Skeleton className="h-6.75 w-21 rounded-full" />
            <Skeleton className="mt-4.5 h-5 w-30 rounded-full" />
            <Skeleton className="mt-2.5 h-7.5 w-37.5 rounded-full" />
            <Skeleton className="mt-3.25 h-6 w-16.5 rounded-full" />
            <Skeleton className="mt-14.5 size-49 rounded-full" />
            <Skeleton className="mt-15.5 h-4.5 w-52.5 rounded-full" />
            <Skeleton className="mt-2.5 h-3.5 w-67.5 rounded-full" />
          </div>
          <div className="mt-13 flex flex-col gap-2.5 lg:mt-0 lg:gap-4">
            <Skeleton className="h-19 rounded-lg" />
            <div className="grid grid-cols-2 gap-3 lg:gap-4">
              <Skeleton className="h-22.75 rounded-lg" />
              <Skeleton className="h-22.75 rounded-lg" />
            </div>
          </div>
        </div>
      </main>
      <VersionFooter />
    </div>
  );
}
