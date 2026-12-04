import type { Payday } from "../bills/payday";
import type { AccountRate } from "../domain/account-rates";
export interface LedgerTx {
  id: string; name: string; date: string; amountMinor: string; account: string | null; tagId: string;
  excludeFromReports?: boolean; transferId?: string; manualTag?: boolean; notes?: string; affectsBalance?: boolean;
  bankMovement?: { kind: "pot_transfer"; potName: string; potAccountId?: string };
}
export interface TagLike { id: string; name: string; color?: string }
export interface PlannerEvent { id: string; name: string; amountMinor: string; date: string; account: string | null; paid: boolean; frequency?: string; interval?: number; seriesId?: string | null }
export interface HomeAccount { id: string; name: string; provider: string; kind: string; signedMinor: string; included?: boolean; balanceObservedAt?: string; parentAccountId?: string; displayType?: string; limitMinor?: string | null; paymentMinor?: string | null; due?: string; balanceMinor: string; version: number; rates?: AccountRate[]; ratesSource?: string; ratesConfirmedAt?: string; statementAsOf?: string }
export interface HomeData { transactions: LedgerTx[]; customTags: TagLike[]; accounts: HomeAccount[]; events: PlannerEvent[]; dashboardTagIds: string[]; fetchedAt: number; payday?: Payday | null }
