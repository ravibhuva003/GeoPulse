import express from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { requireAdmin } from '../middleware/auth.js';
import { adminApiLimiter } from '../middleware/rateLimit.js';
import { SharingLink } from '../models/SharingLink.js';
import { LocationSession } from '../models/LocationSession.js';
import { LocationUpdate } from '../models/LocationUpdate.js';
import {
  decryptToken,
  encryptToken,
  generateShareToken,
  hashToken,
} from '../utils/crypto.js';
import {
  runRetentionCleanup,
  syncExpiredLinksAndSessions,
} from '../services/lifecycleService.js';

const router = express.Router();

router.use(requireAdmin, adminApiLimiter);

const createLinkSchema = z.object({
  description: z
    .string()
    .trim()
    .min(3, 'Description must be at least 3 characters.')
    .max(240, 'Description cannot exceed 240 characters.'),
  expiresInMinutes: z
    .number()
    .int()
    .min(1, 'Expiration must be at least 1 minute.')
    .max(60 * 24 * 30, 'Expiration cannot exceed 30 days.'),
});

function buildShareUrls(rawToken, description) {
  const shareUrl = `${env.publicShareBaseUrl}/share/${rawToken}`;
  const whatsappText = `Location sharing request (${description}): Please open this link to review and share your location: ${shareUrl}`;
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(whatsappText)}`;
  return { shareUrl, whatsappUrl };
}

function serializeSessionWithLink(session) {
  const obj = session.toJSON ? session.toJSON() : { ...session };
  const linkDoc = obj.sharingLinkId;
  if (linkDoc && typeof linkDoc === 'object') {
    obj.link = {
      id: linkDoc.id || linkDoc._id?.toString(),
      description: linkDoc.description,
      status: linkDoc.status,
      expiresAt: linkDoc.expiresAt,
    };
    obj.sharingLinkId = obj.link.id;
  }
  return obj;
}

router.get('/dashboard', async (req, res, next) => {
  try {
    const io = req.app.get('io');
    await syncExpiredLinksAndSessions(io);

    const [
      totalLinks,
      activeLinks,
      activeSessionsCount,
      totalSessionsCount,
      totalUpdatesCount,
      activeSessions,
      recentSessions,
    ] = await Promise.all([
      SharingLink.countDocuments(),
      SharingLink.countDocuments({ status: 'active' }),
      LocationSession.countDocuments({ sharingStatus: 'active' }),
      LocationSession.countDocuments(),
      LocationUpdate.countDocuments(),
      LocationSession.find({ sharingStatus: 'active' })
        .populate('sharingLinkId', 'description status expiresAt')
        .sort({ lastUpdatedAt: -1 })
        .limit(200),
      LocationSession.find()
        .populate('sharingLinkId', 'description status expiresAt')
        .sort({ lastUpdatedAt: -1 })
        .limit(15),
    ]);

    return res.json({
      stats: {
        totalLinks,
        activeLinks,
        activeSessions: activeSessionsCount,
        totalUsers: totalSessionsCount,
        totalUpdates: totalUpdatesCount,
      },
      activeLocations: activeSessions.map(serializeSessionWithLink),
      recentUpdates: recentSessions.map(serializeSessionWithLink),
      retentionHours: env.locationRetentionHours,
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/links', async (req, res, next) => {
  try {
    const { description, expiresInMinutes } = createLinkSchema.parse(req.body);

    const rawToken = generateShareToken();
    const tokenHash = hashToken(rawToken);
    const encryptedToken = encryptToken(rawToken);
    const expiresAt = new Date(Date.now() + expiresInMinutes * 60 * 1000);

    const link = await SharingLink.create({
      tokenHash,
      encryptedToken,
      description,
      expiresAt,
      createdBy: req.admin._id,
      status: 'active',
    });

    const { shareUrl, whatsappUrl } = buildShareUrls(rawToken, description);
    const serialized = {
      ...link.toJSON(),
      shareUrl,
      whatsappUrl,
      sessionCount: 0,
      activeSessionCount: 0,
    };

    const io = req.app.get('io');
    if (io) {
      io.to('admin:dashboard').emit('link:created', { link: serialized });
    }

    return res.status(201).json({
      link: serialized,
      shareUrl,
      whatsappUrl,
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/links', async (req, res, next) => {
  try {
    const io = req.app.get('io');
    await syncExpiredLinksAndSessions(io);

    const statusFilter = req.query.status;
    const search = (req.query.search || '').toString().trim();

    const query = {};
    if (statusFilter && ['active', 'revoked', 'expired'].includes(statusFilter)) {
      query.status = statusFilter;
    }
    if (search) {
      query.description = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    }

    const links = await SharingLink.find(query)
      .select('+encryptedToken')
      .sort({ createdAt: -1 })
      .limit(200);

    const linkIds = links.map((l) => l._id);
    const sessionStats = await LocationSession.aggregate([
      { $match: { sharingLinkId: { $in: linkIds } } },
      {
        $group: {
          _id: '$sharingLinkId',
          sessionCount: { $sum: 1 },
          activeSessionCount: {
            $sum: { $cond: [{ $eq: ['$sharingStatus', 'active'] }, 1, 0] },
          },
          lastActivityAt: { $max: '$lastUpdatedAt' },
        },
      },
    ]);

    const statsMap = new Map(sessionStats.map((s) => [s._id.toString(), s]));

    const result = links.map((link) => {
      const stats = statsMap.get(link._id.toString());
      const rawToken = decryptToken(link.encryptedToken);
      const urls = rawToken ? buildShareUrls(rawToken, link.description) : null;

      return {
        ...link.toJSON(),
        shareUrl: urls?.shareUrl || null,
        whatsappUrl: urls?.whatsappUrl || null,
        sessionCount: stats?.sessionCount || 0,
        activeSessionCount: stats?.activeSessionCount || 0,
        lastActivityAt: stats?.lastActivityAt || null,
      };
    });

    return res.json({ links: result });
  } catch (err) {
    return next(err);
  }
});

router.get('/links/:id/history', async (req, res, next) => {
  try {
    const io = req.app.get('io');
    await syncExpiredLinksAndSessions(io);

    const link = await SharingLink.findById(req.params.id);
    if (!link) {
      return res.status(404).json({ error: 'Sharing link not found.' });
    }

    const [sessions, updates] = await Promise.all([
      LocationSession.find({ sharingLinkId: link._id }).sort({ consentAt: -1 }),
      LocationUpdate.find({ sharingLinkId: link._id }).sort({ recordedAt: -1 }).limit(100),
    ]);

    return res.json({
      link: link.toJSON(),
      sessions: sessions.map((s) => s.toJSON()),
      updates: updates.map((u) => u.toJSON()),
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/links/:id/revoke', async (req, res, next) => {
  try {
    const link = await SharingLink.findById(req.params.id);
    if (!link) {
      return res.status(404).json({ error: 'Sharing link not found.' });
    }

    if (link.status === 'revoked') {
      return res.json({ link: link.toJSON(), stoppedSessions: 0 });
    }

    const now = new Date();
    link.status = 'revoked';
    link.revokedAt = now;
    await link.save();

    const activeSessions = await LocationSession.find({
      sharingLinkId: link._id,
      sharingStatus: 'active',
    });

    if (activeSessions.length > 0) {
      await LocationSession.updateMany(
        { _id: { $in: activeSessions.map((s) => s._id) } },
        { $set: { sharingStatus: 'stopped', stoppedAt: now } }
      );
    }

    const io = req.app.get('io');
    if (io) {
      io.to('admin:dashboard').emit('link:revoked', {
        linkId: link.id,
        revokedAt: now.toISOString(),
      });
      for (const session of activeSessions) {
        io.to('admin:dashboard').emit('location:stopped', {
          sessionId: session.sessionId,
          sharingLinkId: link.id,
          sharingStatus: 'stopped',
          stoppedAt: now.toISOString(),
        });
        io.to(`session:${session.sessionId}`).emit('session:terminated', {
          reason: 'revoked',
          message: 'This sharing link was revoked by the administrator. Sharing has stopped.',
        });
      }
    }

    return res.json({
      link: link.toJSON(),
      stoppedSessions: activeSessions.length,
    });
  } catch (err) {
    return next(err);
  }
});

router.delete('/links/:id', async (req, res, next) => {
  try {
    const link = await SharingLink.findById(req.params.id);
    if (!link) {
      return res.status(404).json({ error: 'Sharing link not found.' });
    }

    const activeSessions = await LocationSession.find({
      sharingLinkId: link._id,
      sharingStatus: 'active',
    });

    const io = req.app.get('io');
    if (io && activeSessions.length > 0) {
      for (const session of activeSessions) {
        io.to(`session:${session.sessionId}`).emit('session:terminated', {
          reason: 'deleted',
          message: 'This sharing link is no longer available. Sharing has stopped.',
        });
      }
    }

    await Promise.all([
      LocationUpdate.deleteMany({ sharingLinkId: link._id }),
      LocationSession.deleteMany({ sharingLinkId: link._id }),
      SharingLink.deleteOne({ _id: link._id }),
    ]);

    if (io) {
      io.to('admin:dashboard').emit('link:deleted', { linkId: link.id });
    }

    return res.json({ deleted: true, id: link.id });
  } catch (err) {
    return next(err);
  }
});

router.get('/locations/active', async (req, res, next) => {
  try {
    const io = req.app.get('io');
    await syncExpiredLinksAndSessions(io);

    const sessions = await LocationSession.find({ sharingStatus: 'active' })
      .populate('sharingLinkId', 'description status expiresAt')
      .sort({ lastUpdatedAt: -1 });

    return res.json({
      sessions: sessions.map(serializeSessionWithLink),
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/locations/history', async (req, res, next) => {
  try {
    const io = req.app.get('io');
    await syncExpiredLinksAndSessions(io);

    const status = req.query.status;
    const linkId = req.query.linkId;
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
    const page = Math.max(Number(req.query.page) || 1, 1);

    const query = {};
    if (status && ['active', 'stopped', 'expired'].includes(status)) {
      query.sharingStatus = status;
    }
    if (linkId) {
      query.sharingLinkId = linkId;
    }

    const [sessions, total, updates] = await Promise.all([
      LocationSession.find(query)
        .populate('sharingLinkId', 'description status expiresAt')
        .sort({ lastUpdatedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      LocationSession.countDocuments(query),
      LocationUpdate.find(linkId ? { sharingLinkId: linkId } : {})
        .populate('sharingLinkId', 'description')
        .sort({ recordedAt: -1 })
        .limit(100),
    ]);

    return res.json({
      sessions: sessions.map(serializeSessionWithLink),
      updates: updates.map((u) => {
        const obj = u.toJSON();
        if (obj.sharingLinkId && typeof obj.sharingLinkId === 'object') {
          obj.linkDescription = obj.sharingLinkId.description;
          obj.sharingLinkId = obj.sharingLinkId.id || obj.sharingLinkId._id?.toString();
        }
        return obj;
      }),
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
      retentionHours: env.locationRetentionHours,
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/retention/cleanup', async (req, res, next) => {
  try {
    const purgeAllStopped = req.body?.purgeAllStopped === true;
    if (purgeAllStopped) {
      const inactiveSessions = await LocationSession.find({
        sharingStatus: { $in: ['stopped', 'expired'] },
      }).select('_id');
      const ids = inactiveSessions.map((s) => s._id);
      const updatesRes = ids.length
        ? await LocationUpdate.deleteMany({ locationSessionId: { $in: ids } })
        : { deletedCount: 0 };
      const sessionsRes = ids.length
        ? await LocationSession.deleteMany({ _id: { $in: ids } })
        : { deletedCount: 0 };

      return res.json({
        mode: 'purge_all_inactive',
        deletedSessions: sessionsRes.deletedCount || 0,
        deletedUpdates: updatesRes.deletedCount || 0,
      });
    }

    const result = await runRetentionCleanup();
    return res.json({
      mode: 'policy',
      retentionHours: env.locationRetentionHours,
      ...result,
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
