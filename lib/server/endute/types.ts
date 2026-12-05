import {z} from 'zod';
const uuid=z.string().uuid();
const instant=z.string().datetime({offset:true});
const ymd=z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const minor=z.string().regex(/^-?(0|[1-9]\d{0,12})$/);
const digest=z.string().regex(/^[a-f0-9]{64}$/);
export const mappedTypes=['current','savings','credit_card'] as const;
export type MappedType=(typeof mappedTypes)[number];
export const settingsSchema=z.object({autoRefresh:z.boolean(),useCategories:z.boolean(),allowSandbox:z.boolean(),categoryMap:z.record(z.string().max(60),z.string().max(40)).default({})}).strict();
export const snapshotConnection=z.object({id:uuid,institution:z.string().max(200),status:z.string().max(40),expiresAt:z.string().max(40).nullable(),sandbox:z.boolean()}).strict();
export const snapshotAccount=z.object({id:uuid,institution:z.string().max(200),name:z.string().max(200),maskedIdentifier:z.string().max(64).nullable(),type:z.string().max(40),currency:z.string().max(8),status:z.string().max(40).nullable(),sandbox:z.boolean(),lastSyncedAt:z.string().max(40).nullable(),oldestBookingDate:z.string().max(40).nullable(),consentRenewalDue:z.string().max(40).nullable(),availableHistoryDays:z.number().int().nonnegative().nullable(),transactionCount:z.number().int().nonnegative().nullable().default(null),directDuplicate:z.boolean()}).strict();
export type SnapshotAccount=z.infer<typeof snapshotAccount>;
export const mappingSchema=z.object({endAccountId:uuid,accountId:uuid,type:z.enum(mappedTypes),includeFrom:ymd.nullable(),sandbox:z.boolean()}).strict();
export const incompleteReasons=['invalid_rows','page_cap','conflict','capacity','unavailable'] as const;
export const syncSchema=z.object({endAccountId:uuid,checkpoint:ymd.nullable(),lastFullAt:instant.nullable(),lastRunAt:instant.nullable(),lastSuccessAt:instant.nullable(),
 incomplete:z.object({reason:z.enum(incompleteReasons),count:z.number().int().nonnegative(),at:instant}).strict().nullable(),
 balance:z.object({minor,asOf:z.string().max(40).nullable(),rounded:z.boolean(),original:z.string().max(40)}).strict().nullable()}).strict();
const externalSchema=z.object({providerAccountId:uuid,providerTransactionId:uuid,pendingTransactionId:z.null().optional(),currency:z.literal('GBP'),signedMinor:minor,status:z.literal('booked'),date:ymd,description:z.string().max(2048)}).strict();
const archivedSchema=z.object({id:uuid,name:z.string().max(80),date:z.string().max(10),amountMinor:minor,account:uuid.nullable(),tagId:z.string().max(64),notes:z.string().max(200),affectsBalance:z.boolean()}).passthrough();
export const sourceSchema=z.object({providerAccountId:uuid,providerTransactionId:uuid,ledgerId:uuid.nullable(),status:z.enum(['booked','pending','removed']),last:externalSchema,archived:archivedSchema.optional()}).strict();
export const quarantineSchema=z.object({key:z.string().min(1).max(80),endAccountId:uuid,txId:z.string().max(64).nullable(),reason:z.enum(['invalid_row','bad_amount','currency','conflict']),at:instant,date:z.string().max(10).nullable(),description:z.string().max(80).nullable(),amount:z.string().max(24).nullable()}).strict();
export const flagSchema=z.object({ledgerId:uuid,reason:z.enum(['ambiguous','one_sided']),at:instant,date:z.string().max(10).nullable(),description:z.string().max(80).nullable(),amountMinor:minor.nullable()}).strict();
export const reviewRow=z.object({reviewId:uuid,endAccountId:uuid,id:uuid,date:ymd,amountMinor:minor,description:z.string().max(2048),payee:z.string().max(80).nullable(),category:z.string().max(80).nullable(),categoryTrusted:z.boolean(),transfer:z.boolean().default(false)}).strict();
export const combinedSchema=z.object({id:uuid,digest,sessionDigest:digest,createdAt:instant,ledgerVersion:z.number().int().nonnegative(),useCategories:z.boolean(),autoRefresh:z.boolean(),historyDays:z.number().int().min(30).max(730).default(730),windows:z.array(z.object({days:z.number().int(),rows:z.number().int().nonnegative()}).strict()).max(6).default([]),
 accounts:z.array(z.object({endAccountId:uuid,action:z.enum(['create','match']),accountId:uuid.nullable(),accountVersion:z.number().int().positive().nullable(),name:z.string().max(80),type:z.enum(mappedTypes),includeFrom:ymd.nullable(),balance:z.object({minor,asOf:z.string().max(40).nullable(),rounded:z.boolean(),original:z.string().max(40)}).strict().nullable(),invalid:z.number().int().nonnegative(),complete:z.boolean(),readComplete:z.boolean().default(true),bad:z.array(z.object({id:z.string().max(64).nullable(),key:z.string().max(80),reason:z.string().max(20),date:z.string().max(10).nullable(),description:z.string().max(80).nullable(),amount:z.string().max(24).nullable()}).strict()).max(50).default([])}).strict()).max(20),
 rows:z.array(reviewRow).max(1000)}).strict();
export const workspaceSchema=z.object({
 phase:z.enum(['active','disconnected']),settings:settingsSchema,
 connections:z.array(snapshotConnection).max(100),accounts:z.array(snapshotAccount).max(100),snapshotAt:instant.nullable(),
 mappings:z.array(mappingSchema).max(20),syncs:z.array(syncSchema).max(20),sources:z.array(sourceSchema).max(1000),
 quarantine:z.array(quarantineSchema).max(200),dismissed:z.array(z.string().max(80)).max(400).default([]),flags:z.array(flagSchema).max(100),
 pause:z.enum(['subscription_lapsed','invalid_key','not_available']).nullable(),
 lastRun:z.object({at:instant,trigger:z.enum(['manual','poll','webhook','import']),imported:z.number().int().nonnegative(),transfers:z.number().int().nonnegative(),ok:z.boolean(),error:z.string().max(40).nullable()}).strict().nullable(),
 lastPollAt:instant.nullable(),webhook:z.object({lastEventAt:instant,lastType:z.string().max(100)}).strict().nullable(),
 combined:combinedSchema.nullable(),updatedAt:instant}).strict();
export type Workspace=z.infer<typeof workspaceSchema>;
export const verifySchema=z.object({code:z.string().regex(/^[A-Za-z0-9]{4,16}$/),receivedAt:instant}).strict();
export const jobPayload=z.object({accountIds:z.array(uuid).max(20),status:z.object({connectionId:uuid.optional(),status:z.string().max(40).optional()}).optional()}).strict();
export type JobPayload=z.infer<typeof jobPayload>;
export const emptyWorkspace=(now=new Date().toISOString()):Workspace=>({phase:'active',settings:{autoRefresh:true,useCategories:true,allowSandbox:false,categoryMap:{}},connections:[],accounts:[],snapshotAt:null,mappings:[],syncs:[],sources:[],quarantine:[],dismissed:[],flags:[],pause:null,lastRun:null,lastPollAt:null,webhook:null,combined:null,updatedAt:now});
