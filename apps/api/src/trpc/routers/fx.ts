import { randomUUID } from 'node:crypto';
import { exchangeRate } from '@upside/db';
import { upsertExchangeRateSchema, type Currency } from '@upside/validators';
import { getLatestRatesToBrl, todayIsoDate } from '../../lib/finance-helpers';
import { createTRPCRouter, spaceProcedure } from '../init';

export const fxRouter = createTRPCRouter({
  rates: spaceProcedure.query(async ({ ctx }) => {
    return getLatestRatesToBrl(ctx.db);
  }),

  upsertRate: spaceProcedure
    .input(upsertExchangeRateSchema)
    .mutation(async ({ ctx, input }) => {
      const date = input.date ?? todayIsoDate();
      await ctx.db
        .insert(exchangeRate)
        .values({
          id: randomUUID(),
          baseCurrency: input.baseCurrency,
          quoteCurrency: input.quoteCurrency,
          date,
          rate: input.rate,
          source: 'manual',
        })
        .onConflictDoUpdate({
          target: [exchangeRate.baseCurrency, exchangeRate.quoteCurrency, exchangeRate.date],
          set: {
            rate: input.rate,
            source: 'manual',
          },
        });

      return getLatestRatesToBrl(ctx.db);
    }),

  syncNow: spaceProcedure.mutation(async ({ ctx }) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    let syncedFromApi = false;

    try {
      const res = await fetch(
        'https://api.frankfurter.dev/v1/latest?base=BRL&symbols=USD,EUR,GBP',
        { signal: controller.signal },
      );

      if (res.ok) {
        const json = (await res.json()) as {
          date?: string;
          rates?: Record<string, number>;
        };
        const rateDate = json.date ?? todayIsoDate();
        const apiRates = json.rates ?? {};

        for (const curr of ['USD', 'EUR', 'GBP'] as const satisfies readonly Currency[]) {
          const brlToCurr = apiRates[curr];
          if (brlToCurr && brlToCurr > 0) {
            const currToBrl = Number((1 / brlToCurr).toFixed(6));
            await ctx.db
              .insert(exchangeRate)
              .values({
                id: randomUUID(),
                baseCurrency: curr,
                quoteCurrency: 'BRL',
                date: rateDate,
                rate: currToBrl,
                source: 'frankfurter',
              })
              .onConflictDoUpdate({
                target: [
                  exchangeRate.baseCurrency,
                  exchangeRate.quoteCurrency,
                  exchangeRate.date,
                ],
                set: {
                  rate: currToBrl,
                  source: 'frankfurter',
                },
              });
          }
        }
        syncedFromApi = true;
      }
    } catch {
      // Fallback silencioso para taxas salvas ou padrao
    } finally {
      clearTimeout(timer);
    }

    const latest = await getLatestRatesToBrl(ctx.db);
    return {
      ...latest,
      syncedFromApi,
    };
  }),
});
