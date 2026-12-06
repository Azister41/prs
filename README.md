# Purchase Requisition System (PRS)

Backend: Next.js (App Router) Route Handlers · Prisma · PostgreSQL · Zod · JWT (cookie httpOnly / Bearer) · ExcelJS · Nodemailer.
UI (Next.js + Tailwind + shadcn/ui) dan test menyusul pada tahap berikutnya.

## Setup lokal
```bash
cp .env.example .env            # isi JWT_SECRET, DATABASE_URL, dst.
npm install
docker compose up -d db         # atau gunakan PostgreSQL sendiri
npx prisma migrate dev --name init   # PERTAMA KALI: membuat folder prisma/migrations (commit ke git)
npm run db:seed
npm run dev                     # http://localhost:3000
```
Akun seed (password `SEED_PASSWORD`, default `ChangeMe123!` — **ganti sebelum produksi**):
`admin@`, `kadep.produksi@`, `kadep.maintenance@`, `requestor.produksi@`, `requestor.maintenance@`, `purchasing@`, `finance@`, `gudang@`, `management@` + `prs.local`.

## Environment variables
| Variabel | Keterangan |
|---|---|
| `DATABASE_URL` | koneksi PostgreSQL |
| `JWT_SECRET` | min. 32 karakter acak |
| `APP_URL` | dipakai untuk tautan di email |
| `SMTP_*`, `MAIL_FROM` | kosongkan `SMTP_HOST` untuk menonaktifkan email (notifikasi in-app tetap jalan) |
| `STORAGE_DRIVER`, `STORAGE_DIR`, `S3_*` | penyimpanan lampiran (dipakai modul upload di tahap UI) |
| `CRON_SECRET` | rahasia untuk `POST /api/internal/jobs/run` |
| `SEED_PASSWORD` | password akun seed |

Pengaturan bisnis disimpan di tabel `AppSetting` (bisa diubah tanpa deploy): `approval.limit` (default Rp 5.000.000), `approval.escalationHours` (24), `pr.reminderDaysBeforeNeeded` (2), `po.defaultTaxPercent` (11).

## Script npm
`dev` · `build` · `start` · `db:migrate` (prisma migrate deploy) · `db:migrate:dev` · `db:seed` · `test`

## Deployment (Docker)
```bash
cp .env.example .env     # set JWT_SECRET, CRON_SECRET, SMTP_*, POSTGRES_PASSWORD
docker compose up -d --build
docker compose run --rm migrate npx tsx prisma/seed.ts   # seed awal (sekali saja)
curl localhost:3000/api/health
```
Compose menjalankan: `db` → `migrate` (prisma migrate deploy) → `app` (+ healthcheck `/api/health`) dan `scheduler` (reminder + eskalasi tiap 15 menit). Redis opsional: `--profile redis`.
Taruh reverse proxy (Nginx/Caddy) dengan HTTPS di depan `app`; cookie login otomatis `Secure` saat `NODE_ENV=production`.

## UI (tahap 1)
Next.js + Tailwind + komponen gaya shadcn/ui (`src/components/ui`, bisa ditambah dengan `npx shadcn@latest add ...`). Halaman: `/login`, `/dashboard`, `/purchase-requisitions` (+ `/new`, `/:id`, `/:id/edit`), `/approvals`, `/notifications`.
Menyusul (tahap 2): Purchase Order, Goods Receipt, Master Data, Laporan + export, upload lampiran, PDF PO.

## Test (Vitest, integrasi ke PostgreSQL asli)
```bash
docker exec prs-db createdb -U prs prs_test      # sekali saja
npm test                                         # migrate + seed otomatis ke DB prs_test
```
Variabel `TEST_DATABASE_URL` (default `postgresql://prs:prs@localhost:5432/prs_test`) wajib mengandung kata `test`; tabel transaksi dikosongkan sebelum tiap test. Cakupan: auth/RBAC, alur PR & approval, PO, goods receipt, stok, audit log. E2E Playwright menyusul bersama UI.

## Format response
Sukses: `{ success, message, data, meta? }` · Error: `{ success:false, message, errors:[] }` · Uang dikirim sebagai string desimal.
Pagination `?page=&limit=&search=&sortBy=&order=`; filter status boleh koma: `?status=ISSUED,PARTIALLY_RECEIVED`.

## Alur status PR
```
DRAFT → PENDING_DEPARTMENT_APPROVAL → [total > limit atau kategori capex] PENDING_FINANCE_APPROVAL
      → PENDING_PURCHASING_REVIEW → APPROVED → CONVERTED_TO_PO → PARTIALLY_RECEIVED / RECEIVED → CLOSED
Alternatif: REJECTED (oleh approver mana pun, alasan wajib), CANCELLED (requestor/ADMIN, sebelum CONVERTED_TO_PO)
```
Semua transisi lewat `transitionPR()` (`src/server/services/prStateMachine.ts`): validasi transisi, guard konkurensi, dan AuditLog otomatis.

## Struktur
```
prisma/            schema.prisma, seed.ts
src/lib/           api (route wrapper, format response), auth (JWT), errors, pagination
src/server/        crud.ts (master data), validators.ts (Zod), reports.ts, tx.ts (transaksi + hook after-commit)
src/server/services/  pr, approval, purchaseOrder, goodsReceipt, stock, notification, audit, number
src/server/jobs/   reminder deadline & eskalasi
src/app/api/**     route handlers (48 route)
```

## Catatan desain
- **Penerimaan barang**: sisa yang boleh diterima = ordered − (received − rejected). Barang reject bisa diganti vendor di pengiriman berikutnya.
- **Item non-katalog** (tanpa `itemId`) tidak menambah stok saat GR.
- **Pengaju = kepala departemen**: tahap dept head dilewati otomatis dan dicatat di approval + audit.
- **Eskalasi**: approval pending > X jam menandai `escalatedAt` dan memberi wewenang keputusan ke atasan (Dept Head → Finance, Purchasing → Finance, Finance → Admin).
- **Satu PR → banyak PO**: item dikelompokkan per vendor; PR menjadi `CONVERTED_TO_PO` setelah semua item tercakup PO aktif. PO dibatalkan → item terbuka lagi dan PR kembali `APPROVED`.
