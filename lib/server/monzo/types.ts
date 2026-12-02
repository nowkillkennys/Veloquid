import {z} from 'zod';
export const opaque=z.string().min(1).max(4096).regex(/^[\x21-\x7e]+$/);
export const providerId=z.string().min(5).max(128).regex(/^[a-z]+_[A-Za-z0-9_]+$/);
export const instant=z.string().datetime({offset:true});
export const minor=z.string().regex(/^-?(0|[1-9]\d{0,9})$/);
export const tokenSchema=z.object({accessToken:opaque,refreshToken:opaque.nullable(),expiresAt:instant,providerUserId:providerId}).strict();
export type MonzoToken=z.infer<typeof tokenSchema>;
export const accountSchema=z.object({id:providerId,name:z.string().min(1).max(80),accountType:z.string().max(80),kind:z.enum(['current','unknown']),closed:z.boolean()}).strict();
export type MonzoAccount=z.infer<typeof accountSchema>;
export const balanceSchema=z.object({availableMinor:minor,currency:z.string().regex(/^[A-Z]{3}$/),observedAt:instant}).strict();
export type MonzoBalance=z.infer<typeof balanceSchema>;
export const potSchema=balanceSchema.extend({id:providerId,parentId:providerId,name:z.string().min(1).max(80),deleted:z.boolean()}).strict();
export type MonzoPot=z.infer<typeof potSchema>;
export const transactionSchema=z.object({id:providerId,accountId:providerId,amountMinor:minor,currency:z.string().regex(/^[A-Z]{3}$/),created:instant,settled:instant.or(z.literal('')).nullable(),date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),description:z.string().max(2048),status:z.enum(['booked','pending','declined','review'])}).strict();
export type MonzoTransaction=z.infer<typeof transactionSchema>;
export interface MonzoPage {rows:MonzoTransaction[];nextCursor:string|null;complete:boolean;}
export interface MonzoCredentials {clientId:string;clientSecret:string;redirectUri:string;}
export interface MonzoRange {from:string;to:string;}
export class MonzoError extends Error {
 constructor(public code:'INVALID_RESPONSE'|'PERMISSION_REQUIRED'|'REAUTHENTICATE'|'RATE_LIMITED'|'UNAVAILABLE'|'LIMIT'|'INVALID_INPUT',public status=502){super('Monzo request could not be completed.');}
}
const uuid=z.string().uuid();
const digest=z.string().regex(/^[a-f0-9]{64}$/);
export const attemptSchema=z.object({sessionDigest:digest,stateDigest:digest,redirectUri:z.string().url().max(512),expiresAt:instant,phase:z.enum(['pending','exchanging','uncertain','completed','cancelled']),connectionId:uuid.nullable()}).strict();
export type Attempt=z.infer<typeof attemptSchema>;
export const choiceSchema=z.object({choiceId:uuid,parentChoiceId:uuid.nullable(),providerId,parentProviderId:providerId.nullable(),name:z.string().min(1).max(80),kind:z.enum(['current','pot','unknown']),availableMinor:minor,currency:z.string().regex(/^[A-Z]{3}$/),observedAt:instant,disabled:z.boolean()}).strict();
export const mappingSchema=z.object({choiceId:uuid,accountId:uuid,parentAccountId:uuid.nullable()}).strict();
export const sourceSchema=z.object({providerId,localId:uuid,hash:digest,removed:z.boolean()}).strict();
export const previewSchema=z.object({id:uuid,digest,sessionDigest:digest,createdAt:instant,range:z.object({from:instant,to:instant}).strict(),rows:z.array(transactionSchema).max(1000),accounts:z.array(z.object({choiceId:uuid,accountId:uuid,version:z.number().int().positive()}).strict()).max(20)}).strict();
export const connectionSchema=z.object({generation:z.number().int().positive(),phase:z.enum(['awaiting_approval','connected','reconnect','disconnected','revocation_uncertain']),token:tokenSchema.nullable(),lease:z.object({id:uuid,until:instant,kind:z.enum(['refresh','read'])}).strict().nullable(),choices:z.array(choiceSchema).max(200),mappings:z.array(mappingSchema).max(200),sources:z.array(sourceSchema).max(1000),preview:previewSchema.nullable(),updatedAt:instant}).strict();
export type Connection=z.infer<typeof connectionSchema>;
export type Kind='attempt'|'connection';
export type State<K extends Kind>=K extends 'attempt'?Attempt:Connection;
export interface ConnectionView {id:string;version:number;generation:number;phase:Connection['phase'];updatedAt:string;mappedAccounts:number;}
