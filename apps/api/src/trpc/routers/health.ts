import { sql } from 'drizzle-orm';
import { createTRPCRouter, publicProcedure } from '../init';

export const healthRouter = createTRPCRouter({
  ping: publicProcedure.query(async ({ ctx }) => {
    try {
      await ctx.db.execute(sql`SELECT 1`);
      return {
        ok: true,
        db: 'connected' as const,
        timestamp: new Date().toISOString(),
      };
    } catch {
      return {
        ok: false,
        db: 'disconnected' as const,
        timestamp: new Date().toISOString(),
      };
    }
  }),
});
