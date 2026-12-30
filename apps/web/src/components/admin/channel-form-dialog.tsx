import type { components } from '@hallspeak/contract/openapi';
import { ChannelForm } from '@/components/admin/channel-form';
import { FORM_DIALOG } from '@/components/admin/form-dialog';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import type { ChannelBroadcast } from '@/lib/format';

type AdminEventDetail = components['schemas']['AdminEventDetail'];
type AdminChannel = components['schemas']['AdminChannel'];

/** Add and edit share one form. A slug is fixed once chosen, so edit never sends it. */
export function ChannelFormDialog({
  open,
  onOpenChange,
  event,
  channel,
  broadcast,
  broadcastOf,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  event: AdminEventDetail;
  channel?: AdminChannel;
  broadcast?: ChannelBroadcast;
  broadcastOf: (channelId: number) => ChannelBroadcast;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} className={FORM_DIALOG}>
        <ChannelForm
          event={event}
          channel={channel}
          broadcast={broadcast}
          broadcastOf={broadcastOf}
          onSaved={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
