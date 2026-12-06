import { execSync } from 'node:child_process';

export default function setup() {
  const url = process.env.TEST_DATABASE_URL ?? 'postgresql://prs:prs@localhost:5432/prs_test?schema=public';
  if (!/test/i.test(url)) throw new Error('TEST_DATABASE_URL harus mengandung "test" agar database asli tidak terhapus');
  const env = { ...process.env, DATABASE_URL: url, SEED_PASSWORD: 'ChangeMe123!' };
  execSync('npx prisma migrate deploy', { stdio: 'inherit', env });
  execSync('npx tsx prisma/seed.ts', { stdio: 'inherit', env });
}
