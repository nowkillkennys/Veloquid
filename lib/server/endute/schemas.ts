import {z} from 'zod';
// Tolerant schemas shaped from Endute Connect's OpenAPI document. Unknown keys are ignored. Several fields the
// schema calls required are documented as nullable in practice (Connection.expires_at, Balance.balance/fetched_at),
// so they are nullable here. Rows that still fail are quarantined by the caller, never silently dropped.
const text=(max:number)=>z.string().max(max);
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}/);
export const accountTypes=['current','savings','credit_card','cash','loan','investment'] as const;
export const accountSchema=z.object({
 id:z.string().uuid(),institution:text(200).min(1),name:text(200).default(''),
 masked_identifier:text(64).nullable().optional(),
 account_type:text(40),currency:text(8),status:text(40).nullable().optional(),sandbox:z.boolean().default(false),
 last_synced_at:z.string().nullable().optional(),oldest_booking_date:z.string().nullable().optional(),
 transaction_count:z.number().int().nonnegative().nullable().optional(),consent_renewal_due:z.string().nullable().optional(),
 available_history_days:z.number().int().nonnegative().nullable().optional(),
});
export type EnduteAccount=z.infer<typeof accountSchema>;
export const connectionStatuses=['linked','initiated','awaiting_auth','rejected','suspended','expired','error'] as const;
export const connectionSchema=z.object({id:z.string().uuid(),institution:text(200).min(1),status:text(40),expires_at:z.string().nullable().optional(),sandbox:z.boolean().default(false)});
export type EnduteConnection=z.infer<typeof connectionSchema>;
export const balanceSchema=z.object({balance:z.string().nullable().optional(),currency:text(8).nullable().optional(),fetched_at:z.string().nullable().optional()});
export type EnduteBalance=z.infer<typeof balanceSchema>;
export const enrichmentSchema=z.object({merchant_name:text(300).nullable().optional(),category:text(80).nullable().optional(),brand_domain:text(200).nullable().optional(),confidence:z.number().min(0).max(1).nullable().optional(),source:text(40).nullable().optional()});
export const transactionSchema=z.object({
 id:z.string().uuid(),booking_date:date,value_date:date.nullable().optional(),amount:z.string().regex(/^-?\d{1,10}(\.\d{1,8})?$/),currency:text(8),
 description:text(2048).default(''),counterparty:text(300).nullable().optional(),enrichment:enrichmentSchema.nullable().optional(),pending:z.boolean().optional(),
});
export type EnduteTransaction=z.infer<typeof transactionSchema>;
export const pageSchema=z.object({next:z.string().nullable().optional(),previous:z.string().nullable().optional(),results:z.array(z.unknown())});
export const errorEnvelope=z.object({error:z.object({code:z.string().max(80),message:z.string().max(500).optional()})});
export const webhookEnvelope=z.object({id:z.string().min(1).max(200),type:z.string().min(1).max(100),created_at:z.string().optional(),api_version:z.string().optional(),data:z.record(z.string(),z.unknown()).default({})});
export type WebhookEnvelope=z.infer<typeof webhookEnvelope>;
