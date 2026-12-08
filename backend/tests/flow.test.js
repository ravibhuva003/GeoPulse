import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import request from 'supertest';
import { Server as SocketIOServer } from 'socket.io';
import { io as ioClient } from 'socket.io-client';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-at-least-32-characters-long';
process.env.TOKEN_ENCRYPTION_KEY = 'test-encryption-key-at-least-32-chars';
process.env.PUBLIC_SHARE_BASE_URL = 'http://localhost:5173';

const { createApp } = await import('../src/app.js');
const { registerSocketHandlers } = await import('../src/socket/socketHandler.js');
const { Admin } = await import('../src/models/Admin.js');
const { SharingLink } = await import('../src/models/SharingLink.js');
const { LocationSession } = await import('../src/models/LocationSession.js');
const { LocationUpdate } = await import('../src/models/LocationUpdate.js');

/**
 * Lightweight in-memory persistence adapter for Mongoose Model static/instance methods
 * so API + JWT + Crypto + Socket.IO flows can be tested without external DB binaries.
 */
function installInMemoryModelAdapters() {
  const stores = {
    admins: [],
    links: [],
    sessions: [],
    updates: [],
  };

  const makeId = () => crypto.randomBytes(12).toString('hex');

  const matchesQuery = (doc, query = {}) => {
    for (const [key, val] of Object.entries(query)) {
      if (key === '$or') {
        if (!val.some((sub) => matchesQuery(doc, sub))) return false;
        continue;
      }
      const docVal = doc[key]?.toString?.() ?? doc[key];
      if (val && typeof val === 'object' && !Array.isArray(val) && !(val instanceof Date)) {
        if ('$in' in val) {
          const allowed = val.$in.map((x) => x.toString());
          if (!allowed.includes(docVal)) return false;
          continue;
        }
        if ('$lte' in val) {
          if (!(new Date(doc[key]).getTime() <= new Date(val.$lte).getTime())) return false;
          continue;
        }
        if ('$lt' in val) {
          if (!(new Date(doc[key]).getTime() < new Date(val.$lt).getTime())) return false;
          continue;
        }
        if ('$regex' in val) {
          const re = new RegExp(val.$regex, val.$options || '');
          if (!re.test(String(doc[key] || ''))) return false;
          continue;
        }
      }
      if (docVal !== (val?.toString?.() ?? val)) return false;
    }
    return true;
  };

  const makeChain = (items) => {
    let list = [...items];
    const chain = {
      select() { return chain; },
      populate(field) {
        if (field === 'sharingLinkId') {
          list = list.map((item) => {
            const link = stores.links.find((l) => l._id === item.sharingLinkId);
            return {
              ...item,
              sharingLinkId: link ? { ...link, id: link._id } : item.sharingLinkId,
            };
          });
        }
        return chain;
      },
      sort(spec) {
        const [[field, dir]] = Object.entries(spec);
        list.sort((a, b) => (new Date(a[field]) - new Date(b[field])) * dir);
        return chain;
      },
      skip(n) { list = list.slice(n); return chain; },
      limit(n) { list = list.slice(0, n); return chain; },
      then(resolve) { return Promise.resolve(list).then(resolve); },
    };
    return chain;
  };

  const wrapLink = (raw) => ({
    ...raw,
    id: raw._id,
    isCurrentlyActive() {
      return this.status === 'active' && new Date(this.expiresAt).getTime() > Date.now();
    },
    async save() {
      const idx = stores.links.findIndex((x) => x._id === this._id);
      if (idx >= 0) stores.links[idx] = { ...this };
      return this;
    },
    toJSON() {
      const copy = { ...this, id: this._id };
      delete copy._id;
      delete copy.tokenHash;
      delete copy.encryptedToken;
      delete copy.save;
      delete copy.toJSON;
      delete copy.isCurrentlyActive;
      return copy;
    },
  });

  const wrapSession = (raw) => ({
    ...raw,
    id: raw._id,
    async save() {
      const idx = stores.sessions.findIndex((x) => x._id === this._id);
      if (idx >= 0) stores.sessions[idx] = { ...this };
      return this;
    },
    toJSON() {
      const copy = { ...this, id: this._id };
      delete copy._id;
      delete copy.save;
      delete copy.toJSON;
      return copy;
    },
  });

  const wrapAdmin = (raw) => ({
    ...raw,
    id: raw._id,
    toJSON() {
      const copy = { ...this, id: this._id };
      delete copy._id;
      delete copy.passwordHash;
      delete copy.toJSON;
      return copy;
    },
  });

  Admin.countDocuments = async (q = {}) => stores.admins.filter((d) => matchesQuery(d, q)).length;
  Admin.create = async (data) => {
    const doc = { _id: makeId(), createdAt: new Date(), ...data };
    stores.admins.push(doc);
    return wrapAdmin(doc);
  };
  Admin.findOne = async (q) => {
    const hit = stores.admins.find((d) => matchesQuery(d, q));
    return hit ? wrapAdmin(hit) : null;
  };
  Admin.findById = async (id) => {
    const hit = stores.admins.find((d) => d._id === id);
    return hit ? wrapAdmin(hit) : null;
  };

  SharingLink.countDocuments = async (q = {}) => stores.links.filter((d) => matchesQuery(d, q)).length;
  SharingLink.create = async (data) => {
    const doc = { _id: makeId(), createdAt: new Date(), status: 'active', revokedAt: null, ...data };
    stores.links.push(doc);
    return wrapLink(doc);
  };
  SharingLink.find = (q = {}) => makeChain(stores.links.filter((d) => matchesQuery(d, q)).map(wrapLink));
  SharingLink.findOne = async (q) => {
    const hit = stores.links.find((d) => matchesQuery(d, q));
    return hit ? wrapLink(hit) : null;
  };
  SharingLink.findById = async (id) => {
    const hit = stores.links.find((d) => d._id === id);
    return hit ? wrapLink(hit) : null;
  };
  SharingLink.updateMany = async (q, update) => {
    let count = 0;
    for (const d of stores.links) {
      if (matchesQuery(d, q)) {
        Object.assign(d, update.$set);
        count += 1;
      }
    }
    return { modifiedCount: count };
  };
  SharingLink.deleteOne = async (q) => {
    const idx = stores.links.findIndex((d) => matchesQuery(d, q));
    if (idx >= 0) stores.links.splice(idx, 1);
    return { deletedCount: idx >= 0 ? 1 : 0 };
  };

  LocationSession.countDocuments = async (q = {}) =>
    stores.sessions.filter((d) => matchesQuery(d, q)).length;
  LocationSession.create = async (data) => {
    const doc = { _id: makeId(), updateCount: 1, stoppedAt: null, ...data };
    stores.sessions.push(doc);
    return wrapSession(doc);
  };
  LocationSession.find = (q = {}) =>
    makeChain(stores.sessions.filter((d) => matchesQuery(d, q)).map(wrapSession));
  LocationSession.findOne = async (q) => {
    const hit = stores.sessions.find((d) => matchesQuery(d, q));
    return hit ? wrapSession(hit) : null;
  };
  LocationSession.updateMany = async (q, update) => {
    let count = 0;
    for (const d of stores.sessions) {
      if (matchesQuery(d, q)) {
        Object.assign(d, update.$set);
        count += 1;
      }
    }
    return { modifiedCount: count };
  };
  LocationSession.deleteMany = async (q) => {
    const before = stores.sessions.length;
    stores.sessions = stores.sessions.filter((d) => !matchesQuery(d, q));
    return { deletedCount: before - stores.sessions.length };
  };
  LocationSession.aggregate = async () => {
    const map = new Map();
    for (const s of stores.sessions) {
      const k = s.sharingLinkId;
      const cur = map.get(k) || { _id: k, sessionCount: 0, activeSessionCount: 0, lastActivityAt: null };
      cur.sessionCount += 1;
      if (s.sharingStatus === 'active') cur.activeSessionCount += 1;
      if (!cur.lastActivityAt || s.lastUpdatedAt > cur.lastActivityAt) cur.lastActivityAt = s.lastUpdatedAt;
      map.set(k, cur);
    }
    return Array.from(map.values());
  };

  LocationUpdate.countDocuments = async (q = {}) =>
    stores.updates.filter((d) => matchesQuery(d, q)).length;
  LocationUpdate.create = async (data) => {
    const doc = { _id: makeId(), recordedAt: new Date(), ...data };
    stores.updates.push(doc);
    return { ...doc, id: doc._id, toJSON: () => ({ ...doc, id: doc._id }) };
  };
  LocationUpdate.find = (q = {}) =>
    makeChain(
      stores.updates
        .filter((d) => matchesQuery(d, q))
        .map((d) => ({ ...d, id: d._id, toJSON: () => ({ ...d, id: d._id }) }))
    );
  LocationUpdate.deleteMany = async (q) => {
    const before = stores.updates.length;
    stores.updates = stores.updates.filter((d) => !matchesQuery(d, q));
    return { deletedCount: before - stores.updates.length };
  };

  return stores;
}

