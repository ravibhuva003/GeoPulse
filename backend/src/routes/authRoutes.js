import express from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { Admin } from '../models/Admin.js';
import { requireAdmin, signAdminToken } from '../middleware/auth.js';
import { authLimiter } from '../middleware/rateLimit.js';

const router = express.Router();

const credentialsSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address.').toLowerCase(),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
});

router.get('/setup-status', async (_req, res, next) => {
  try {
    const adminCount = await Admin.countDocuments();
    return res.json({ needsSetup: adminCount === 0 });
  } catch (err) {
    return next(err);
  }
});

router.post('/setup', authLimiter, async (req, res, next) => {
  try {
    const adminCount = await Admin.countDocuments();
    if (adminCount > 0) {
      return res.status(403).json({
        error: 'Initial admin setup is already complete. Please sign in.',
      });
    }

    const { email, password } = credentialsSchema.parse(req.body);
    const passwordHash = await bcrypt.hash(password, 12);
    const admin = await Admin.create({ email, passwordHash });
    const token = signAdminToken(admin);

    return res.status(201).json({
      token,
      admin: admin.toJSON(),
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/login', authLimiter, async (req, res, next) => {
  try {
    const { email, password } = credentialsSchema.parse(req.body);

    const admin = await Admin.findOne({ email });
    if (!admin) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const valid = await bcrypt.compare(password, admin.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = signAdminToken(admin);
    return res.json({
      token,
      admin: admin.toJSON(),
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/me', requireAdmin, (req, res) => {
  return res.json({ admin: req.admin.toJSON() });
});

export default router;
