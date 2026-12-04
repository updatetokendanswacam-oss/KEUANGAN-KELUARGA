/**
 * Phase 0 Security TDD Specification for Firestore Rules.
 * Verifies all "Dirty Dozen" adversarial payloads must be denied (PERMISSION_DENIED).
 * Run with Firebase Emulator Suite: `firebase emulators:exec --only firestore "npx tsx firestore.rules.test.ts"`
 */

export interface AdversarialCase {
  id: number;
  name: string;
  actor: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: AdversarialCase[] = [
  {
    id: 1,
    name: 'Cross-Household Read',
    actor: 'uid_outsider',
    operation: 'get',
    path: '/households/hh_family_a/transactions/tx_001',
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'PII Blanket Read',
    actor: 'uid_wife',
    operation: 'get',
    path: '/users/uid_husband',
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Invite Code Enumeration',
    actor: 'uid_outsider',
    operation: 'list',
    path: '/householdInvites',
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Role Self-Escalation on Join',
    actor: 'uid_wife',
    operation: 'create',
    path: '/households/hh_family_a/members/uid_wife',
    payload: {
      uid: 'uid_wife',
      householdId: 'hh_family_a',
      displayName: 'Sari',
      relation: 'istri',
      role: 'owner',
      canManageMembers: true,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Shadow Field Injection',
    actor: 'uid_husband',
    operation: 'create',
    path: '/households/hh_family_a/transactions/tx_shadow',
    payload: {
      id: 'tx_shadow',
      householdId: 'hh_family_a',
      type: 'income',
      amount: 100000,
      isVerifiedAdmin: true,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Author Spoofing',
    actor: 'uid_wife',
    operation: 'create',
    path: '/households/hh_family_a/transactions/tx_spoof',
    payload: {
      id: 'tx_spoof',
      householdId: 'hh_family_a',
      createdBy: 'uid_husband',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Client Timestamp Forgery',
    actor: 'uid_husband',
    operation: 'create',
    path: '/households/hh_family_a/transactions/tx_time',
    payload: {
      id: 'tx_time',
      createdAt: '2020-01-01T00:00:00Z',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Immutable Field Tampering',
    actor: 'uid_husband',
    operation: 'update',
    path: '/households/hh_family_a/transactions/tx_001',
    payload: {
      createdBy: 'uid_outsider',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Unauthorized Budget Mutation',
    actor: 'uid_restricted_member',
    operation: 'create',
    path: '/households/hh_family_a/budgets/b_2026_12',
    payload: {
      id: 'b_2026_12',
      month: '2026-12',
      limitAmount: 1000000,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Unauthorized Transaction Deletion',
    actor: 'uid_member_no_delete',
    operation: 'delete',
    path: '/households/hh_family_a/transactions/tx_001',
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Terminal Debt Tampering',
    actor: 'uid_wife',
    operation: 'update',
    path: '/households/hh_family_a/debts/debt_paid_1',
    payload: {
      initialAmount: 500,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'ID and Negative Amount Poisoning',
    actor: 'uid_husband',
    operation: 'create',
    path: '/households/hh_family_a/transactions/..evil',
    payload: {
      id: '..evil',
      amount: -50000,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
];
