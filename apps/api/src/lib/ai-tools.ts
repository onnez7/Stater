import { randomUUID } from 'node:crypto';
import {
  addDaysIso,
  applyIofMinor,
  calculateNetWorthSummary,
  computeBudgetSummary,
  computePortfolioAnalytics,
  convertMoneyMinor,
  formatMoney,
  normalizeSubscriptionMonthlyMinor,
  toMinorUnits,
  type AiGenerativeWidget,
} from '@stater/core';
import {
  balanceSnapshot,
  budget,
  category,
  financialAccount,
  investmentPosition,
  investmentTransaction,
  scheduledBill,
  subscription,
  transaction,
  type Database,
} from '@stater/db';
import type { LlmToolDefinition } from '@stater/integrations';
import type {
  AccountClassification,
  AccountType,
  AssetClass,
  AssetCountry,
  BudgetBucket,
  Currency,
  InvestmentTxType,
  McpScope,
  SubscriptionCycle,
  TransactionKind,
} from '@stater/validators';
import { and, asc, desc, eq, gte, ilike, isNull, lte, or } from 'drizzle-orm';
import {
  getLatestRatesToBrl,
  getSpaceBaseCurrency,
  todayIsoDate,
  upsertAccountSnapshot,
} from './finance-helpers';

export interface FinancialToolMetadata extends LlmToolDefinition {
  requiredScope: McpScope;
}

