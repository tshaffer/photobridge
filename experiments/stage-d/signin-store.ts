// Pilot step 4: what the sign-in keeps between runs, in a folder only Ted's account can read (~/.config/photobridge-stage-d,
// or PB_SIGNIN_DIR in tests). The passphrase is stored only as a salted scrypt hash, never as text. Registration of new ChatGPT
// connectors is closed unless Ted opens it for a few minutes.
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

export const signinDir = () => process.env.PB_SIGNIN_DIR ?? path.join(homedir(), '.config', 'photobridge-stage-d');
const file = (n: string) => path.join(signinDir(), n);
const SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 64 << 20 }, MIN_LENGTH = 12;

function writePrivate(name: string, data: string) {
  mkdirSync(signinDir(), { recursive: true, mode: 0o700 }); chmodSync(signinDir(), 0o700);
  const tmp = file(`.${name}.${process.pid}.tmp`); writeFileSync(tmp, data, { mode: 0o600 }); renameSync(tmp, file(name));
}
const readJson = <T>(name: string): T | null => existsSync(file(name)) ? JSON.parse(readFileSync(file(name), 'utf-8')) as T : null;

// ---- Passphrase ----
export function setPassphrase(p: string) {
  if (p.length < MIN_LENGTH) throw new Error(`The passphrase must be at least ${MIN_LENGTH} characters.`);
  const salt = randomBytes(16);
  writePrivate('passphrase.json', JSON.stringify({ salt: salt.toString('base64'), hash: scryptSync(p.normalize('NFC'), salt, 32, SCRYPT).toString('base64'), at: new Date().toISOString() }));
}
export const hasPassphrase = () => existsSync(file('passphrase.json'));
export function checkPassphrase(p: string): boolean {
  const s = readJson<{ salt: string; hash: string }>('passphrase.json'); if (!s) return false;
  const want = Buffer.from(s.hash, 'base64'), got = scryptSync(p.normalize('NFC'), Buffer.from(s.salt, 'base64'), 32, SCRYPT);
  return got.length === want.length && timingSafeEqual(got, want);
}

// ---- Registration window ----
export function openRegistration(minutes: number) { writePrivate('registration.json', JSON.stringify({ until: Date.now() + minutes * 60_000 })); }
export function closeRegistration() { writePrivate('registration.json', JSON.stringify({ until: 0 })); }
export function registrationOpenUntil(): number { return readJson<{ until: number }>('registration.json')?.until ?? 0; }

// ---- Registered connectors (public IDs and ChatGPT redirect addresses; no secrets) ----
export interface Client { uris: string[]; registeredAt: string | null }
export function loadClients(): Map<string, Client> {
  const raw = readJson<Record<string, string[] | Client>>('clients.json') ?? {};
  return new Map(Object.entries(raw).map(([id, v]) => [id, Array.isArray(v) ? { uris: v, registeredAt: null } : v]));
}
export function saveClients(c: Map<string, Client>) { writePrivate('clients.json', JSON.stringify(Object.fromEntries(c), null, 1)); }
export function forgetClients() { saveClients(new Map()); }
