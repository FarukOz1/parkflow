import { DEMO_USER } from '../db/seed.js';
import { Router } from 'express';
import { verifyPassword, issueToken, hashPassword } from '../services/auth.js';
import { normalizePlate } from '../services/plate.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const canLookup = (user) => user?.email === DEMO_USER.email && process.env.NODE_ENV !== 'production';
const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name, role: u.role, canLookup: canLookup(u) });

export function authRouter(db) {
  const router = Router();

  router.post('/login', (req, res) => {
    const { email, password } = req.body ?? {};
    const user = email && db.users.byEmail(String(email).trim().toLowerCase());
    if (!user || !password || !verifyPassword(String(password), user.password_hash)) {
      return res.status(401).json({ error: 'invalid email or password' });
    }
    res.json({ token: issueToken(user.id, Date.now(), req.app.locals.site?.id), user: publicUser(user) });
  });

  // Driver sign-up with the plate of their car, so the system can link the
  // plate read at the gate to this account (report §4.1 database design).
  router.post('/register', (req, res) => {
    const { name, password } = req.body ?? {};
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const plate = normalizePlate(req.body?.plate);
    if (!EMAIL.test(email)) return res.status(422).json({ error: 'invalid email' });
    if (!name || String(name).trim().length < 2) return res.status(422).json({ error: 'name is required' });
    if (!password || String(password).length < 8) return res.status(422).json({ error: 'password must be at least 8 characters' });
    if (!plate) return res.status(422).json({ error: 'plate does not match the Turkish format, e.g. 34 ABC 123' });
    if (db.users.byEmail(email)) return res.status(409).json({ error: 'this email is already registered' });
    const owner = db.vehicles.byPlate(plate)?.user_id;
    if (owner) return res.status(409).json({ error: 'this plate is already linked to another account' });

    const user = db.transaction(() => {
      const { lastInsertRowid } = db.users.insert(email, String(name).trim(), hashPassword(String(password)));
      db.vehicles.claim(plate, Number(lastInsertRowid));
      return db.users.get(Number(lastInsertRowid));
    });
    res.status(201).json({ token: issueToken(user.id, Date.now(), req.app.locals.site?.id), user: publicUser(user) });
  });

  return router;
}
