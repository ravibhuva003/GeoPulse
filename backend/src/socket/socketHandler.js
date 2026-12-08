import { z } from 'zod';
import { verifyJwtToken } from '../middleware/auth.js';
import { Admin } from '../models/Admin.js';
import { SharingLink } from '../models/SharingLink.js';
import { LocationSession } from '../models/LocationSession.js';
import { LocationUpdate } from '../models/LocationUpdate.js';
import { hashToken } from '../utils/crypto.js';
import { syncExpiredLinksAndSessions } from '../services/lifecycleService.js';

const socketLocationSchema = z.object({
  shareToken: z.string().min(16),
  sessionId: z.string().min(8).max(64),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracy: z.number().min(0).max(1000000),
});

export function registerSocketHandlers(io) {
  io.use(async (socket, next) => {
    try {
      const auth = socket.handshake.auth || {};

      if (auth.role === 'admin') {
        if (!auth.token) {
          return next(new Error('Admin token required.'));
        }
        const payload = verifyJwtToken(auth.token);
        if (!payload?.sub || payload.role !== 'admin') {
          return next(new Error('Invalid admin token.'));
        }
        const admin = await Admin.findById(payload.sub);
        if (!admin) {
          return next(new Error('Admin account not found.'));
        }
        socket.data.role = 'admin';
        socket.data.adminId = admin.id;
        return next();
      }

      if (auth.role === 'recipient') {
        const { shareToken, sessionId } = auth;
        if (!shareToken || !sessionId) {
          return next(new Error('Share token and session ID are required.'));
        }
        const link = await SharingLink.findOne({ tokenHash: hashToken(shareToken) });
        if (!link || !link.isCurrentlyActive()) {
          return next(new Error('Sharing link is inactive or expired.'));
        }
        const session = await LocationSession.findOne({
          sharingLinkId: link._id,
          sessionId,
          sharingStatus: 'active',
        });
        if (!session) {
          return next(new Error('Active location session not found.'));
        }
        socket.data.role = 'recipient';
        socket.data.shareToken = shareToken;
        socket.data.sessionId = sessionId;
        socket.data.sharingLinkId = link._id.toString();
        return next();
      }

      return next(new Error('Unauthorized socket connection.'));
    } catch {
      return next(new Error('Authentication failed.'));
    }
  });

  io.on('connection', (socket) => {
    if (socket.data.role === 'admin') {
      socket.join('admin:dashboard');
    } else if (socket.data.role === 'recipient') {
      socket.join(`session:${socket.data.sessionId}`);
    }

    socket.on('recipient:location', async (rawPayload, ack) => {
      try {
        if (socket.data.role !== 'recipient') {
          return ack?.({ ok: false, error: 'Forbidden.' });
        }

        await syncExpiredLinksAndSessions(io);

        const parsed = socketLocationSchema.safeParse({
          ...rawPayload,
          shareToken: socket.data.shareToken,
          sessionId: socket.data.sessionId,
        });

        if (!parsed.success) {
          return ack?.({ ok: false, error: 'Invalid location payload.' });
        }

        const { shareToken, sessionId, latitude, longitude, accuracy } = parsed.data;
        const link = await SharingLink.findOne({ tokenHash: hashToken(shareToken) });

        if (!link || !link.isCurrentlyActive()) {
          socket.emit('session:terminated', {
            reason: link?.status === 'revoked' ? 'revoked' : 'expired',
            message: 'Sharing link is no longer active. Location updates have stopped.',
          });
          return ack?.({ ok: false, error: 'Sharing link is no longer active.' });
        }

        const session = await LocationSession.findOne({
          sharingLinkId: link._id,
          sessionId,
        });

        if (!session || session.sharingStatus !== 'active') {
          socket.emit('session:terminated', {
            reason: session?.sharingStatus || 'stopped',
            message: 'Sharing session is no longer active.',
          });
          return ack?.({ ok: false, error: 'Sharing session is no longer active.' });
        }

        const now = new Date();
        session.latitude = latitude;
        session.longitude = longitude;
        session.accuracy = accuracy;
        session.lastUpdatedAt = now;
        session.updateCount = (session.updateCount || 1) + 1;
        await session.save();

        await LocationUpdate.create({
          locationSessionId: session._id,
          sharingLinkId: link._id,
          sessionId: session.sessionId,
          latitude,
          longitude,
          accuracy,
          recordedAt: now,
        });

        const eventPayload = {
          ...session.toJSON(),
          link: {
            id: link.id,
            description: link.description,
            status: link.status,
            expiresAt: link.expiresAt,
          },
        };

        io.to('admin:dashboard').emit('location:update', eventPayload);
        return ack?.({
          ok: true,
          lastUpdatedAt: now.toISOString(),
          updateCount: session.updateCount,
        });
      } catch (err) {
        console.error('[Socket] recipient:location error:', err.message);
        return ack?.({ ok: false, error: 'Failed to record location update.' });
      }
    });

    socket.on('recipient:stop', async (ack) => {
      try {
        if (socket.data.role !== 'recipient') {
          return ack?.({ ok: false, error: 'Forbidden.' });
        }

        const session = await LocationSession.findOne({
          sessionId: socket.data.sessionId,
          sharingLinkId: socket.data.sharingLinkId,
        });

        if (session && session.sharingStatus === 'active') {
          const now = new Date();
          session.sharingStatus = 'stopped';
          session.stoppedAt = now;
          await session.save();

          io.to('admin:dashboard').emit('location:stopped', {
            sessionId: session.sessionId,
            sharingLinkId: socket.data.sharingLinkId,
            sharingStatus: 'stopped',
            stoppedAt: now.toISOString(),
          });
        }

        return ack?.({ ok: true });
      } catch (err) {
        console.error('[Socket] recipient:stop error:', err.message);
        return ack?.({ ok: false, error: 'Failed to stop sharing.' });
      }
    });
  });
}
