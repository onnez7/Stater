import { randomUUID } from 'node:crypto';
import { account, user } from '@upside/db';
import { hashPassword } from 'better-auth/crypto';
import { and, eq } from 'drizzle-orm';
import { getDb } from '../db';

async function main() {
  const email = (process.env.ADMIN_EMAIL ?? '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? '';
  const name = (process.env.ADMIN_NAME ?? 'Administrador Upside').trim();

  if (!email || !password) {
    console.error(
      '[seed:admin] Defina ADMIN_EMAIL e ADMIN_PASSWORD nas variáveis de ambiente (.env) antes de executar.',
    );
    process.exit(1);
  }

  if (password.length < 10) {
    console.error('[seed:admin] ADMIN_PASSWORD deve ter pelo menos 10 caracteres.');
    process.exit(1);
  }

  const db = getDb();
  const hashedPassword = await hashPassword(password);

  const [existing] = await db.select().from(user).where(eq(user.email, email)).limit(1);

  if (existing) {
    await db
      .update(user)
      .set({
        role: 'admin',
        suspended: false,
        mustChangePassword: true,
        emailVerified: true,
        updatedAt: new Date(),
      })
      .where(eq(user.id, existing.id));

    const [credAccount] = await db
      .select()
      .from(account)
      .where(and(eq(account.userId, existing.id), eq(account.providerId, 'credential')))
      .limit(1);

    if (credAccount) {
      await db
        .update(account)
        .set({ password: hashedPassword, updatedAt: new Date() })
        .where(eq(account.id, credAccount.id));
    } else {
      await db.insert(account).values({
        id: randomUUID(),
        accountId: existing.id,
        providerId: 'credential',
        userId: existing.id,
        password: hashedPassword,
      });
    }

    console.log(`[seed:admin] Admin atualizado com sucesso: ${email} (troca de senha obrigatória no próximo login).`);
    process.exit(0);
  }

  const userId = randomUUID();
  await db.transaction(async (tx) => {
    await tx.insert(user).values({
      id: userId,
      name,
      email,
      emailVerified: true,
      role: 'admin',
      suspended: false,
      mustChangePassword: true,
      twoFactorEnabled: false,
    });

    await tx.insert(account).values({
      id: randomUUID(),
      accountId: userId,
      providerId: 'credential',
      userId,
      password: hashedPassword,
    });
  });

  console.log(`[seed:admin] Conta admin dedicada criada: ${email} (sem espaço financeiro; troca de senha obrigatória no 1º login).`);
  process.exit(0);
}

main().catch((err) => {
  console.error('[seed:admin] Erro:', err);
  process.exit(1);
});
