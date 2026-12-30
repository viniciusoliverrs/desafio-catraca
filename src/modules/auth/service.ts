import crypto from 'node:crypto';
import { getPool } from '../../db/pool.js';
import { hashPassword, verifyPassword } from './password.js';

export type UserRole = 'organizer' | 'participant';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

const SESSION_DURATION_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

export class AuthError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 400,
  ) {
    super(message);
    this.name = 'AuthError';
  }
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export async function registerParticipant(input: {
  name: string;
  email: string;
  password: string;
}): Promise<AuthUser> {
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  if (!name) {
    throw new AuthError('Informe seu nome.', 422);
  }
  if (!isValidEmail(email)) {
    throw new AuthError('Informe um e-mail válido.', 422);
  }
  if (!password || password.length < 4) {
    throw new AuthError('A senha deve ter pelo menos 4 caracteres.', 422);
  }

  const pool = getPool();
  const existing = await pool.query('SELECT id FROM users WHERE email = $1', [
    email,
  ]);
  if (existing.rowCount && existing.rowCount > 0) {
    throw new AuthError('E-mail já cadastrado.', 409);
  }

  const id = `usr_${crypto.randomBytes(6).toString('hex')}`;
  const passwordHash = hashPassword(password);

  await pool.query(
    `INSERT INTO users (id, name, email, password_hash, role)
     VALUES ($1, $2, $3, $4, 'participant')`,
    [id, name, email, passwordHash],
  );

  return { id, name, email, role: 'participant' };
}

export async function authenticateUser(input: {
  email: string;
  password: string;
}): Promise<AuthUser> {
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  if (!email || !password) {
    throw new AuthError('Informe e-mail e senha.', 401);
  }

  const pool = getPool();
  const result = await pool.query<{
    id: string;
    name: string;
    email: string;
    password_hash: string;
    role: UserRole;
  }>(
    'SELECT id, name, email, password_hash, role FROM users WHERE email = $1',
    [email],
  );

  const row = result.rows[0];
  if (!row || !verifyPassword(password, row.password_hash)) {
    throw new AuthError('E-mail ou senha inválidos.', 401);
  }

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
  };
}

export async function createSession(userId: string): Promise<string> {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);
  await getPool().query(
    'INSERT INTO sessions (token, user_id, expires_at) VALUES ($1, $2, $3)',
    [token, userId, expiresAt],
  );
  return token;
}

export async function getUserBySessionToken(
  token: string,
): Promise<AuthUser | null> {
  const result = await getPool().query<{
    id: string;
    name: string;
    email: string;
    role: UserRole;
  }>(
    `SELECT u.id, u.name, u.email, u.role
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token = $1 AND s.expires_at > NOW()`,
    [token],
  );
  return result.rows[0] ?? null;
}

export async function deleteSession(token: string): Promise<void> {
  await getPool().query('DELETE FROM sessions WHERE token = $1', [token]);
}
