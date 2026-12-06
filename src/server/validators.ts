import { z } from 'zod';

const money = z.coerce.number().min(0);
const qty = z.coerce.number().positive('Quantity harus lebih dari 0');
const optStr = z.string().trim().optional().nullable();

export const prItemInput = z.object({
  itemId: z.string().optional().nullable(),
  itemNameSnapshot: z.string().trim().min(1).optional(),
  specification: optStr,
  quantity: qty,
  unitId: z.string().optional(),
  estimatedUnitPrice: money.default(0),
  reason: optStr,
  attachmentUrl: optStr,
}).refine((v) => v.itemId || v.itemNameSnapshot, {
  message: 'Pilih item katalog atau isi nama barang', path: ['itemNameSnapshot'],
});
export type PRItemInput = z.infer<typeof prItemInput>;

export const prCreate = z.object({
  title: z.string().trim().min(3, 'Judul minimal 3 karakter'),
  description: optStr,
  neededDate: z.coerce.date(),
  priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']).default('NORMAL'),
  items: z.array(prItemInput).default([]),
});
export const prUpdate = prCreate.partial().extend({
  // dipakai PURCHASING pada tahap review
  reviewItems: z.array(z.object({
    id: z.string(),
    vendorId: z.string(),
    finalUnitPrice: z.coerce.number().positive('Harga final harus > 0'),
    purchasingNote: optStr,
  })).optional(),
});

export const approveBody = z.object({ note: z.string().trim().optional() });
export const rejectBody = z.object({ note: z.string().trim().min(3, 'Alasan penolakan wajib diisi (min. 3 karakter)') });
export const cancelBody = z.object({ reason: z.string().trim().optional() });

export const poCreate = z.object({
  purchaseRequisitionId: z.string(),
  vendorId: z.string().optional(), // kosong = semua vendor yang belum memiliki PO
  expectedDeliveryDate: z.coerce.date().optional(),
  taxPercent: z.coerce.number().min(0).max(100).optional(),
  discountAmount: money.optional(),
  notes: optStr,
});
export const poUpdate = z.object({
  expectedDeliveryDate: z.coerce.date().optional().nullable(),
  taxPercent: z.coerce.number().min(0).max(100).optional(),
  discountAmount: money.optional(),
  notes: optStr,
  attachmentUrl: optStr,
});

export const grItemInput = z.object({
  purchaseOrderItemId: z.string(),
  receivedQuantity: z.coerce.number().positive(),
  acceptedQuantity: z.coerce.number().min(0),
  rejectedQuantity: z.coerce.number().min(0).default(0),
  batchNumber: optStr,
  expiryDate: z.coerce.date().optional().nullable(),
  notes: optStr,
}).refine((v) => Math.abs(v.acceptedQuantity + v.rejectedQuantity - v.receivedQuantity) < 1e-9, {
  message: 'accepted + rejected harus sama dengan received', path: ['acceptedQuantity'],
});
export const grCreate = z.object({
  purchaseOrderId: z.string(),
  warehouseId: z.string(),
  receivedDate: z.coerce.date().optional(),
  supplierDeliveryNoteNumber: optStr,
  notes: optStr,
  items: z.array(grItemInput).min(1, 'Minimal 1 item'),
});

export const prListQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().optional(),
  sortBy: z.string().optional(),
  order: z.enum(['asc', 'desc']).default('desc'),
  status: z.string().optional(),       // boleh "A,B"
  departmentId: z.string().optional(),
  requestorId: z.string().optional(),
  priority: z.string().optional(),
  dateFrom: z.coerce.date().optional(),
  dateTo: z.coerce.date().optional(),
});
