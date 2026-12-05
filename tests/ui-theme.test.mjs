import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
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

test('dark token blocks (.dark and prefers-color-scheme) stay identical',()=>{
  const css=readFileSync('app/theme.css','utf8');
  const decls=b=>b.split(';').map(x=>x.trim().replace(/\s+/g,' ')).filter(Boolean).sort();
  const cls=css.match(/\n\.dark \{([^}]*)\}/)[1];
  const media=css.match(/:root:not\(\.light\) \{([^}]*)\}/)[1];
  assert.ok(decls(cls).length>10);
  assert.deepEqual(decls(media),decls(cls));
});

test('layout breakpoints in theme.css match lib/ui/layout.ts',()=>{
  const css=readFileSync('app/theme.css','utf8');
  const {BREAKPOINTS,PANE_QUERY}=loadTs('lib/ui/layout.ts');
  assert.equal(css.match(/--breakpoint-duo:\s*(\d+)px/)[1],String(BREAKPOINTS.duo));
  assert.equal(css.match(/--breakpoint-pane:\s*(\d+)px/)[1],String(BREAKPOINTS.pane));
  assert.equal(PANE_QUERY,'(min-width: 900px)');
});
