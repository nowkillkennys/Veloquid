import {z,type ZodType} from 'zod';
/** Lenient model-output helpers: tidy text instead of rejecting a whole reply, and drop only the rows that stay invalid. */
/** Text field: control characters become spaces, then trimmed and cut to `max` characters (cut before validation). */
export const fitText=(max:number)=>z.preprocess(v=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,max):v,z.string().min(1).max(max));
/** Array of rows: rows that fail `row` are dropped, then the array is cut to `max`. Non-arrays still fail. */
export const lenientRows=<T extends ZodType>(row:T,max:number)=>z.preprocess(v=>Array.isArray(v)?v.filter(r=>row.safeParse(r).success).slice(0,max):v,z.array(row).max(max));
