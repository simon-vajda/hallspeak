import { Link } from '@tanstack/react-router';
import { AccountMenu } from '@/components/admin/account-menu';
import { LogoLockup } from '@/components/logo-lockup';
import { cn } from '@/lib/utils';

// Events is the only tab: there is no settings surface, and a control that cannot be used is
// a promise the app can't keep.
export function AdminHeader({
  className,
  innerClassName,
}: {
  className?: string;
  innerClassName?: string;
}) {
  return (
    <header className={cn('border-b border-border', className)}>
      <div className={cn('flex items-center justify-between gap-4 px-gutter', innerClassName)}>
        <Link to="/admin/events">
          <LogoLockup />
        </Link>
        <nav className="flex items-center gap-5.5 text-note font-medium">
          <Link
            to="/admin/events"
            className="text-muted-foreground transition-colors hover:text-foreground focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 [&.active]:font-semibold [&.active]:text-foreground"
          >
            Events
          </Link>
          <AccountMenu />
        </nav>
      </div>
    </header>
  );
}
