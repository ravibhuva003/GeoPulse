import crypto from 'crypto';
import { Admin } from '../models/Admin.js';
import { SharingLink } from '../models/SharingLink.js';
import { LocationSession } from '../models/LocationSession.js';
import { LocationUpdate } from '../models/LocationUpdate.js';

/**
 * Installs an in-memory persistence adapter onto the Mongoose models when
 * running local development without an external MongoDB instance.
 */
export function installInMemoryAdapter() {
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
      select() {
        return chain;
      },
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
      skip(n) {
        list = list.slice(n);
        return chain;
      },
      limit(n) {
        list = list.slice(0, n);
        return chain;
      },
      then(resolve, reject) {
        return Promise.resolve(list).then(resolve, reject);
      },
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

  SharingLink.countDocuments = async (q = {}) =>
    stores.links.filter((d) => matchesQuery(d, q)).length;
  SharingLink.create = async (data) => {
    const doc = { _id: makeId(), createdAt: new Date(), status: 'active', revokedAt: null, ...data };
    stores.links.push(doc);
    return wrapLink(doc);
  };
  SharingLink.find = (q = {}) =>
    makeChain(stores.links.filter((d) => matchesQuery(d, q)).map(wrapLink));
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
  LocationSession.aggregate = async (pipeline = []) => {
    const matchStage = pipeline.find((s) => s.$match)?.$match || {};
    const filtered = stores.sessions.filter((s) => matchesQuery(s, matchStage));
    const map = new Map();
    for (const s of filtered) {
      const k = s.sharingLinkId;
      const cur = map.get(k) || {
        _id: k,
        sessionCount: 0,
        activeSessionCount: 0,
        lastActivityAt: null,
      };
      cur.sessionCount += 1;
      if (s.sharingStatus === 'active') cur.activeSessionCount += 1;
      if (!cur.lastActivityAt || s.lastUpdatedAt > cur.lastActivityAt) {
        cur.lastActivityAt = s.lastUpdatedAt;
      }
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
}
