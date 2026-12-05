import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {shouldSwipeBack}=loadTs('components/shell/use-edge-swipe-back.ts');
test('edge swipe goes back only from the left edge, mostly sideways, on inner pages',()=>{
 assert.equal(shouldSwipeBack({x:8,y:300},{x:120,y:320},'#accountdetail'),true);
 assert.equal(shouldSwipeBack({x:80,y:300},{x:220,y:300},'#accountdetail'),false,'not from the edge');
 assert.equal(shouldSwipeBack({x:8,y:300},{x:40,y:300},'#accountdetail'),false,'too short');
 assert.equal(shouldSwipeBack({x:8,y:300},{x:140,y:420},'#accountdetail'),false,'too vertical');
 assert.equal(shouldSwipeBack({x:8,y:300},{x:140,y:300},'#dashboard'),false,'main tabs never swipe back');
});
