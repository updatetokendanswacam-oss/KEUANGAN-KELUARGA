# Security Specification — Keuangan Rumah Tangga

## 1. Data Invariants & Relationship Mapping
- **Master Source of Truth**: `/households/{householdId}` owns `ownerId` and bounded `memberIds` (max 15 UIDs). Detailed RBAC permissions live in `/households/{householdId}/members/{memberUid}`.
- **Strict Household Isolation**: No user outside `household.memberIds` can read, list, create, update, or delete any document under `/households/{householdId}/**`.
- **PII Isolation**: User email addresses exist ONLY inside `/users/{userId}` and are readable/writable strictly by `request.auth.uid == userId` (or verified system admin). Household member documents expose only `displayName` and `relation`.
- **Identity & Temporal Integrity**: Every `create` enforces `createdBy == request.auth.uid` and `createdAt == request.time`. Every `update` enforces `createdAt == existing().createdAt`, `createdBy == existing().createdBy`, and `updatedAt == request.time`.
- **Role Escalation Guard**: Users joining via invite code can only create their own `/members/{uid}` document with `role: 'member'`, `canManageMembers: false`, and a valid active `/householdInvites/{inviteCode}`. Only `owner` or members with `canManageMembers == true` can modify member permissions (and never demote/delete the household `owner`).
- **Terminal State Locking**: Debts marked `status == 'paid'` and savings goals marked `status == 'completed'` cannot be modified by standard members (only household owner or system admin may reopen/adjust).

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Cross-Household Read**: Authenticated User B attempts `get` on `/households/hh_A/transactions/tx_1` when User B is not in `hh_A.memberIds`.
2. **PII Blanket Read**: Authenticated User B attempts `get` on `/users/uid_A` to read User A's email.
3. **Invite Enumeration**: Authenticated User B attempts `list` on `/householdInvites` to scrape active family invite codes.
4. **Role Self-Escalation on Join**: User B joins household with `{ role: 'owner', canManageMembers: true }` in `/households/hh_A/members/uid_B`.
5. **Shadow Field Injection**: Household member submits transaction create with ghost field `{ isVerifiedAdmin: true }`.
6. **Author Spoofing**: Member A creates transaction claiming `createdBy: 'uid_B'`.
7. **Client Timestamp Forgery**: Member A creates transaction with client-supplied `createdAt: Timestamp(2020-01-01)` instead of `serverTimestamp()`.
8. **Immutable Field Tampering**: Member A updates a transaction attempting to change `createdBy` or `householdId`.
9. **Unauthorized Budget Mutation**: Member with `canManageBudgets: false` attempts to create or update `/households/hh_A/budgets/b1`.
10. **Unauthorized Transaction Deletion**: Member with `canDeleteTransactions: false` attempts to delete `/households/hh_A/transactions/tx_1`.
11. **Terminal Debt Tampering**: Standard member attempts to alter `initialAmount` on a debt with `status == 'paid'`.
12. **ID & Payload Poisoning**: Member attempts to create a document with a 500-char invalid ID (`../../evil`) or negative transaction amount (`amount: -50000`).
