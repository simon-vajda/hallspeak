import type { components } from '@hallspeak/contract/openapi';
import { ChannelForm } from '@/components/admin/channel-form';
import { FORM_DIALOG } from '@/components/admin/form-dialog';
import { Dialog, DialogContent } from '@/components/ui/dialog';

type AdminEventDetail = components['schemas']['AdminEventDetail'];
type AdminChannel = components['schemas']['AdminChannel'];

/** Add and edit share one form. A slug is fixed once chosen, so edit never sends it. */
export function ChannelFormDialog({
  open,
  onOpenChange,
  event,
  channel,
  listeners,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  event: AdminEventDetail;
  channel?: AdminChannel;
  /** Guests listening to the channel now, as far as is known. */
  listeners?: number;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} className={FORM_DIALOG}>
        <ChannelForm
          event={event}
          channel={channel}
          listeners={listeners ?? 0}
          onSaved={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
