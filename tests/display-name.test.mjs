import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {displayName}=loadTs('lib/ui/display-name.ts');
test('all-capitals names become title case for display only',()=>{
 assert.equal(displayName('HARLOW DISTRICT COUNCIL'),'Harlow District Council');
 assert.equal(displayName('DWP ESA'),'DWP ESA');
 assert.equal(displayName('TESCO STORES 3021'),'Tesco Stores 3021');
 assert.equal(displayName('BANK OF SCOTLAND'),'Bank of Scotland');
 assert.equal(displayName("SAINSBURY'S"),"Sainsbury's");
 assert.equal(displayName('M&S SIMPLY FOOD'),'M&S Simply Food');
 assert.equal(displayName('Costa Coffee'),'Costa Coffee');
 assert.equal(displayName('iCloud+'),'iCloud+');
 assert.equal(displayName(''),'');
});
