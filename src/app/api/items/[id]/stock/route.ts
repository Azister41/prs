import { prisma } from '@/lib/prisma';
import { route } from '@/lib/api';
import { notFound } from '@/lib/errors';

export const GET = route({}, async ({ params }) => {
  const item = await prisma.item.findUnique({ where: { id: params.id }, include: { unit: true } });
  if (!item) throw notFound('Item');
  const stocks = await prisma.stock.findMany({ where: { itemId: item.id }, include: { warehouse: { select: { id: true, code: true, name: true } } } });
  const total = stocks.reduce((s, r) => s + Number(r.quantity), 0);
  return { message: 'OK', data: { item: { id: item.id, code: item.code, name: item.name, unit: item.unit.code, minimumStock: item.minimumStock },
    total, belowMinimum: total < Number(item.minimumStock), warehouses: stocks } };
});
