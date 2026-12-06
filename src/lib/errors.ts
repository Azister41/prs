export class AppError extends Error {
  constructor(public status: number, message: string, public errors: unknown[] = []) {
    super(message);
  }
}
export const notFound = (what = 'Data') => new AppError(404, `${what} tidak ditemukan`);
export const forbidden = (msg = 'Anda tidak memiliki akses untuk aksi ini') => new AppError(403, msg);
export const conflict = (msg: string) => new AppError(409, msg);
export const badRequest = (msg: string, errors: unknown[] = []) => new AppError(422, msg, errors);
