# PRS – Desain API (sesuai implementasi)

Base path `/api` · Auth: cookie httpOnly `prs_token` atau header `Authorization: Bearer <token>`.

## Format
- Sukses: `{ "success": true, "message": "...", "data": {}, "meta": { "page", "limit", "total", "totalPages" } }`
- Error: `{ "success": false, "message": "...", "errors": [{ "field", "message" }] }`
- Kode: `401` belum login · `403` role/kepemilikan salah · `404` · `409` konflik status/duplikat · `422` validasi
- List: `?page=&limit=&search=&sortBy=&order=asc|desc`; filter status boleh koma (`?status=ISSUED,PARTIALLY_RECEIVED`)
- Uang dikirim sebagai string desimal.

## Alur status PR
```
DRAFT → PENDING_DEPARTMENT_APPROVAL → PENDING_FINANCE_APPROVAL* → PENDING_PURCHASING_REVIEW → APPROVED
      → CONVERTED_TO_PO → PARTIALLY_RECEIVED / RECEIVED → CLOSED
REJECTED  : dari semua tahap approval (alasan wajib)
CANCELLED : requestor/ADMIN, sebelum CONVERTED_TO_PO
* hanya jika total estimasi > approval.limit atau ada item berkategori requiresFinanceApproval
```
Pengaju = kepala departemen → tahap dept head dilewati otomatis (via status SUBMITTED), tercatat di approval + audit.

## Endpoint

### Auth
| Method | Path | Role |
|---|---|---|
| POST | `/auth/login` | publik |
| POST | `/auth/logout` · `/auth/change-password` | semua |
| GET | `/auth/me` | semua |

### Master data
| Resource | Path | Baca | Tulis |
|---|---|---|---|
| Users | `/users`, `/users/:id` | ADMIN, MANAGEMENT | ADMIN (DELETE = nonaktifkan) |
| Departments | `/departments`, `/:id` | semua | ADMIN |
| Items | `/items`, `/:id` (filter `categoryId`, `unitId`, `isActive`) | semua | ADMIN |
| Item stock | `GET /items/:id/stock` | semua | – |
| Categories / Units / Vendors / Warehouses | `/item-categories`, `/units`, `/vendors`, `/warehouses` (+`/:id`) | semua | ADMIN |
| Roles | `GET /roles`, `/roles/:id` | semua | – |

### Purchase Requisition
| Method | Path | Role | Keterangan |
|---|---|---|---|
| GET | `/purchase-requisitions` | semua (di-scope) | filter `status, departmentId, requestorId, priority, dateFrom, dateTo` |
| POST | `/purchase-requisitions` | REQUESTOR, DEPT_HEAD, WAREHOUSE, PURCHASING, ADMIN | selalu DRAFT |
| GET | `/purchase-requisitions/:id` | semua (di-scope) | detail + item + approval + PO |
| PATCH | `/purchase-requisitions/:id` | pemilik (DRAFT) · PURCHASING (tahap review: `reviewItems`) | |
| DELETE | `/purchase-requisitions/:id` | pemilik / ADMIN | hanya DRAFT |
| POST | `/:id/submit` | pemilik | validasi item, qty, neededDate; hitung flow |
| POST | `/:id/approve` | DEPT_HEAD, FINANCE_MANAGER, PURCHASING (+ADMIN/FINANCE via eskalasi) | `{ note? }` |
| POST | `/:id/reject` | sama | `{ note }` wajib |
| POST | `/:id/cancel` | requestor / ADMIN | `{ reason? }` |
| POST | `/:id/convert-to-po` | PURCHASING | PO per vendor |
| GET | `/approvals/queue` | DEPT_HEAD, FINANCE_MANAGER, PURCHASING, ADMIN | antrean keputusan user |

### Purchase Order
| Method | Path | Role |
|---|---|---|
| GET | `/purchase-orders`, `/purchase-orders/:id` | semua (di-scope) |
| POST | `/purchase-orders` `{ purchaseRequisitionId, vendorId?, expectedDeliveryDate?, taxPercent?, discountAmount?, notes? }` | PURCHASING |
| PATCH | `/purchase-orders/:id` (hanya DRAFT) | PURCHASING |
| POST | `/purchase-orders/:id/issue` | PURCHASING |
| POST | `/purchase-orders/:id/cancel` | PURCHASING, ADMIN |

### Goods Receipt
| Method | Path | Role |
|---|---|---|
| GET | `/goods-receipts`, `/goods-receipts/:id` | WAREHOUSE, PURCHASING, FINANCE_MANAGER, ADMIN, MANAGEMENT |
| POST | `/goods-receipts` (DRAFT) | WAREHOUSE |
| POST | `/goods-receipts/:id/complete` | WAREHOUSE – stok bertambah, status PO/PR diperbarui |

Aturan qty: `accepted + rejected = received`; `received ≤ ordered − (received_sebelumnya − rejected_sebelumnya)`.

### Laporan (ADMIN, MANAGEMENT, PURCHASING, FINANCE_MANAGER, DEPT_HEAD*)
`GET /reports/purchase-requisitions` · `/reports/purchase-orders` · `/reports/approval-performance` · `/reports/spending-by-department` · `/reports/top-requested-items` · `/reports/export/purchase-requisitions?format=xlsx`
Filter: `dateFrom, dateTo, departmentId, status, categoryId`. *Kepala departemen otomatis dibatasi ke departemennya.

### Notifikasi & sistem
| Method | Path | Keterangan |
|---|---|---|
| GET | `/notifications?unreadOnly=` | milik user login |
| GET | `/notifications/unread-count` | badge lonceng |
| POST | `/notifications/:id/read` · `/notifications/read-all` | |
| POST | `/internal/jobs/run` | header `x-cron-secret`; reminder deadline + eskalasi |
| GET | `/health` | publik |

## Cakupan data per role (PR)
REQUESTOR: milik sendiri · DEPT_HEAD: departemennya (tanpa draft orang lain) · PURCHASING: mulai tahap review ke atas · FINANCE: PR yang butuh Finance · WAREHOUSE: PR yang sudah jadi PO · ADMIN: semua · MANAGEMENT: semua non-draft (read-only).

## Event audit
`PR_CREATED/UPDATED/DELETED/SUBMITTED/AUTO_ROUTED/DEPT_APPROVED/FINANCE_APPROVED/APPROVED/REJECTED/CANCELLED/CONVERTED_TO_PO/REVIEW_UPDATED/PARTIALLY_RECEIVED/RECEIVED`, `APPROVAL_APPROVED/REJECTED/ESCALATED`, `PO_CREATED/UPDATED/ISSUED/CANCELLED/RECEIPT_POSTED`, `GR_CREATED/COMPLETED`, `AUTH_LOGIN/LOGIN_FAILED/LOGOUT/PASSWORD_CHANGED`, `REPORT_EXPORTED`, serta `<ENTITY>_CREATED/UPDATED/DEACTIVATED/DELETED` untuk master data.
