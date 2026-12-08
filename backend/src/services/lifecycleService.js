import { env } from '../config/env.js';
import { SharingLink } from '../models/SharingLink.js';
import { LocationSession } from '../models/LocationSession.js';
import { LocationUpdate } from '../models/LocationUpdate.js';

/**
 * Marks any active SharingLinks whose expiresAt has passed as 'expired',
 * and transitions their active LocationSessions to 'expired'.
 */
export async function syncExpiredLinksAndSessions(io = null) {
  const now = new Date();
  const expiredLinks = await SharingLink.find({
    status: 'active',
    expiresAt: { $lte: now },
  }).select('_id');

  if (expiredLinks.length === 0) return { expiredLinksCount: 0, expiredSessionsCount: 0 };

  const linkIds = expiredLinks.map((l) => l._id);

  await SharingLink.updateMany(
    { _id: { $in: linkIds }, status: 'active' },
    { $set: { status: 'expired' } }
  );

  const affectedSessions = await LocationSession.find({
    sharingLinkId: { $in: linkIds },
    sharingStatus: 'active',
  });

  if (affectedSessions.length > 0) {
    await LocationSession.updateMany(
      { _id: { $in: affectedSessions.map((s) => s._id) } },
      { $set: { sharingStatus: 'expired', stoppedAt: now } }
    );

    if (io) {
      for (const session of affectedSessions) {
        io.to('admin:dashboard').emit('session:expired', {
          sessionId: session.sessionId,
          sharingLinkId: session.sharingLinkId.toString(),
          stoppedAt: now.toISOString(),
        });
        io.to(`session:${session.sessionId}`).emit('session:terminated', {
          reason: 'expired',
          message: 'This sharing link has expired. Location sharing has been stopped.',
        });
      }
    }
  }

  return {
    expiredLinksCount: linkIds.length,
    expiredSessionsCount: affectedSessions.length,
  };
}

/**
 * Deletes stopped/expired location records older than the configured retention period.
 */
export async function runRetentionCleanup() {
  const cutoff = new Date(Date.now() - env.locationRetentionHours * 60 * 60 * 1000);

  const staleSessions = await LocationSession.find({
    sharingStatus: { $in: ['stopped', 'expired'] },
    lastUpdatedAt: { $lt: cutoff },
  }).select('_id');

  const staleIds = staleSessions.map((s) => s._id);

  const deletedUpdates = await LocationUpdate.deleteMany({
    $or: [
      { recordedAt: { $lt: cutoff } },
      ...(staleIds.length > 0 ? [{ locationSessionId: { $in: staleIds } }] : []),
    ],
  });

  let deletedSessionsCount = 0;
  if (staleIds.length > 0) {
    const res = await LocationSession.deleteMany({ _id: { $in: staleIds } });
    deletedSessionsCount = res.deletedCount || 0;
  }

  return {
    cutoff: cutoff.toISOString(),
    deletedSessions: deletedSessionsCount,
    deletedUpdates: deletedUpdates.deletedCount || 0,
  };
}

export function startLifecycleJobs(io) {
  const expiryTimer = setInterval(() => {
    syncExpiredLinksAndSessions(io).catch((err) =>
      console.error('[Lifecycle] Expiry sync failed:', err.message)
    );
  }, 30 * 1000);

  const retentionTimer = setInterval(() => {
    runRetentionCleanup().catch((err) =>
      console.error('[Lifecycle] Retention cleanup failed:', err.message)
    );
  }, 15 * 60 * 1000);

  return () => {
    clearInterval(expiryTimer);
    clearInterval(retentionTimer);
  };
}
