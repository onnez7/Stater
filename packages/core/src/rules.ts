import type {
  RuleActionInput,
  RuleConditionInput,
  TransactionKind,
} from '@upside/validators';

export interface RuleCandidateTransaction {
  description: string;
  merchantName?: string | null;
  amountMinor: bigint;
  accountId: string;
  kind: TransactionKind;
}

export interface EvaluatableRule {
  id: string;
  priority: number;
  enabled: boolean;
  conditions: RuleConditionInput[];
  actions: RuleActionInput;
}

function matchCondition(tx: RuleCandidateTransaction, cond: RuleConditionInput): boolean {
  if (cond.field === 'amountMinor') {
    const target = Number(cond.value);
    const actual = Number(tx.amountMinor);
    if (Number.isNaN(target)) return false;
    if (cond.operator === 'equals') return actual === target;
    if (cond.operator === 'gt') return actual > target;
    if (cond.operator === 'lt') return actual < target;
    return false;
  }

  let fieldValue = '';
  if (cond.field === 'description') fieldValue = tx.description ?? '';
  else if (cond.field === 'merchantName') fieldValue = tx.merchantName ?? '';
  else if (cond.field === 'accountId') fieldValue = tx.accountId ?? '';
  else if (cond.field === 'kind') fieldValue = tx.kind ?? '';

  const normalizedField = fieldValue.toLowerCase();
  const normalizedTarget = cond.value.toLowerCase();

  switch (cond.operator) {
    case 'contains':
      return normalizedField.includes(normalizedTarget);
    case 'starts_with':
      return normalizedField.startsWith(normalizedTarget);
    case 'equals':
      return normalizedField === normalizedTarget;
    case 'regex': {
      try {
        const re = new RegExp(cond.value, 'i');
        return re.test(fieldValue);
      } catch {
        return false;
      }
    }
    default:
      return false;
  }
}

export function matchesRule(tx: RuleCandidateTransaction, rule: EvaluatableRule): boolean {
  if (!rule.enabled || rule.conditions.length === 0) return false;
  return rule.conditions.every((cond) => matchCondition(tx, cond));
}

export interface RuleMatchResult {
  matchedRuleId: string | null;
  categoryId?: string | null;
  merchantName?: string | null;
  tagIds: string[];
}

export function applyRulesToTransaction(
  tx: RuleCandidateTransaction,
  rules: EvaluatableRule[],
): RuleMatchResult {
  const sorted = [...rules]
    .filter((r) => r.enabled)
    .sort((a, b) => a.priority - b.priority);

  for (const rule of sorted) {
    if (matchesRule(tx, rule)) {
      return {
        matchedRuleId: rule.id,
        categoryId: rule.actions.categoryId,
        merchantName: rule.actions.merchantName,
        tagIds: rule.actions.tagIds ?? [],
      };
    }
  }

  return {
    matchedRuleId: null,
    tagIds: [],
  };
}
