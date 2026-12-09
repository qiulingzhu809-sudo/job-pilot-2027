import assert from 'node:assert/strict';
import {CORE_BUILD,verifyCore} from '../core-version.js';
import {runForm} from '../form-engine.js';
assert.throws(()=>verifyCore(undefined),/重新加载/);
assert.throws(()=>verifyCore({backgroundBuild:CORE_BUILD}),/重新加载/);
assert.throws(()=>verifyCore({backgroundBuild:'old',engineBuild:CORE_BUILD}),/重新加载/);
assert.throws(()=>verifyCore({backgroundBuild:CORE_BUILD,engineBuild:'old'}),/重新加载/);
// This probe must work without DOM globals: checking a build cannot fill a form.
verifyCore({backgroundBuild:CORE_BUILD,engineBuild:(await runForm({},{mode:'version'},{})).engineBuild});
console.log('PASS: reject missing/stale core builds; version probe does not access DOM');
