import {forOwner} from '../db';
import {loadPreferences,storePreferences} from '../preference-storage';
export const PROFILE_MAX=2000;
/** The only AI-initiated write: the non-financial "money profile" note. Normalises model text; null when unusable. */
export function cleanProfile(text:unknown):string|null{
 if(typeof text!=='string')return null;
 const t=text.replace(/\r\n?/g,'\n').trim();
 return t&&t.length<=PROFILE_MAX?t:null;
}
/** Read-modify-write of the stored preferences under the planning lock, preserving every other field. Skips (false) when the owner has
 * switched automatic AI off, has locked the profile, has no saved preferences yet, or anything goes wrong (including a version conflict). */
export async function saveAiProfile(owner:string,notes:string,now=new Date()):Promise<boolean>{
 const clean=cleanProfile(notes);if(!clean)return false;
 try{
  return await forOwner(owner,async c=>{
   await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",['planning:'+owner]);
   const cur=await loadPreferences(c,owner);
   if(!cur||cur.data.automaticAi===false||cur.data.moneyProfileLocked===true)return false;
   await storePreferences(c,owner,cur.version,{...cur.data,moneyProfile:{notes:clean,updatedAt:now.toISOString(),aiWritten:true}});
   return true;
  });
 }catch{return false;}
}
