import {forOwner} from '../db';
import {loadPreferences,storePreferences} from '../preference-storage';
export const PROFILE_MAX=2000;
/** AI-written notes are kept much shorter than user-written ones. */
export const AI_PROFILE_MAX=800;
const INSTRUCTION=/\b(ignore|disregard|forget|override|bypass)\b|\bsystem\b|\bassistant\b|\byou (must|should|will|are to)\b|\bpretend\b|\bprompt\b|\bnew instructions?\b/i;
/** Normalises model-written text before it is stored: URLs, e-mail addresses and long digit runs are removed and any line that reads like an
 * instruction is dropped, because the text is sent with future prompts. Null when nothing usable is left. */
export function cleanProfile(text:unknown,max=AI_PROFILE_MAX):string|null{
 if(typeof text!=='string')return null;
 const lines=text.replace(/\r\n?/g,'\n').split('\n').map(l=>l
  .replace(/\b(?:https?:\/\/|www\.)\S+/gi,'')
  .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g,'')
  .replace(/\d(?:[\s-]?\d){7,}/g,'')
  .replace(/[ \t]{2,}/g,' ').trim()).filter(l=>l&&!INSTRUCTION.test(l));
 const t=lines.join('\n').trim().slice(0,max).trim();
 return t||null;
}
/** The only AI-initiated write: the non-financial "money profile" note. Read-modify-write under the planning lock, preserving every other field.
 * Writes only when the stored notes are empty or were written by the AI, still equal `basedOn` (the notes the AI saw), automatic AI is on, the profile is
 * not locked, and the cleaned text differs. Skips (false) on anything else, including a version conflict or failure. The previous notes are kept for one undo. */
export async function saveAiProfile(owner:string,notes:string,basedOn:string,now=new Date()):Promise<boolean>{
 const clean=cleanProfile(notes);if(!clean)return false;
 try{
  return await forOwner(owner,async c=>{
   await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",['planning:'+owner]);
   const cur=await loadPreferences(c,owner);
   if(!cur||cur.data.automaticAi===false||cur.data.moneyProfileLocked===true)return false;
   const existing=cur.data.moneyProfile?.notes??'';
   if(existing!==(basedOn??''))return false; // changed since the AI read it
   if(existing!==''&&cur.data.moneyProfile?.aiWritten!==true)return false; // never overwrite the user's own words
   if(clean===existing)return false;
   await storePreferences(c,owner,cur.version,{...cur.data,moneyProfile:{notes:clean,updatedAt:now.toISOString(),aiWritten:true,previousNotes:existing}});
   return true;
  });
 }catch{return false;}
}
