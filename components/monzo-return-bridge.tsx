"use client";
import {useEffect} from 'react';
const destination='/accounts?monzo_return=1#monzodirect';
export function MonzoReturnBridge(){
 useEffect(()=>{
  // This must be a fresh same-origin document navigation, not another HTTP
  // redirect in the cross-site callback chain: keep the main cookie Strict.
  window.location.replace(destination);
 },[]);
 return <main className="auth-shell"><section className="auth-card"><h1>Returning to Veloquid</h1><p>Finishing your Monzo connection in your signed-in workspace. Nothing has been imported.</p><a href={destination}>Continue to Veloquid</a><p>If this opened in a different browser, use the browser where you signed into Veloquid.</p></section></main>;
}
