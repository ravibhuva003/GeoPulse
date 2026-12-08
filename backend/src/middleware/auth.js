import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { Admin } from '../models/Admin.js';

export function signAdminToken(admin) {
  return jwt.sign(
    {
      sub: admin.id || admin._id.toString(),
      email: admin.email,
      role: 'admin',
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

export function verifyJwtToken(token) {
  return jwt.verify(token, env.jwtSecret);
}

export async function requireAdmin(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

    if (!token) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    const payload = verifyJwtToken(token);
    if (!payload?.sub || payload.role !== 'admin') {
      return res.status(401).json({ error: 'Invalid authentication token.' });
    }

    const admin = await Admin.findById(payload.sub);
    if (!admin) {
      return res.status(401).json({ error: 'Admin account not found.' });
    }

    req.admin = admin;
    return next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Session expired. Please sign in again.' });
    }
    return res.status(401).json({ error: 'Invalid authentication token.' });
  }
}
