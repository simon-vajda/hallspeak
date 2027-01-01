import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound } from 'lucide-react';
import { LiveWarning } from '@/components/admin/live-warning';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { eventsListQueryOptions, useAdminLive } from '@/lib/admin-queries';
import { voiceAudienceNotice } from '@/lib/ai-key-removal';
import { AI_FEATURES, type AiFeature, removeAiKey, storeAiSettings } from '@/lib/ai-settings';

export function RemoveAiKeyDialog({
  feature,
  open,
  onOpenChange,
}: {
  feature: AiFeature;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const { mutate, isPending, isError, reset } = useMutation({
    mutationFn: () => removeAiKey(feature),
    onSuccess: (settings) => {
      onOpenChange(false);
      storeAiSettings(queryClient, settings);
    },
  });

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        reset();
        onOpenChange(next);
      }}
      icon={<KeyRound className="size-5" />}
      title={`Remove the ${AI_FEATURES[feature].provider} key?`}
      confirmLabel="Remove key"
      cancelLabel="Keep key"
      pending={isPending}
      error={isError ? 'Could not remove the key. It is still saved — try again.' : undefined}
      onConfirm={() => mutate()}
    >
      {feature === 'aiText' ? (
        <p>
          AI text stops in every studio and stays unavailable until a key is saved again. Audio is
          not affected.
        </p>
      ) : (
        <>
          <VoiceAudience />
          <p>
            Every AI voice falls silent for guests until a key is saved again. Interpreted channels
            and AI text are not affected.
          </p>
        </>
      )}
      <p>
        {feature === 'aiText'
          ? 'Channels keep their source and target language.'
          : 'The channels keep their source, language and voice.'}{' '}
        The key cannot be shown or recovered here, so have it ready if you want it back.
      </p>
    </ConfirmDialog>
  );
}

/** Mounted with the dialog's content only, so the page does not poll while it is closed. */
function VoiceAudience() {
  const events = useQuery(eventsListQueryOptions());
  const live = useAdminLive();
  const notice = voiceAudienceNotice(events.data, live);

  return notice && <LiveWarning tone={notice.tone}>{notice.message}</LiveWarning>;
}