export const STATER_FINANCIAL_TOOLS: FinancialToolMetadata[] = [
  {
    type: 'function',
    requiredScope: 'mcp:read',
    function: {
      name: 'get_net_worth',
      description:
        'Retorna o patrimônio líquido atual, ativos, passivos e histórico recente de snapshots do espaço.',
      parameters: {
        type: 'object',
        properties: {
          days: { type: 'number', description: 'Dias de histórico para retornar (padrão 30).' },
        },
      },
    },
  },
  {
    type: 'function',
    requiredScope: 'mcp:read',
    function: {
      name: 'list_accounts',
      description: 'Lista todas as contas ativas (corrente, cartão, investimento, cripto, exterior) com saldos.',
      parameters: {
        type: 'object',
        properties: {
          type: { type: 'string', description: 'Filtro opcional de tipo de conta.' },
        },
      },
    },
  },
  {
    type: 'function',
    requiredScope: 'mcp:read',
    function: {
      name: 'get_account',
      description: 'Detalha uma conta específica pelo ID ou nome e suas últimas transações.',
      parameters: {
        type: 'object',
        properties: {
          accountId: { type: 'string' },
          name: { type: 'string' },
        },
      },
    },
  },
  {
    type: 'function',
    requiredScope: 'mcp:read',
    function: {
      name: 'search_transactions',
      description: 'Busca transações por texto, categoria, período ou tipo (income/expense).',
      parameters: {
        type: 'object',
        properties: {
          search: { type: 'string' },
          dateFrom: { type: 'string', description: 'YYYY-MM-DD' },
          dateTo: { type: 'string', description: 'YYYY-MM-DD' },
          kind: { type: 'string', enum: ['expense', 'income', 'transfer'] },
          limit: { type: 'number' },
        },
      },
    },
  },
  {
    type: 'function',
    requiredScope: 'mcp:write',
    function: {
      name: 'create_transaction',
      description:
        'Cria uma nova transação (despesa ou receita) na conta selecionada ou primeira conta ativa.',
      parameters: {
        type: 'object',
        required: ['description', 'amount'],
        properties: {
          description: { type: 'string' },
          amount: { type: 'number', description: 'Valor em unidade monetária positiva (ex: 45.9).' },
          kind: { type: 'string', enum: ['expense', 'income'] },
          date: { type: 'string', description: 'YYYY-MM-DD (padrão hoje).' },
          accountId: { type: 'string' },
          categoryName: { type: 'string' },
          merchantName: { type: 'string' },
        },
      },
    },
  },
  {
    type: 'function',
    requiredScope: 'mcp:read',
    function: {
      name: 'list_subscriptions',
      description: 'Lista assinaturas ativas/em teste e o custo total mensal e anual.',
      parameters: {
        type: 'object',
        properties: {
          status: { type: 'string', enum: ['active', 'trial', 'paused', 'cancelled'] },
        },
      },
    },
  },
  {
    type: 'function',
    requiredScope: 'mcp:read',
    function: {
      name: 'upcoming_charges',
      description: 'Lista próximas cobranças previstas (assinaturas e contas a pagar/receber).',
      parameters: {
        type: 'object',
        properties: {
          days: { type: 'number', description: 'Janela em dias (padrão 30).' },
        },
      },
    },
  },
  {
    type: 'function',
    requiredScope: 'mcp:read',
    function: {
      name: 'get_budget_status',
      description: 'Mostra status dos orçamentos do mês por categoria e distribuição 50/30/20.',
      parameters: {
        type: 'object',
        properties: {
          yearMonth: { type: 'string', description: 'YYYY-MM (padrão mês atual).' },
        },
      },
    },
  },
  {
    type: 'function',
    requiredScope: 'mcp:read',
    function: {
      name: 'get_portfolio',
      description: 'Mostra carteira consolidada de investimentos, cripto, proventos e alocação.',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
  },
  {
    type: 'function',
    requiredScope: 'mcp:read',
    function: {
      name: 'spending_report',
      description: 'Gera relatório de receitas vs despesas e ranking por categoria em um período.',
      parameters: {
        type: 'object',
        properties: {
          dateFrom: { type: 'string', description: 'YYYY-MM-DD' },
          dateTo: { type: 'string', description: 'YYYY-MM-DD' },
          days: { type: 'number', description: 'Alternativa: últimos N dias (padrão 30).' },
        },
      },
    },
  },
];

export interface ExecutedToolResult {
  data: Record<string, unknown>;
  widgets: AiGenerativeWidget[];
  summary: string;
}

const CHART_PALETTE = ['#FF6A1A', '#2B6BFF', '#10B981', '#A855F7', '#F59E0B', '#EC4899'];

export async function executeFinancialTool(
  ctx: { db: Database; spaceId: string; userId?: string },
  toolName: string,
  rawArgs: Record<string, unknown>,
): Promise<ExecutedToolResult> {
  const spaceCurrency = await getSpaceBaseCurrency(ctx.db, ctx.spaceId);
  const { rates } = await getLatestRatesToBrl(ctx.db);
  const today = todayIsoDate();

  if (toolName === 'get_net_worth') {
    const days = Math.min(365, Math.max(7, Number(rawArgs.days) || 30));
    const since = addDaysIso(today, -days);

    const [accs, snaps] = await Promise.all([
      ctx.db
        .select()
        .from(financialAccount)
        .where(
          and(
            eq(financialAccount.spaceId, ctx.spaceId),
            isNull(financialAccount.deletedAt),
            isNull(financialAccount.archivedAt),
          ),
        ),
      ctx.db
        .select()
        .from(balanceSnapshot)
        .where(and(eq(balanceSnapshot.spaceId, ctx.spaceId), gte(balanceSnapshot.date, since)))
        .orderBy(asc(balanceSnapshot.date)),
    ]);

    const summary = calculateNetWorthSummary(
      accs.map((a) => ({
        id: a.id,
        type: a.type as AccountType,
        classification: a.classification as AccountClassification,
        currency: a.currency as Currency,
        balanceMinor: a.balanceMinor,
        includeInNetWorth: a.includeInNetWorth,
      })),
      spaceCurrency,
      rates,
    );

    const byDate = new Map<string, bigint>();
    for (const s of snaps) {
      const conv = convertMoneyMinor(s.balanceMinor, s.currency as Currency, spaceCurrency, rates);
      byDate.set(s.date, (byDate.get(s.date) ?? 0n) + conv);
    }

    const widgets: AiGenerativeWidget[] = [
      {
        type: 'kpi_grid',
        title: 'Patrimônio Líquido',
        items: [
          {
            label: 'Patrimônio líquido',
            value: formatMoney(summary.netWorthMinor, spaceCurrency),
            tone: summary.netWorthMinor >= 0n ? 'positive' : 'negative',
          },
          {
            label: 'Ativos totais',
            value: formatMoney(summary.totalAssetsMinor, spaceCurrency),
            tone: 'accent',
          },
          {
            label: 'Passivos / faturas',
            value: formatMoney(summary.totalLiabilitiesMinor, spaceCurrency),
            tone: 'negative',
          },
        ],
      },
    ];

    return {
      summary: `Patrimônio líquido: ${formatMoney(summary.netWorthMinor, spaceCurrency)}`,
      data: {
        currency: spaceCurrency,
        netWorth: formatMoney(summary.netWorthMinor, spaceCurrency),
        netWorthMinor: summary.netWorthMinor.toString(),
        assetsMinor: summary.totalAssetsMinor.toString(),
        liabilitiesMinor: summary.totalLiabilitiesMinor.toString(),
        accountsCount: accs.length,
        historyPoints: Array.from(byDate.entries()).map(([date, val]) => ({
          date,
          valueMinor: val.toString(),
        })),
      },
      widgets,
    };
  }

  if (toolName === 'list_accounts') {
    const typeFilter = typeof rawArgs.type === 'string' ? rawArgs.type : undefined;
    const rows = await ctx.db
      .select()
      .from(financialAccount)
      .where(
        and(
          eq(financialAccount.spaceId, ctx.spaceId),
          isNull(financialAccount.deletedAt),
          isNull(financialAccount.archivedAt),
          ...(typeFilter ? [eq(financialAccount.type, typeFilter)] : []),
        ),
      )
      .orderBy(asc(financialAccount.name));

    const items = rows.map((r) => ({
      id: r.id,
      name: r.name,
      type: r.type,
      currency: r.currency,
      institution: r.institution,
      balanceFormatted: formatMoney(r.balanceMinor, r.currency as Currency),
      balanceMinor: r.balanceMinor.toString(),
    }));

    return {
      summary: `${items.length} conta(s) encontrada(s)`,
      data: { accounts: items },
      widgets: [
        {
          type: 'table',
          title: 'Contas do espaço',
          columns: ['Conta', 'Tipo', 'Moeda', 'Saldo'],
          rows: items.slice(0, 10).map((i) => [i.name, i.type, i.currency, i.balanceFormatted]),
        },
      ],
    };
  }

  if (toolName === 'get_account') {
    const accId = typeof rawArgs.accountId === 'string' ? rawArgs.accountId : '';
    const name = typeof rawArgs.name === 'string' ? rawArgs.name : '';

    const rows = await ctx.db
      .select()
      .from(financialAccount)
      .where(
        and(
          eq(financialAccount.spaceId, ctx.spaceId),
          isNull(financialAccount.deletedAt),
          ...(accId ? [eq(financialAccount.id, accId)] : name ? [ilike(financialAccount.name, `%${name}%`)] : []),
        ),
      )
      .limit(1);

    const acc = rows[0];
    if (!acc) {
      return { summary: 'Conta não encontrada', data: { found: false }, widgets: [] };
    }

    const recentTxs = await ctx.db
      .select()
      .from(transaction)
      .where(
        and(
          eq(transaction.spaceId, ctx.spaceId),
          eq(transaction.accountId, acc.id),
          isNull(transaction.deletedAt),
        ),
      )
      .orderBy(desc(transaction.date), desc(transaction.createdAt))
      .limit(10);

    return {
      summary: `${acc.name}: ${formatMoney(acc.balanceMinor, acc.currency as Currency)}`,
      data: {
        found: true,
        account: {
          id: acc.id,
          name: acc.name,
          type: acc.type,
          currency: acc.currency,
          balanceFormatted: formatMoney(acc.balanceMinor, acc.currency as Currency),
        },
        recentTransactions: recentTxs.map((t) => ({
          id: t.id,
          date: t.date,
          description: t.description,
          amountFormatted: formatMoney(t.amountMinor, t.currency as Currency),
        })),
      },
      widgets: [
        {
          type: 'table',
          title: `Últimas de ${acc.name}`,
          columns: ['Data', 'Descrição', 'Valor'],
          rows: recentTxs.map((t) => [
            t.date,
            t.description,
            formatMoney(t.amountMinor, t.currency as Currency),
          ]),
        },
      ],
    };
  }

  if (toolName === 'search_transactions') {
    const search = typeof rawArgs.search === 'string' ? rawArgs.search.trim() : '';
    const dateFrom = typeof rawArgs.dateFrom === 'string' ? rawArgs.dateFrom : undefined;
    const dateTo = typeof rawArgs.dateTo === 'string' ? rawArgs.dateTo : undefined;
    const kind = typeof rawArgs.kind === 'string' ? (rawArgs.kind as TransactionKind) : undefined;
    const limit = Math.min(30, Math.max(1, Number(rawArgs.limit) || 15));

    const conditions = [eq(transaction.spaceId, ctx.spaceId), isNull(transaction.deletedAt)];
    if (search) {
      const q = `%${search}%`;
      conditions.push(or(ilike(transaction.description, q), ilike(transaction.merchantName, q))!);
    }
    if (dateFrom) conditions.push(gte(transaction.date, dateFrom));
    if (dateTo) conditions.push(lte(transaction.date, dateTo));
    if (kind) conditions.push(eq(transaction.kind, kind));

    const [rows, cats] = await Promise.all([
      ctx.db
        .select()
        .from(transaction)
        .where(and(...conditions))
        .orderBy(desc(transaction.date), desc(transaction.createdAt))
        .limit(limit),
      ctx.db.select().from(category).where(eq(category.spaceId, ctx.spaceId)),
    ]);

    const catMap = new Map(cats.map((c) => [c.id, c.name]));
    let sumMinor = 0n;
    const items = rows.map((r) => {
      const conv = convertMoneyMinor(r.amountMinor, r.currency as Currency, spaceCurrency, rates);
      sumMinor += conv;
      return {
        id: r.id,
        date: r.date,
        description: r.description,
        category: r.categoryId ? catMap.get(r.categoryId) ?? 'Sem categoria' : 'Sem categoria',
        kind: r.kind,
        amountFormatted: formatMoney(r.amountMinor, r.currency as Currency),
        amountMinor: r.amountMinor.toString(),
      };
    });

    return {
      summary: `${items.length} transação(ões), saldo líquido ${formatMoney(sumMinor, spaceCurrency)}`,
      data: {
        count: items.length,
        totalSpaceFormatted: formatMoney(sumMinor, spaceCurrency),
        transactions: items,
      },
      widgets:
        items.length > 0
          ? [
              {
                type: 'table',
                title: search ? `Transações: "${search}"` : 'Transações encontradas',
                columns: ['Data', 'Descrição', 'Categoria', 'Valor'],
                rows: items.slice(0, 10).map((i) => [i.date, i.description, i.category, i.amountFormatted]),
              },
            ]
          : [],
    };
  }

  if (toolName === 'create_transaction') {
    const description = String(rawArgs.description ?? '').trim();
    const amountRaw = Number(rawArgs.amount ?? 0);
    const kind = rawArgs.kind === 'income' ? 'income' : 'expense';
    const date = typeof rawArgs.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawArgs.date)
      ? rawArgs.date
      : today;

    if (!description || !Number.isFinite(amountRaw) || amountRaw <= 0) {
      return {
        summary: 'Dados inválidos para criar transação',
        data: { created: false, error: 'Informe description e amount > 0.' },
        widgets: [],
      };
    }

    const reqAccountId = typeof rawArgs.accountId === 'string' ? rawArgs.accountId : null;
    const accRows = await ctx.db
      .select()
      .from(financialAccount)
      .where(
        and(
          eq(financialAccount.spaceId, ctx.spaceId),
          isNull(financialAccount.deletedAt),
          isNull(financialAccount.archivedAt),
          ...(reqAccountId ? [eq(financialAccount.id, reqAccountId)] : []),
        ),
      )
      .orderBy(asc(financialAccount.createdAt))
      .limit(1);

    const acc = accRows[0];
    if (!acc) {
      return {
        summary: 'Nenhuma conta ativa encontrada para lançamento',
        data: { created: false, error: 'Crie uma conta antes de lançar transações.' },
        widgets: [],
      };
    }

    let resolvedCategoryId: string | null = null;
    if (typeof rawArgs.categoryName === 'string' && rawArgs.categoryName.trim()) {
      const [cat] = await ctx.db
        .select({ id: category.id })
        .from(category)
        .where(
          and(
            eq(category.spaceId, ctx.spaceId),
            isNull(category.deletedAt),
            ilike(category.name, `%${rawArgs.categoryName.trim()}%`),
          ),
        )
        .limit(1);
      resolvedCategoryId = cat?.id ?? null;
    }

    const currency = acc.currency as Currency;
    const absMinor = toMinorUnits(Math.abs(amountRaw), currency);
    const signedMinor = kind === 'income' ? absMinor : -absMinor;
    const txId = randomUUID();
    const newBalance = acc.balanceMinor + signedMinor;

    await ctx.db.transaction(async (tx) => {
      await tx.insert(transaction).values({
        id: txId,
        spaceId: ctx.spaceId,
        accountId: acc.id,
        categoryId: resolvedCategoryId,
        date,
        description,
        merchantName: typeof rawArgs.merchantName === 'string' ? rawArgs.merchantName : null,
        amountMinor: signedMinor,
        currency,
        kind,
        status: 'posted',
      });

      await tx
        .update(financialAccount)
        .set({ balanceMinor: newBalance, updatedAt: new Date() })
        .where(eq(financialAccount.id, acc.id));

      await upsertAccountSnapshot(tx as unknown as Database, {
        spaceId: ctx.spaceId,
        accountId: acc.id,
        date,
        balanceMinor: newBalance,
        currency,
      });
    });

    return {
      summary: `Lançamento criado: ${description} (${formatMoney(signedMinor, currency)}) em ${acc.name}`,
      data: {
        created: true,
        id: txId,
        accountId: acc.id,
        accountName: acc.name,
        description,
        kind,
        date,
        amountFormatted: formatMoney(signedMinor, currency),
      },
      widgets: [
        {
          type: 'kpi_grid',
          title: 'Lançamento registrado',
          items: [
            { label: 'Descrição', value: description },
            {
              label: 'Valor',
              value: formatMoney(signedMinor, currency),
              tone: kind === 'income' ? 'positive' : 'negative',
            },
            { label: 'Conta', value: acc.name },
          ],
        },
      ],
    };
  }

  if (toolName === 'list_subscriptions') {
    const statusFilter = typeof rawArgs.status === 'string' ? rawArgs.status : undefined;
    const rows = await ctx.db
      .select()
      .from(subscription)
      .where(
        and(
          eq(subscription.spaceId, ctx.spaceId),
          isNull(subscription.deletedAt),
          ...(statusFilter ? [eq(subscription.status, statusFilter)] : []),
        ),
      )
      .orderBy(asc(subscription.nextRenewalDate));

    let totalMonthlyMinor = 0n;
    const items = rows.map((s) => {
      const eff = applyIofMinor(s.amountMinor, s.includeIof, s.iofRateBps);
      const conv = convertMoneyMinor(eff, s.currency as Currency, spaceCurrency, rates);
      const monthly = normalizeSubscriptionMonthlyMinor(
        conv,
        s.billingCycle as SubscriptionCycle,
      );
      if (s.status === 'active' || s.status === 'trial') {
        totalMonthlyMinor += monthly;
      }
      return {
        id: s.id,
        name: s.name,
        status: s.status,
        cycle: s.billingCycle,
        nextRenewalDate: s.nextRenewalDate,
        monthlyFormatted: formatMoney(monthly, spaceCurrency),
        monthlyMinor: monthly,
      };
    });

    return {
      summary: `${items.length} assinatura(s) · ${formatMoney(totalMonthlyMinor, spaceCurrency)}/mês`,
      data: {
        count: items.length,
        totalMonthlyFormatted: formatMoney(totalMonthlyMinor, spaceCurrency),
        totalYearlyFormatted: formatMoney(totalMonthlyMinor * 12n, spaceCurrency),
        subscriptions: items.map((i) => ({ ...i, monthlyMinor: i.monthlyMinor.toString() })),
      },
      widgets: [
        {
          type: 'table',
          title: 'Assinaturas',
          columns: ['Serviço', 'Status', 'Ciclo', 'Próx. cobrança', 'Mensal'],
          rows: items
            .slice(0, 10)
            .map((i) => [i.name, i.status, i.cycle, i.nextRenewalDate, i.monthlyFormatted]),
        },
      ],
    };
  }

  if (toolName === 'upcoming_charges') {
    const days = Math.min(90, Math.max(1, Number(rawArgs.days) || 30));
    const horizon = addDaysIso(today, days);

    const [subs, bills] = await Promise.all([
      ctx.db
        .select()
        .from(subscription)
        .where(
          and(
            eq(subscription.spaceId, ctx.spaceId),
            isNull(subscription.deletedAt),
            gte(subscription.nextRenewalDate, today),
            lte(subscription.nextRenewalDate, horizon),
          ),
        ),
      ctx.db
        .select()
        .from(scheduledBill)
        .where(
          and(
            eq(scheduledBill.spaceId, ctx.spaceId),
            eq(scheduledBill.status, 'pending'),
            isNull(scheduledBill.deletedAt),
            gte(scheduledBill.dueDate, today),
            lte(scheduledBill.dueDate, horizon),
          ),
        ),
    ]);

    const items = [
      ...subs
        .filter((s) => s.status === 'active' || s.status === 'trial')
        .map((s) => ({
          date: s.nextRenewalDate,
          title: s.name,
          source: 'Assinatura',
          amountFormatted: formatMoney(
            applyIofMinor(s.amountMinor, s.includeIof, s.iofRateBps),
            s.currency as Currency,
          ),
        })),
      ...bills.map((b) => ({
        date: b.dueDate,
        title: b.title,
        source: b.kind === 'payable' ? 'Conta a pagar' : 'A receber',
        amountFormatted: formatMoney(b.amountMinor, b.currency as Currency),
      })),
    ].sort((a, b) => a.date.localeCompare(b.date));

    return {
      summary: `${items.length} cobrança(s)/vencimento(s) nos próximos ${days} dias`,
      data: { days, count: items.length, items },
      widgets:
        items.length > 0
          ? [
              {
                type: 'table',
                title: `Próximos ${days} dias`,
                columns: ['Data', 'Item', 'Tipo', 'Valor'],
                rows: items.slice(0, 10).map((i) => [i.date, i.title, i.source, i.amountFormatted]),
              },
            ]
          : [],
    };
  }

  if (toolName === 'get_budget_status') {
    const yearMonth =
      typeof rawArgs.yearMonth === 'string' && /^\d{4}-\d{2}$/.test(rawArgs.yearMonth)
        ? rawArgs.yearMonth
        : today.slice(0, 7);

    const [budgetRows, catRows, txs] = await Promise.all([
      ctx.db
        .select()
        .from(budget)
        .where(
          and(
            eq(budget.spaceId, ctx.spaceId),
            or(eq(budget.yearMonth, 'recurring'), eq(budget.yearMonth, yearMonth)),
          ),
        ),
      ctx.db
        .select()
        .from(category)
        .where(and(eq(category.spaceId, ctx.spaceId), isNull(category.deletedAt))),
      ctx.db
        .select()
        .from(transaction)
        .where(
          and(
            eq(transaction.spaceId, ctx.spaceId),
            isNull(transaction.deletedAt),
            gte(transaction.date, `${yearMonth}-01`),
            lte(transaction.date, `${yearMonth}-31`),
          ),
        ),
    ]);

    const catMap = new Map(catRows.map((c) => [c.id, c]));
    const selected = new Map<string, (typeof budgetRows)[number]>();
    for (const b of budgetRows) {
      const prev = selected.get(b.categoryId);
      if (!prev || b.yearMonth === yearMonth) selected.set(b.categoryId, b);
    }

    const expByCat = new Map<string, bigint>();
    let monthlyIncomeMinor = 0n;
    for (const tx of txs) {
      if (tx.kind === 'transfer') continue;
      const conv = convertMoneyMinor(tx.amountMinor, tx.currency as Currency, spaceCurrency, rates);
      if (tx.kind === 'income' || conv > 0n) {
        monthlyIncomeMinor += conv > 0n ? conv : -conv;
      } else if (tx.categoryId) {
        const abs = conv < 0n ? -conv : conv;
        expByCat.set(tx.categoryId, (expByCat.get(tx.categoryId) ?? 0n) + abs);
      }
    }

    const summary = computeBudgetSummary({
      monthlyIncomeMinor,
      expensesByCategory: expByCat,
      prevMonthExpensesByCategory: new Map(),
      budgets: Array.from(selected.values()).map((b) => ({
        id: b.id,
        categoryId: b.categoryId,
        categoryName: catMap.get(b.categoryId)?.name ?? 'Categoria',
        categoryColor: catMap.get(b.categoryId)?.color ?? '#FF6A1A',
        limitMinor: convertMoneyMinor(b.limitMinor, b.currency as Currency, spaceCurrency, rates),
        rolloverEnabled: b.rolloverEnabled,
        bucket: b.bucket as BudgetBucket,
        alertThresholdPct: b.alertThresholdPct,
      })),
    });

    return {
      summary: `${summary.items.length} orçamento(s) ativo(s), ${summary.warningCount} em alerta`,
      data: {
        yearMonth,
        warningCount: summary.warningCount,
        totalLimitFormatted: formatMoney(summary.totalLimitMinor, spaceCurrency),
        totalSpentFormatted: formatMoney(summary.totalSpentMinor, spaceCurrency),
        items: summary.items.map((i) => ({
          categoryName: i.categoryName,
          percentUsed: i.percentUsed,
          status: i.status,
          spentFormatted: formatMoney(i.spentMinor, spaceCurrency),
          limitFormatted: formatMoney(i.effectiveLimitMinor, spaceCurrency),
        })),
      },
      widgets:
        summary.items.length > 0
          ? [
              {
                type: 'bar_chart',
                title: `Uso de orçamentos (${yearMonth})`,
                items: summary.items.slice(0, 6).map((i, idx) => ({
                  label: i.categoryName,
                  value: i.percentUsed,
                  displayValue: `${i.percentUsed}% (${formatMoney(i.spentMinor, spaceCurrency)})`,
                  color: CHART_PALETTE[idx % CHART_PALETTE.length],
                })),
              },
            ]
          : [],
    };
  }

  if (toolName === 'get_portfolio') {
    const [posRows, invTxs] = await Promise.all([
      ctx.db
        .select()
        .from(investmentPosition)
        .where(and(eq(investmentPosition.spaceId, ctx.spaceId), isNull(investmentPosition.deletedAt))),
      ctx.db
        .select()
        .from(investmentTransaction)
        .where(eq(investmentTransaction.spaceId, ctx.spaceId)),
    ]);

    let dividends12mMinor = 0n;
    const oneYearAgo = addDaysIso(today, -365);
    for (const tx of invTxs) {
      if (
        tx.date >= oneYearAgo &&
        (tx.type === 'dividend' || tx.type === 'jcp' || tx.type === 'staking_yield')
      ) {
        dividends12mMinor += convertMoneyMinor(
          tx.totalMinor,
          tx.currency as Currency,
          spaceCurrency,
          rates,
        );
      }
    }

    const analytics = computePortfolioAnalytics({
      spaceCurrency,
      ratesToBrl: rates,
      dividends12mMinor,
      positions: posRows.map((p) => ({
        id: p.id,
        ticker: p.ticker,
        name: p.name,
        assetClass: p.assetClass as AssetClass,
        currency: p.currency as Currency,
        country: p.country as AssetCountry,
        quantity: p.quantity,
        averagePriceMinor: p.averagePriceMinor,
        currentPriceMinor: p.currentPriceMinor,
        currentValueMinor: p.currentValueMinor,
      })),
    });

    return {
      summary: `Carteira: ${formatMoney(analytics.totalValueMinor, spaceCurrency)} (${analytics.positions.length} ativos)`,
      data: {
        totalValueFormatted: formatMoney(analytics.totalValueMinor, spaceCurrency),
        cryptoTotalFormatted: formatMoney(analytics.cryptoTotalMinor, spaceCurrency),
        unrealizedGainPct: analytics.unrealizedGainPct,
        positionsCount: analytics.positions.length,
        byClass: analytics.byClass.map((c) => ({
          class: c.key,
          pct: c.pct,
          valueFormatted: formatMoney(c.valueMinor, spaceCurrency),
        })),
      },
      widgets: [
        {
          type: 'kpi_grid',
          title: 'Carteira de Investimentos',
          items: [
            {
              label: 'Valor total',
              value: formatMoney(analytics.totalValueMinor, spaceCurrency),
              tone: 'accent',
            },
            {
              label: 'Cripto',
              value: formatMoney(analytics.cryptoTotalMinor, spaceCurrency),
            },
            {
              label: 'Proventos 12m',
              value: formatMoney(analytics.dividends12mMinor, spaceCurrency),
              tone: 'positive',
            },
          ],
        },
      ],
    };
  }

  // Default: spending_report
  const days = Math.min(365, Math.max(1, Number(rawArgs.days) || 30));
  const dateFrom =
    typeof rawArgs.dateFrom === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawArgs.dateFrom)
      ? rawArgs.dateFrom
      : addDaysIso(today, -days);
  const dateTo =
    typeof rawArgs.dateTo === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawArgs.dateTo)
      ? rawArgs.dateTo
      : today;

  const [txRows, catRows] = await Promise.all([
    ctx.db
      .select()
      .from(transaction)
      .where(
        and(
          eq(transaction.spaceId, ctx.spaceId),
          isNull(transaction.deletedAt),
          gte(transaction.date, dateFrom),
          lte(transaction.date, dateTo),
        ),
      ),
    ctx.db.select().from(category).where(eq(category.spaceId, ctx.spaceId)),
  ]);

  const catMap = new Map(catRows.map((c) => [c.id, c]));
  let incomeMinor = 0n;
  let expenseMinor = 0n;
  const byCategory = new Map<string, { name: string; color: string; amountMinor: bigint }>();

  for (const tx of txRows) {
    if (tx.kind === 'transfer') continue;
    const conv = convertMoneyMinor(tx.amountMinor, tx.currency as Currency, spaceCurrency, rates);
    if (tx.kind === 'income' || conv > 0n) {
      incomeMinor += conv > 0n ? conv : -conv;
    } else {
      const abs = conv < 0n ? -conv : conv;
      expenseMinor += abs;
      const cat = tx.categoryId ? catMap.get(tx.categoryId) : undefined;
      const key = cat?.name ?? 'Sem categoria';
      const existing = byCategory.get(key) ?? {
        name: key,
        color: cat?.color ?? '#FF6A1A',
        amountMinor: 0n,
      };
      existing.amountMinor += abs;
      byCategory.set(key, existing);
    }
  }

  const topCategories = Array.from(byCategory.values())
    .sort((a, b) => Number(b.amountMinor - a.amountMinor))
    .slice(0, 6);

  return {
    summary: `Período ${dateFrom} a ${dateTo}: despesas ${formatMoney(expenseMinor, spaceCurrency)}, receitas ${formatMoney(incomeMinor, spaceCurrency)}`,
    data: {
      dateFrom,
      dateTo,
      currency: spaceCurrency,
      incomeFormatted: formatMoney(incomeMinor, spaceCurrency),
      expenseFormatted: formatMoney(expenseMinor, spaceCurrency),
      netFormatted: formatMoney(incomeMinor - expenseMinor, spaceCurrency),
      topCategories: topCategories.map((c) => ({
        name: c.name,
        amountFormatted: formatMoney(c.amountMinor, spaceCurrency),
        amountMinor: c.amountMinor.toString(),
      })),
    },
    widgets: [
      {
        type: 'kpi_grid',
        title: `Resumo (${dateFrom} a ${dateTo})`,
        items: [
          { label: 'Receitas', value: formatMoney(incomeMinor, spaceCurrency), tone: 'positive' },
          { label: 'Despesas', value: formatMoney(expenseMinor, spaceCurrency), tone: 'negative' },
          {
            label: 'Saldo do período',
            value: formatMoney(incomeMinor - expenseMinor, spaceCurrency),
            tone: incomeMinor >= expenseMinor ? 'positive' : 'negative',
          },
        ],
      },
      ...(topCategories.length > 0
        ? [
            {
              type: 'bar_chart' as const,
              title: 'Maiores gastos por categoria',
              items: topCategories.map((c, idx) => ({
                label: c.name,
                value: Number(c.amountMinor) / 100,
                displayValue: formatMoney(c.amountMinor, spaceCurrency),
                color: c.color || CHART_PALETTE[idx % CHART_PALETTE.length],
              })),
            },
          ]
        : []),
    ],
  };
}
