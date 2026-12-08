import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import request from 'supertest';
import { Server as SocketIOServer } from 'socket.io';
import { io as ioClient } from 'socket.io-client';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-at-least-32-characters-long';
process.env.TOKEN_ENCRYPTION_KEY = 'test-encryption-key-at-least-32-chars';
process.env.PUBLIC_SHARE_BASE_URL = 'http://localhost:5173';

const { createApp } = await import('../src/app.js');
const { registerSocketHandlers } = await import('../src/socket/socketHandler.js');
const { SharingLink } = await import('../src/models/SharingLink.js');
const { LocationSession } = await import('../src/models/LocationSession.js');
const { runRetentionCleanup } = await import('../src/services/lifecycleService.js');

describe('GeoPulse Live Location Sharing — Full Flow Integration Tests', () => {
  let mongod;
  let server;
  let io;
  let baseUrl;
  let adminToken;
  let createdLinkId;
  let shareToken;
  let activeSessionId;

  before(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());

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
    await mongoose.disconnect();
    await mongod.stop();
  });

  it('1. Checks setup-status and creates initial admin account, blocking duplicate setup', async () => {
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
      .send({ email: 'hacker@geopulse.test', password: 'AnotherPassword123!' })
      .expect(403);
  });

  it('2. Authenticates admin via login and rejects invalid credentials or unauthenticated access', async () => {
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

  it('3. Generates a cryptographically random sharing link and protects tokenHash', async () => {
    const res = await request(baseUrl)
      .post('/api/admin/links')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ description: 'Emergency pickup verification', expiresInMinutes: 60 })
      .expect(201);

    assert.ok(res.body.shareUrl.includes('/share/'));
    assert.ok(res.body.whatsappUrl.startsWith('https://wa.me/?text='));
    assert.equal(res.body.link.tokenHash, undefined);
    assert.equal(res.body.link.encryptedToken, undefined);

    createdLinkId = res.body.link.id;
    shareToken = res.body.shareUrl.split('/share/')[1];
    assert.ok(shareToken.length >= 32);
  });

  it('4. Validates public share link and rejects missing consent', async () => {
    await request(baseUrl).get('/api/public/share/invalid-token-123456').expect(404);

    const linkRes = await request(baseUrl)
      .get(`/api/public/share/${shareToken}`)
      .expect(200);

    assert.equal(linkRes.body.valid, true);
    assert.equal(linkRes.body.link.description, 'Emergency pickup verification');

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

  it('5. Records consented GPS coordinates and streams real-time Socket.IO updates to admin', async () => {
    const adminSocket = ioClient(baseUrl, {
      auth: { role: 'admin', token: adminToken },
      transports: ['websocket'],
    });

    await new Promise((resolve, reject) => {
      adminSocket.on('connect', resolve);
      adminSocket.on('connect_error', reject);
    });

    const initialLocRes = await request(baseUrl)
      .post(`/api/public/share/${shareToken}/location`)
      .send({
        consentGiven: true,
        latitude: 12.971599,
        longitude: 77.594563,
        accuracy: 18.4,
        displayName: 'Test Driver',
      })
      .expect(200);

    activeSessionId = initialLocRes.body.sessionId;
    assert.ok(activeSessionId.startsWith('sess_'));
    assert.equal(initialLocRes.body.sharingStatus, 'active');

    const recipientSocket = ioClient(baseUrl, {
      auth: { role: 'recipient', shareToken, sessionId: activeSessionId },
      transports: ['websocket'],
    });

    await new Promise((resolve, reject) => {
      recipientSocket.on('connect', resolve);
      recipientSocket.on('connect_error', reject);
    });

    const updatePromise = new Promise((resolve) => {
      adminSocket.once('location:update', resolve);
    });

    const ack = await new Promise((resolve) => {
      recipientSocket.emit(
        'recipient:location',
        { latitude: 12.9722, longitude: 77.5951, accuracy: 9.2 },
        resolve
      );
    });

    assert.equal(ack.ok, true);
    const pushed = await updatePromise;
    assert.equal(pushed.sessionId, activeSessionId);
    assert.equal(pushed.latitude, 12.9722);
    assert.equal(pushed.accuracy, 9.2);

    const dashRes = await request(baseUrl)
      .get('/api/admin/dashboard')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    assert.equal(dashRes.body.stats.totalLinks, 1);
    assert.equal(dashRes.body.stats.activeSessions, 1);
    assert.equal(dashRes.body.activeLocations[0].displayName, 'Test Driver');

    recipientSocket.disconnect();
    adminSocket.disconnect();
  });

  it('6. Stops sharing on recipient request and blocks further updates', async () => {
    const stopRes = await request(baseUrl)
      .post(`/api/public/share/${shareToken}/stop`)
      .send({ sessionId: activeSessionId })
      .expect(200);

    assert.equal(stopRes.body.sharingStatus, 'stopped');
    assert.ok(stopRes.body.stoppedAt);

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
  });

  it('7. Revokes active link and blocks public access', async () => {
    const revokeRes = await request(baseUrl)
      .post(`/api/admin/links/${createdLinkId}/revoke`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    assert.equal(revokeRes.body.link.status, 'revoked');

    const publicRes = await request(baseUrl)
      .get(`/api/public/share/${shareToken}`)
      .expect(410);

    assert.equal(publicRes.body.status, 'revoked');
  });

  it('8. Cleans up old stopped location records according to retention policy', async () => {
    await LocationSession.updateOne(
      { sessionId: activeSessionId },
      { $set: { lastUpdatedAt: new Date(Date.now() - 200 * 60 * 60 * 1000) } }
    );

    const cleanup = await runRetentionCleanup();
    assert.equal(cleanup.deletedSessions, 1);
    const remaining = await LocationSession.countDocuments({ sessionId: activeSessionId });
    assert.equal(remaining, 0);

    const linkCount = await SharingLink.countDocuments();
    assert.equal(linkCount, 1);
  });
});
