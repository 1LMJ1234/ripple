'use strict';
const assert = require('node:assert/strict'), { EventEmitter } = require('node:events');
const { LibraryImportTasks } = require('../../../library-import-tasks');
const sender = id => Object.assign(new EventEmitter(), { id });
const abortable = signal => new Promise(resolve => {
  if (signal.aborted) resolve(['stale']);
  else signal.addEventListener('abort', () => resolve(['stale']), { once: true });
});
(async () => {
  const tasks = new LibraryImportTasks(), owner = sender(1), other = sender(2);
  const first = tasks.run(owner, { operationId: 'one' }, abortable);
  assert.equal(tasks.pending, 1); assert.equal(owner.listenerCount('destroyed'), 1);
  assert.equal(tasks.cancel(other, 'one').canceled, false); assert.equal(tasks.pending, 1);
  assert.equal(tasks.cancel(owner, 'one').canceled, true);
  assert.deepEqual(await first, []); assert.equal(tasks.pending, 0); assert.equal(owner.listenerCount('destroyed'), 0);
  const old = tasks.run(owner, { operationId: 'replace' }, abortable);
  assert.deepEqual(await tasks.run(owner, { operationId: 'replace' }, async () => ['current']), ['current']);
  assert.deepEqual(await old, []); assert.equal(tasks.pending, 0);
  const destroyed = tasks.run(owner, { operationId: 'destroy' }, abortable); owner.emit('destroyed');
  assert.deepEqual(await destroyed, []); assert.equal(owner.listenerCount('destroyed'), 0);
  const jobs = Array.from({ length: 4 }, (_, i) => tasks.run(owner, { operationId: String(i) }, abortable));
  await assert.rejects(tasks.run(other, { operationId: 'limit' }, abortable), /导入任务过多/);
  tasks.cancelAll(); assert.deepEqual(await Promise.all(jobs), [[], [], [], []]); assert.equal(tasks.pending, 0);
  await assert.rejects(tasks.run(owner, {}, async () => { throw new Error('read failed'); }), /read failed/);
  assert.equal(tasks.pending, 0); assert.equal(owner.listenerCount('destroyed'), 0);
  console.log('IMPORT_CANCEL_OK owner isolation / signal abort / stale rejection / destruction / task limit / listener release / error recovery');
})().catch(error => { console.error(error); process.exitCode = 1; });
