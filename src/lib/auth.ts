import { SignJWT, jwtVerify } from 'jose';

export const COOKIE = 'prs_token';
export const TOKEN_TTL_SECONDS = 60 * 60 * 8;

function secret() {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 16) throw new Error('JWT_SECRET belum diset (min. 16 karakter)');
  return new TextEncoder().encode(s);
}

export async function signToken(userId: string) {
  return new SignJWT({}).setProtectedHeader({ alg: 'HS256' }).setSubject(userId)
    .setIssuedAt().setExpirationTime(`${TOKEN_TTL_SECONDS}s`).sign(secret());
}

export async function verifyToken(token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, secret());
    return payload.sub ?? null;
  } catch {
    return null;
  }
}
