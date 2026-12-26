import * as routes from '@hallspeak/contract/routes';
import { OpenAPIHono } from '@hono/zod-openapi';
import {
  deleteChannel,
  getChannelById,
  regenerateSpeakerCode,
  updateChannel,
} from '../../../core/channels.service';
import { revokeChannel, setChannelHidden } from '../../../core/media';
import { notifications } from '../../../core/notifications';
import { db } from '../../../db';
import { AppError } from '../../../lib/problem';
import { defaultHook } from '../../default-hook';
import { toAdminChannel } from '../../mappers/channels.mapper';

// Channels are addressed directly rather than under their event: nesting would buy a
// consistency check the FK already guarantees.
const channelNotFound = { code: 'not_found', message: 'No such channel.' } as const;

/**
 * Every write here that takes access away also stops the audio, and an update always does so
 * *after* the write has committed: the database stays the authority on what is enabled, and the
 * socket layer does the disconnecting from the published fact. Without this, a
 * regenerated speaker code would leave whoever holds the old one broadcasting — which is
 * the entire purpose of regenerating it.
 */
export const adminChannelRoutes = new OpenAPIHono({ defaultHook })
  .openapi(routes.adminPatchChannel, (c) => {
    const previous = getChannelById(db, c.req.valid('param').id);
    let updated: ReturnType<typeof updateChannel>;
    try {
      updated = updateChannel(db, c.req.valid('param').id, c.req.valid('json'));
    } catch (err) {
      if (!(err instanceof AppError)) {
        throw err;
      }
      return c.json({ code: err.code, message: err.message }, 400);
    }
    if (!updated) {
      return c.json(channelNotFound, 404);
    }
    // Before a revocation: guests hear that the channel ended, and a hidden one no longer
    // tells them anything.
    if (previous && previous.hidden !== updated.hidden) {
      setChannelHidden(
        { eventId: updated.eventId, channelId: updated.id, slug: updated.slug },
        updated.hidden,
      );
    }
    // Only disabling revokes; a rename or an enable takes nobody's access away.
    if (updated.enabled === false) {
      revokeChannel(updated.eventId, updated.id, 'access_revoked');
    }
    notifications.publish({ type: 'channels-changed', eventId: updated.eventId });
    return c.json(toAdminChannel(updated), 200);
  })

  .openapi(routes.adminDeleteChannel, (c) => {
    const { id } = c.req.valid('param');
    const channel = getChannelById(db, id);
    if (!channel) {
      return c.json(channelNotFound, 404);
    }
    // Before the delete, and in the same synchronous step: the row says whether guests may
    // hear that the broadcast ended.
    revokeChannel(channel.eventId, channel.id, 'access_revoked');
    deleteChannel(db, id);
    notifications.publish({ type: 'channels-changed', eventId: channel.eventId });
    return c.body(null, 204);
  })

  .openapi(routes.adminRegenerateSpeakerCode, (c) => {
    const updated = regenerateSpeakerCode(db, c.req.valid('param').id);
    if (!updated) {
      return c.json(channelNotFound, 404);
    }
    // The sole mitigation for a leaked speaker code, and worth nothing unless it also
    // evicts whoever is holding the old one right now.
    revokeChannel(updated.eventId, updated.id, 'access_revoked');
    return c.json(toAdminChannel(updated), 200);
  });
