import { NextRequest, NextResponse } from 'next/server';
import { ZodError, ZodTypeAny, z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { COOKIE, verifyToken } from './auth';
import { AppError, forbidden } from './errors';
import type { Actor, RoleName } from './types';

export type Meta = { page: number; limit: number; total: number; totalPages: number };
export type Result = {
  message: string;
  data?: unknown;
  meta?: Meta;
  status?: number;
  cookies?: { name: string; value: string; maxAge: number }[];
};
type Ctx = { actor: Actor; params: Record<string, string>; req: NextRequest };
type RouteOpts = { roles?: readonly RoleName[]; public?: boolean };

export const clientInfo = (req: NextRequest) => ({
  ip: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? undefined,
  userAgent: req.headers.get('user-agent') ?? undefined,
});

async function authenticate(req: NextRequest): Promise<Actor | null> {
  const h = req.headers.get('authorization');
  const token = h?.startsWith('Bearer ') ? h.slice(7) : req.cookies.get(COOKIE)?.value;
  if (!token) return null;
  const id = await verifyToken(token);
  if (!id) return null;
  const u = await prisma.user.findUnique({ where: { id }, include: { role: true } });
  if (!u || !u.isActive) return null;
  return {
    id: u.id, name: u.name, email: u.email, role: u.role.name as RoleName,
    departmentId: u.departmentId, ...clientInfo(req),
  };
}

export function route(opts: RouteOpts, fn: (c: Ctx) => Promise<Result | Response>) {
  return async (req: NextRequest, rc: { params?: Promise<Record<string, string>> }) => {
    try {
      const params = rc?.params ? await rc.params : {};
      let actor = null as Actor | null;
      if (!opts.public) {
        actor = await authenticate(req);
        if (!actor) throw new AppError(401, 'Autentikasi diperlukan, silakan login');
        if (opts.roles && !opts.roles.includes(actor.role)) throw forbidden();
      }
      const out = await fn({ actor: actor as Actor, params, req });
      if (out instanceof Response) return out;
      const res = NextResponse.json(
        { success: true, message: out.message, data: out.data ?? null, ...(out.meta ? { meta: out.meta } : {}) },
        { status: out.status ?? 200 },
      );
      out.cookies?.forEach((c) =>
        res.cookies.set(c.name, c.value, {
          httpOnly: true, sameSite: 'lax', path: '/', maxAge: c.maxAge,
          secure: process.env.NODE_ENV === 'production',
        }));
      return res;
    } catch (e) {
      return errorResponse(e);
    }
  };
}

function errorResponse(e: unknown) {
  const body = (status: number, message: string, errors: unknown[] = []) =>
    NextResponse.json({ success: false, message, errors }, { status });

  if (e instanceof ZodError)
    return body(422, 'Validasi gagal', e.issues.map((i) => ({ field: i.path.join('.'), message: i.message })));
  if (e instanceof AppError) return body(e.status, e.message, e.errors);
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    if (e.code === 'P2002') return body(409, 'Data duplikat (nilai unik sudah dipakai)', [{ field: String((e.meta as any)?.target ?? '') }]);
    if (e.code === 'P2003') return body(409, 'Data masih dipakai oleh data lain atau referensi tidak valid');
    if (e.code === 'P2025') return body(404, 'Data tidak ditemukan');
  }
  console.error(e);
  return body(500, 'Terjadi kesalahan pada server');
}

export async function readJson<T extends ZodTypeAny>(req: NextRequest, schema: T): Promise<z.infer<T>> {
  let raw: unknown = {};
  try { raw = await req.json(); } catch { /* body kosong */ }
  return schema.parse(raw);
}
export const readQuery = <T extends ZodTypeAny>(req: NextRequest, schema: T): z.infer<T> =>
  schema.parse(Object.fromEntries(req.nextUrl.searchParams));
