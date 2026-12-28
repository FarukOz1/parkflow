// Minimal auth for the prototype (NFR5): scrypt password hashes and HMAC-signed
// tokens, using only node:crypto. Can be swapped for JWT / Firebase Auth later.
import { scryptSync, randomBytes, timingSafeEqual, createHmac } from 'node:crypto';

const SECRET = process.env.AUTH_SECRET ?? 'dev-only-secret-change-me';
const TOKEN_TTL_MS = 7 * 24 * 3_600_000;

export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}

export function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(':');
  const candidate = scryptSync(password, salt, 64);
  return timingSafeEqual(candidate, Buffer.from(hash, 'hex'));
}

const sign = (payload) => createHmac('sha256', SECRET).update(payload).digest('base64url');

export function issueToken(userId, now = Date.now(), site = 'mall') {
  const payload = Buffer.from(JSON.stringify({ uid: userId, site, exp: now + TOKEN_TTL_MS })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

export function readToken(token, now = Date.now(), site = 'mall') {
  const [payload, sig] = String(token ?? '').split('.');
  if (!payload || !sig) return null;
  const expected = sign(payload);
  if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return (data.site ?? 'mall') === site && data.exp > now ? data.uid : null;
  } catch {
    return null;
  }
}

// Express middleware for driver endpoints.
export function requireUser(req, res, next) {
  const uid = readToken(req.get('authorization')?.replace(/^Bearer /, ''), Date.now(), req.app.locals.site?.id);
  if (!uid) return res.status(401).json({ error: 'unauthorized' });
  req.userId = uid;
  next();
}

// Express middleware for camera / vision-module endpoints.
export function requireDevice(req, res, next) {
  const key = process.env.DEVICE_KEY ?? 'dev-device-key';
  if (req.get('x-device-key') !== key) return res.status(401).json({ error: 'invalid device key' });
  next();
}

// Express middleware for operator / staff endpoints (FR10). Needs the db to read the role.
export function requireOperator(db) {
  return (req, res, next) => requireUser(req, res, () => {
    if (db.users.get(req.userId)?.role !== 'operator') return res.status(403).json({ error: 'operator only' });
    next();
  });
}
