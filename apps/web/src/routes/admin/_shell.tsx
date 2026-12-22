import { createFileRoute, Outlet } from '@tanstack/react-router';
import { AdminHeader } from '@/components/admin/admin-header';
import { VersionFooter } from '@/components/version-footer';

export const Route = createFileRoute('/admin/_shell')({
  component: AdminShell,
});

function AdminShell() {
  return (
    <div className="flex min-h-dvh flex-col">
      <AdminHeader innerClassName="mx-auto max-w-shell py-4 lg:px-10" />

      <main className="mx-auto w-full max-w-shell grow px-gutter py-8 lg:px-10 lg:py-9">
        <Outlet />
      </main>

      <VersionFooter />
    </div>
  );
}
