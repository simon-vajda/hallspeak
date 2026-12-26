import { useQueryClient } from '@tanstack/react-query';
import { KeyRound } from 'lucide-react';
import { useState } from 'react';
import { $api } from '@/api/client';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { storeAiSettings } from '@/lib/ai-settings';

export function RemoveAiKeyDialog({
  provider,
  open,
  onOpenChange,
}: {
  provider: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [failed, setFailed] = useState(false);
  const { mutate, isPending } = $api.useMutation('delete', '/admin/ai-settings/ai-text', {
    onMutate: () => setFailed(false),
    onSuccess: (settings) => {
      onOpenChange(false);
      storeAiSettings(queryClient, settings);
    },
    onError: () => setFailed(true),
  });

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      icon={<KeyRound className="size-5" />}
      title={`Remove the ${provider} key?`}
      confirmLabel="Remove key"
      cancelLabel="Keep key"
      pending={isPending}
      error={failed ? 'Could not remove the key. It is still saved — try again.' : undefined}
      onConfirm={() => mutate({})}
    >
      <p>
        AI text stops in every studio and stays unavailable until a key is saved again. Audio is not
        affected.
      </p>
      <p>
        Channels keep their source and target language. The key cannot be shown or recovered here,
        so have it ready if you want it back.
      </p>
    </ConfirmDialog>
  );
}
