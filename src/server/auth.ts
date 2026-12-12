import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import type { AuthStateResponse } from '../shared/types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const AUTH_FILE = path.join(DATA_DIR, 'auth.json');

const SESSION_SIGNING_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

interface StoredAuthRecord {
  salt: string;
  hash: string;
  claimedAt: string;
}

function readStoredAuth(): StoredAuthRecord | null {
  if (!fs.existsSync(AUTH_FILE)) {
    return null;
  }
  try {
    const raw = fs.readFileSync(AUTH_FILE, 'utf8');
    if (!raw.trim()) return null;
    const parsed = JSON.parse(raw) as StoredAuthRecord;
    if (!parsed.salt || !parsed.hash) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeStoredAuth(record: StoredAuthRecord): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const resolved = path.resolve(AUTH_FILE);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid auth storage path');
  }
  fs.writeFileSync(resolved, JSON.stringify(record, null, 2), 'utf8');
}

function getEnvPasscode(): string | null {
  const val = process.env.ADMIN_PASSCODE?.trim();
  return val && val.length > 0 ? val : null;
}

function hashPasscode(passcode: string, salt: string): string {
  return crypto.scryptSync(passcode, salt, 64).toString('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function safeEqualText(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a).digest();
  const digestB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

export function issueSessionToken(): string {
  const payload = Buffer.from(
    JSON.stringify({
      role: 'admin',
      iat: Date.now(),
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
      nonce: crypto.randomBytes(8).toString('hex'),
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(payload)
    .digest('base64url');
  if (!safeEqualText(sig, expectedSig)) return false;
  try {
    const decoded = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8')
    ) as { role?: string; exp?: number };
    return (
      decoded.role === 'admin' &&
      typeof decoded.exp === 'number' &&
      decoded.exp > Date.now()
    );
  } catch {
    return false;
  }
}

export function extractBearerToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return undefined;
  }
  return header.slice(7).trim();
}

export function getAuthState(req: Request): AuthStateResponse {
  const envPass = getEnvPasscode();
  const stored = readStoredAuth();
  const token = extractBearerToken(req);
  return {
    configuredViaEnv: envPass !== null,
    claimed: envPass !== null || stored !== null,
    authenticated: verifySessionToken(token),
  };
}

export function claimFirstRunPasscode(passcode: string): {
  ok: boolean;
  token?: string;
  error?: string;
} {
  if (getEnvPasscode() !== null || readStoredAuth() !== null) {
    return { ok: false, error: 'Admin passcode is already configured.' };
  }
  if (passcode.trim().length < 4) {
    return {
      ok: false,
      error: 'Passcode must be at least 4 characters long.',
    };
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPasscode(passcode.trim(), salt);
  writeStoredAuth({
    salt,
    hash,
    claimedAt: new Date().toISOString(),
  });
  return { ok: true, token: issueSessionToken() };
}

export function verifyPasscodeLogin(passcode: string): {
  ok: boolean;
  token?: string;
  error?: string;
} {
  const trimmed = passcode.trim();
  const envPass = getEnvPasscode();
  if (envPass !== null) {
    if (safeEqualText(trimmed, envPass)) {
      return { ok: true, token: issueSessionToken() };
    }
    return { ok: false, error: 'Invalid admin passcode.' };
  }
  const stored = readStoredAuth();
  if (!stored) {
    return { ok: false, error: 'Admin passcode has not been set up yet.' };
  }
  const candidateHash = hashPasscode(trimmed, stored.salt);
  if (safeEqualHex(candidateHash, stored.hash)) {
    return { ok: true, token: issueSessionToken() };
  }
  return { ok: false, error: 'Invalid admin passcode.' };
}

export function requireAdminAuth(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const token = extractBearerToken(req);
  if (!verifySessionToken(token)) {
    res.status(401).json({
      error: 'Admin unlock required to perform Discord server actions.',
    });
    return;
  }
  next();
}
