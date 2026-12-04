"use client";
import {useEffect} from 'react';
const destination='/accounts?monzo_return=1#monzodirect';
export function MonzoReturnBridge(){
 useEffect(()=>{
  // This must be a fresh same-origin document navigation, not another HTTP
  // redirect in the cross-site callback chain: keep the main cookie Strict.
  window.location.replace(destination);
 },[]);
 return <main className="mx-auto my-[8vh] max-w-[440px] px-4"><section className="space-y-3 rounded-2xl border border-border bg-card p-6 text-card-foreground"><h1 className="text-2xl font-semibold">Returning to Veloquid</h1><p>Finishing your Monzo connection in your signed-in workspace. Nothing has been imported.</p><a href={destination} className="block text-primary underline">Continue to Veloquid</a><p className="text-sm text-muted-foreground">If this opened in a different browser, use the browser where you signed into Veloquid.</p></section></main>;
}
