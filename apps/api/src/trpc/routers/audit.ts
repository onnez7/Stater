import { auditLog } from '@stater/db';
import { desc, eq } from 'drizzle-orm';
import { createTRPCRouter, spaceProcedure } from '../init';

export const auditRouter = createTRPCRouter({
  list: spaceProcedure.query(async ({ ctx }) => {
    return ctx.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.spaceId, ctx.spaceId))
      .orderBy(desc(auditLog.createdAt))
      .limit(50);
  }),
});
