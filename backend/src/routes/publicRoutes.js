import express from 'express';
import { z } from 'zod';
import { publicShareLimiter } from '../middleware/rateLimit.js';
import { SharingLink } from '../models/SharingLink.js';
import { LocationSession } from '../models/LocationSession.js';
import { LocationUpdate } from '../models/LocationUpdate.js';
import { generateSessionId, hashToken } from '../utils/crypto.js';
import { syncExpiredLinksAndSessions } from '../services/lifecycleService.js';

const router = express.Router();

router.use(publicShareLimiter);

const locationPayloadSchema = z.object({
  consentGiven: z.literal(true, {
    errorMap: () => ({ message: 'Explicit user consent is required before sharing location.' }),
  }),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracy: z.number().min(0).max(1000000),
  sessionId: z.string().trim().min(8).max(64).optional(),
  displayName: z.string().trim().max(80).optional().nullable(),
});

const stopPayloadSchema = z.object({
  sessionId: z.string().trim().min(8).max(64),
});

async function resolveLinkByToken(rawToken, io) {
  await syncExpiredLinksAndSessions(io);
  if (!rawToken || typeof rawToken !== 'string' || rawToken.length < 16) {
    return { errorStatus: 404, errorCode: 'invalid', message: 'Invalid sharing link.' };
  }
  const tokenHash = hashToken(rawToken);
  const link = await SharingLink.findOne({ tokenHash });
  if (!link) {
    return { errorStatus: 404, errorCode: 'invalid', message: 'This sharing link is invalid or no longer exists.' };
  }
  if (link.status === 'revoked') {
    return {
      errorStatus: 410,
      errorCode: 'revoked',
      message: 'This sharing link has been revoked by the administrator.',
      link,
    };
  }
  if (link.status === 'expired' || new Date(link.expiresAt).getTime() <= Date.now()) {
    if (link.status === 'active') {
      link.status = 'expired';
      await link.save();
    }
    return {
      errorStatus: 410,
      errorCode: 'expired',
      message: 'This sharing link has expired.',
      link,
    };
  }
  return { link };
}

router.get('/share/:token', async (req, res, next) => {
  try {
    const io = req.app.get('io');
    const resolved = await resolveLinkByToken(req.params.token, io);
    if (resolved.errorStatus) {
      return res.status(resolved.errorStatus).json({
        valid: false,
        status: resolved.errorCode,
        error: resolved.message,
        description: resolved.link?.description || null,
        expiresAt: resolved.link?.expiresAt || null,
      });
    }

    const { link } = resolved;
    return res.json({
      valid: true,
      status: 'active',
      link: {
        id: link.id,
        description: link.description,
        expiresAt: link.expiresAt,
        createdAt: link.createdAt,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/share/:token/location', async (req, res, next) => {
  try {
    const io = req.app.get('io');
    const resolved = await resolveLinkByToken(req.params.token, io);
    if (resolved.errorStatus) {
      return res.status(resolved.errorStatus).json({
        error: resolved.message,
        status: resolved.errorCode,
      });
    }

    const { link } = resolved;
    const payload = locationPayloadSchema.parse(req.body);
    const now = new Date();

    let session = null;
    if (payload.sessionId) {
      session = await LocationSession.findOne({
        sessionId: payload.sessionId,
        sharingLinkId: link._id,
      });

      if (session && session.sharingStatus !== 'active') {
        return res.status(409).json({
          error: 'This location sharing session has already stopped.',
          sharingStatus: session.sharingStatus,
        });
      }
    }

    if (!session) {
      session = await LocationSession.create({
        sharingLinkId: link._id,
        sessionId: generateSessionId(),
        displayName: payload.displayName || null,
        latitude: payload.latitude,
        longitude: payload.longitude,
        accuracy: payload.accuracy,
        consentAt: now,
        lastUpdatedAt: now,
        sharingStatus: 'active',
        stoppedAt: null,
        updateCount: 1,
      });
    } else {
      session.latitude = payload.latitude;
      session.longitude = payload.longitude;
      session.accuracy = payload.accuracy;
      if (payload.displayName) {
        session.displayName = payload.displayName;
      }
      session.lastUpdatedAt = now;
      session.updateCount = (session.updateCount || 1) + 1;
      await session.save();
    }

    await LocationUpdate.create({
      locationSessionId: session._id,
      sharingLinkId: link._id,
      sessionId: session.sessionId,
      latitude: payload.latitude,
      longitude: payload.longitude,
      accuracy: payload.accuracy,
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

    if (io) {
      io.to('admin:dashboard').emit('location:update', eventPayload);
    }

    return res.status(200).json({
      sessionId: session.sessionId,
      sharingStatus: session.sharingStatus,
      consentAt: session.consentAt,
      lastUpdatedAt: session.lastUpdatedAt,
      expiresAt: link.expiresAt,
      latitude: session.latitude,
      longitude: session.longitude,
      accuracy: session.accuracy,
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/share/:token/stop', async (req, res, next) => {
  try {
    const io = req.app.get('io');
    const tokenHash = hashToken(req.params.token);
    const link = await SharingLink.findOne({ tokenHash });
    if (!link) {
      return res.status(404).json({ error: 'Sharing link not found.' });
    }

    const { sessionId } = stopPayloadSchema.parse(req.body);
    const session = await LocationSession.findOne({
      sharingLinkId: link._id,
      sessionId,
    });

    if (!session) {
      return res.status(404).json({ error: 'Location session not found.' });
    }

    const now = new Date();
    if (session.sharingStatus === 'active') {
      session.sharingStatus = 'stopped';
      session.stoppedAt = now;
      await session.save();
    }

    if (io) {
      io.to('admin:dashboard').emit('location:stopped', {
        sessionId: session.sessionId,
        sharingLinkId: link.id,
        sharingStatus: session.sharingStatus,
        stoppedAt: session.stoppedAt?.toISOString() || now.toISOString(),
      });
      io.to(`session:${session.sessionId}`).emit('session:terminated', {
        reason: 'stopped',
        message: 'You have stopped sharing your location.',
      });
    }

    return res.json({
      sessionId: session.sessionId,
      sharingStatus: session.sharingStatus,
      stoppedAt: session.stoppedAt,
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
