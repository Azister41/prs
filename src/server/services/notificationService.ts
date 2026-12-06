import nodemailer from 'nodemailer';
import { NotificationType } from '@prisma/client';
import { prisma, Tx } from '@/lib/prisma';
import type { RoleName } from '@/lib/types';
import type { After } from '../tx';

export type NotifyInput = {
  userId: string; type: NotificationType; title: string; message: string;
  entityType?: string; entityId?: string;
  dedupeHours?: number; // lewati jika notifikasi sama (user+type+entity) sudah ada dalam N jam
};

let transporter: nodemailer.Transporter | null = null;
function mailer() {
  if (!process.env.SMTP_HOST) return null;
  transporter ??= nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
  return transporter;
}

async function sendEmail(n: { id: string; title: string; message: string; entityId: string | null; user: { email: string; name: string } }) {
  const t = mailer();
  if (!t) { console.log(`[email:skip] ${n.user.email} — ${n.title}`); return; }
  const link = n.entityId ? `${process.env.APP_URL ?? ''}/purchase-requisitions/${n.entityId}` : process.env.APP_URL ?? '';
  await t.sendMail({
    from: process.env.MAIL_FROM ?? 'PRS <no-reply@localhost>',
    to: n.user.email,
    subject: `[PRS] ${n.title}`,
    text: `Halo ${n.user.name},\n\n${n.message}\n\nBuka: ${link}`,
  });
  await prisma.notification.update({ where: { id: n.id }, data: { emailSentAt: new Date() } });
}

/** Baris notifikasi dibuat di transaksi yang sama; email dikirim async setelah commit. */
export async function notify(tx: Tx, after: After, items: NotifyInput[]) {
  const seen = new Set<string>();
  const created = [];
  for (const { dedupeHours, ...n } of items) {
    const key = `${n.userId}:${n.type}:${n.entityId ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (dedupeHours) {
      const exists = await tx.notification.findFirst({
        where: { userId: n.userId, type: n.type, entityId: n.entityId,
          createdAt: { gte: new Date(Date.now() - dedupeHours * 3_600_000) } },
      });
      if (exists) continue;
    }
    created.push(await tx.notification.create({ data: n, include: { user: { select: { email: true, name: true } } } }));
  }
  if (created.length) after(async () => { for (const n of created) await sendEmail(n); });
}

export async function usersByRole(tx: Tx, role: RoleName) {
  const users = await tx.user.findMany({ where: { isActive: true, role: { name: role } }, select: { id: true } });
  return users.map((u) => u.id);
}
export async function departmentHeadId(tx: Tx, departmentId: string) {
  return (await tx.department.findUnique({ where: { id: departmentId } }))?.headUserId ?? null;
}

// ── dipakai route /api/notifications ──
export const listNotifications = (userId: string, page: number, limit: number, unreadOnly: boolean) =>
  prisma.$transaction([
    prisma.notification.findMany({
      where: { userId, ...(unreadOnly ? { isRead: false } : {}) },
      orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit,
    }),
    prisma.notification.count({ where: { userId, ...(unreadOnly ? { isRead: false } : {}) } }),
  ]);
export const unreadCount = (userId: string) => prisma.notification.count({ where: { userId, isRead: false } });
export const markRead = (userId: string, id: string) =>
  prisma.notification.updateMany({ where: { id, userId }, data: { isRead: true, readAt: new Date() } });
export const markAllRead = (userId: string) =>
  prisma.notification.updateMany({ where: { userId, isRead: false }, data: { isRead: true, readAt: new Date() } });