describe('GeoPulse API + Auth + Socket.IO End-to-End Flow Tests (In-Memory Store)', () => {
  let server;
  let io;
  let baseUrl;
  let adminToken;
  let createdLinkId;
  let shareToken;
  let activeSessionId;

  before(async () => {
    installInMemoryModelAdapters();
    const app = createApp();
    server = http.createServer(app);
    io = new SocketIOServer(server, { cors: { origin: '*' } });
    app.set('io', io);
    registerSocketHandlers(io);

    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    io.close();
    await new Promise((resolve) => server.close(resolve));
  });

  it('creates initial admin account once and blocks second setup attempt', async () => {
    const statusRes = await request(baseUrl).get('/api/auth/setup-status').expect(200);
    assert.equal(statusRes.body.needsSetup, true);

    const setupRes = await request(baseUrl)
      .post('/api/auth/setup')
      .send({ email: 'admin@geopulse.test', password: 'StrongPassword123!' })
      .expect(201);

    assert.ok(setupRes.body.token);
    assert.equal(setupRes.body.admin.email, 'admin@geopulse.test');
    assert.equal(setupRes.body.admin.passwordHash, undefined);

    await request(baseUrl)
      .post('/api/auth/setup')
      .send({ email: 'second@geopulse.test', password: 'StrongPassword123!' })
      .expect(403);
  });

  it('enforces JWT authentication on admin routes and validates login', async () => {
    await request(baseUrl).get('/api/admin/dashboard').expect(401);
    await request(baseUrl)
      .post('/api/auth/login')
      .send({ email: 'admin@geopulse.test', password: 'WrongPassword!' })
      .expect(401);

    const loginRes = await request(baseUrl)
      .post('/api/auth/login')
      .send({ email: 'admin@geopulse.test', password: 'StrongPassword123!' })
      .expect(200);

    adminToken = loginRes.body.token;
    assert.ok(adminToken);
  });

  it('generates cryptographically random sharing link without exposing tokenHash', async () => {
    const res = await request(baseUrl)
      .post('/api/admin/links')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ description: 'Delivery check-in', expiresInMinutes: 60 })
      .expect(201);

    assert.ok(res.body.shareUrl.includes('/share/'));
    assert.ok(res.body.whatsappUrl.startsWith('https://wa.me/?text='));
    assert.equal(res.body.link.tokenHash, undefined);

    createdLinkId = res.body.link.id;
    shareToken = res.body.shareUrl.split('/share/')[1];
    assert.ok(shareToken.length >= 32);
  });

  it('requires explicit consent on public location submission', async () => {
    const linkRes = await request(baseUrl)
      .get(`/api/public/share/${shareToken}`)
      .expect(200);

    assert.equal(linkRes.body.valid, true);
    assert.equal(linkRes.body.link.description, 'Delivery check-in');

    await request(baseUrl)
      .post(`/api/public/share/${shareToken}/location`)
      .send({
        consentGiven: false,
        latitude: 12.9716,
        longitude: 77.5946,
        accuracy: 15,
      })
      .expect(400);
  });

  it('records consented coordinates and broadcasts live Socket.IO updates to admin', async () => {
    const adminSocket = ioClient(baseUrl, {
      auth: { role: 'admin', token: adminToken },
      transports: ['websocket'],
    });
    await new Promise((resolve, reject) => {
      adminSocket.on('connect', resolve);
      adminSocket.on('connect_error', reject);
    });

    const locRes = await request(baseUrl)
      .post(`/api/public/share/${shareToken}/location`)
      .send({
        consentGiven: true,
        latitude: 12.971599,
        longitude: 77.594563,
        accuracy: 14,
        displayName: 'Courier A',
      })
      .expect(200);

    activeSessionId = locRes.body.sessionId;
    assert.ok(activeSessionId.startsWith('sess_'));

    const recipientSocket = ioClient(baseUrl, {
      auth: { role: 'recipient', shareToken, sessionId: activeSessionId },
      transports: ['websocket'],
    });
    await new Promise((resolve, reject) => {
      recipientSocket.on('connect', resolve);
      recipientSocket.on('connect_error', reject);
    });

    const pushedPromise = new Promise((resolve) => adminSocket.once('location:update', resolve));

    const ack = await new Promise((resolve) => {
      recipientSocket.emit(
        'recipient:location',
        { latitude: 12.973, longitude: 77.596, accuracy: 8.5 },
        resolve
      );
    });

    assert.equal(ack.ok, true);
    const pushed = await pushedPromise;
    assert.equal(pushed.sessionId, activeSessionId);
    assert.equal(pushed.latitude, 12.973);
    assert.equal(pushed.accuracy, 8.5);

    const dashRes = await request(baseUrl)
      .get('/api/admin/dashboard')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    assert.equal(dashRes.body.stats.totalLinks, 1);
    assert.equal(dashRes.body.stats.activeSessions, 1);

    recipientSocket.disconnect();
    adminSocket.disconnect();
  });

  it('stops sharing when recipient stops and revokes link on admin action', async () => {
    const stopRes = await request(baseUrl)
      .post(`/api/public/share/${shareToken}/stop`)
      .send({ sessionId: activeSessionId })
      .expect(200);
    assert.equal(stopRes.body.sharingStatus, 'stopped');

    await request(baseUrl)
      .post(`/api/public/share/${shareToken}/location`)
      .send({
        consentGiven: true,
        sessionId: activeSessionId,
        latitude: 12.98,
        longitude: 77.6,
        accuracy: 10,
      })
      .expect(409);

    const revokeRes = await request(baseUrl)
      .post(`/api/admin/links/${createdLinkId}/revoke`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    assert.equal(revokeRes.body.link.status, 'revoked');

    const checkRevoked = await request(baseUrl)
      .get(`/api/public/share/${shareToken}`)
      .expect(410);
    assert.equal(checkRevoked.body.status, 'revoked');
  });
});
