import {z} from 'zod';
export const minor=z.string().regex(/^(0|[1-9]\d{0,9})$/);
export const month=z.string().regex(/^(19\d{2}|[2-9]\d{3})-(0[1-9]|1[0-2])$/);
export const rate=z.number().int().min(0).max(100000);
export const realDate=z.string().regex(/^(19\d{2}|[2-9]\d{3})-\d{2}-\d{2}$/).refine(value=>{const date=new Date(value+'T12:00:00Z');return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;});
export const componentSchema=z.object({id:z.string().min(1).max(40),kind:z.enum(['purchase','cash','balance_transfer','money_transfer','other']),balanceMinor:minor,annualRateBps:rate,priority:z.number().int().min(1).max(6),promoRateBps:rate.optional(),promoEndsOn:realDate.optional()}).strict().refine(c=>(c.promoRateBps===undefined)===(c.promoEndsOn===undefined),'A promotion requires its rate and expiry date.');
export const componentsSchema=z.array(componentSchema).min(1).max(6);
export const debtInput=z.object({balanceMinor:minor,annualRateBps:rate,paymentMinor:minor,startMonth:month,components:componentsSchema.optional()}).strict();
export const portfolioInput=z.object({startMonth:month,totalPaymentMinor:minor,debts:z.array(debtInput.omit({startMonth:true}).extend({id:z.string().min(1).max(80)}).strict()).min(1).max(20)}).strict();
export const savingsInput=z.object({availableMinor:minor,targetMinor:minor,contributionMinor:minor,startMonth:month}).strict();
export interface PromotionResult {balanceRef:string;endsOn:string;measuredMonth:string;remainingAtMonthEndMinor:string;revertsToBps:number;}
export interface ScenarioResult {status:'paid'|'non_amortising'|'horizon_exceeded'|'unreachable'; months:number|null; endMonth:string|null; interestMinor:string; paidMinor:string; assumptions:string[];promotions?:PromotionResult[];}
export const assumptions=['Estimate: nominal annual rate / 12; monthly interest rounded half-up to pennies before an end-of-month payment.','Fixed payments, no new purchases or fees. Not suitable for mixed rates or promotional balances.','Extra payments are scenarios, not an affordability assessment.'];
export const termSchema=z.object({accountId:z.string().uuid(),version:z.number().int().positive(),annualRateBps:rate.optional(),rateType:z.enum(['purchase','mixed']),source:z.string().trim().min(1).max(120),sourceDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),page:z.number().int().min(1).max(50).optional(),simpleBalance:z.boolean(),components:componentsSchema.optional(),allocationConfirmed:z.boolean().optional()}).strict();
export type ConfirmedTerm=z.infer<typeof termSchema>;
export interface InsightAccount {id:string;name:string;kind:string;version:number;balanceMinor:string;signedMinor:string;paymentMinor:string|null;limitMinor:string|null;due:string|null;}
export interface Fact {id:string;label:string;amountMinor:string;count:number;}
export interface InsightSnapshot {snapshotId:string;observedAt:string;period:string;accounts:InsightAccount[];facts:Fact[];evidenceRows:{id:string;name:string;date:string;amountMinor:string}[];missingInputs:string[];ai:{enabled:boolean;provider:'Google Gemini';model:string};}
