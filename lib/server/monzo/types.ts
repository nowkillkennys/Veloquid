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
