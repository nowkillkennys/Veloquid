import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {parseTheme,themeClass,themeCookie,THEME_COOKIE}=loadTs('lib/ui/theme.ts');
test('parseTheme accepts known values only',()=>{
  assert.equal(parseTheme('dark'),'dark');
  assert.equal(parseTheme('light'),'light');
  assert.equal(parseTheme('system'),'system');
  assert.equal(parseTheme(undefined),'system');
  assert.equal(parseTheme('<script>'),'system');
});
test('themeClass and cookie',()=>{
  assert.equal(themeClass('system'),'');
  assert.equal(themeClass('dark'),'dark');
  assert.equal(THEME_COOKIE,'veloquid-theme');
  assert.match(themeCookie('light'),/^veloquid-theme=light; Path=\/; Max-Age=31536000; SameSite=Lax; Secure$/);
});
