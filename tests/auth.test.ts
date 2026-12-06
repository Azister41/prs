import { describe, it, expect, beforeAll } from 'vitest';
import { api, call, loginAs, tokens, Tokens } from './helpers';

describe('Auth', () => {
  let t: Tokens;
  beforeAll(async () => { t = await tokens(); });

  it('login berhasil mengembalikan token dan redirect sesuai role', async () => {
    const r = await loginAs('requestor.produksi');
    expect(r.status).toBe(200);
    expect(r.json.success).toBe(true);
    expect(r.json.data.token).toBeTruthy();
    expect(r.json.data.redirectTo).toBe('/purchase-requisitions');
    expect(r.json.data.user.role).toBe('REQUESTOR');
  });

  it('login gagal dengan password salah', async () => {
    const r = await loginAs('requestor.produksi', 'salah-total');
    expect(r.status).toBe(401);
    expect(r.json.success).toBe(false);
  });

  it('endpoint tanpa token ditolak (401)', async () => {
    const r = await call(api.prList.GET);
    expect(r.status).toBe(401);
  });

  it('endpoint dengan role salah ditolak (403)', async () => {
    expect((await call(api.users.GET, { token: t.req })).status).toBe(403);
    expect((await call(api.users.GET, { token: t.adm })).status).toBe(200);
  });
});
