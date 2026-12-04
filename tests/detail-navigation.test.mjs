import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {detailUrl,detailId}=loadTs('lib/ui/detail-url.ts');
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
// Ported from the removed legacy detail-navigation test: React detail screens read the UUID from the URL.
for(const [route,parameter] of [['accountdetail','account'],['transactiondetail','transaction'],['budgetdetail','budget']]){
  test(`${route}: the selection is written as a UUID, reloads from the URL and a new selection replaces a stale one`,()=>{
    const first=detailUrl(`http://local/accounts?view=desktop&${parameter}=${a}#${route}`,route,b);
    assert.equal(first.searchParams.get(parameter),b);assert.equal(first.searchParams.get('view'),'desktop');assert.equal(first.hash,'#'+route);
    assert.equal(detailId(first.search,route),b);
    assert.equal(detailId(detailUrl('http://local/accounts#accounts',route,a).search,route),a);
  });
  test(`${route}: absent or blank ids select nothing`,()=>{
    for(const s of ['','?view=phone',`?${parameter}=`,`?${parameter}=%20`])assert.equal(detailId(s,route),null,s);
  });
}
test('opening one kind of detail drops the other detail ids',()=>{
  const u=detailUrl(`http://local/accounts?view=phone&account=${a}&budget=${b}#accountdetail`,'transactiondetail',a);
  assert.equal(u.search,`?view=phone&transaction=${a}`);
});
test('an id for another route is never reused',()=>{assert.equal(detailId(`?account=${a}`,'transactiondetail'),null);assert.equal(detailId(`?budget=${a}`,'accountdetail'),null);});
