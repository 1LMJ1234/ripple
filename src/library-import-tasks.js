'use strict';
// Cancellation belongs to the initiating renderer, and does not undo its
// existing library. Completed results only publish while this task is current.
class LibraryImportTasks {
  constructor() { this.jobs = new Map(); this.sequence = 0; }
  key(sender, id) { return `${sender.id}:${String(id || '').slice(0, 160)}`; }
  async run(sender, options, execute) {
    const id = String(options?.operationId || `import-${++this.sequence}`).slice(0, 160);
    const key = this.key(sender, id);
    this.jobs.get(key)?.controller.abort();
    if (this.jobs.size >= 4 && !this.jobs.has(key)) throw new Error('导入任务过多，请先取消或等待当前导入');
    const controller = new AbortController(), onDestroyed = () => controller.abort();
    const job = { controller, id, sender };
    this.jobs.set(key, job); sender.once('destroyed', onDestroyed);
    const timer = setTimeout(() => controller.abort(), 10 * 60 * 1000); timer.unref?.();
    try {
      const result = await execute(controller.signal);
      return controller.signal.aborted || this.jobs.get(key) !== job ? [] : result;
    } catch (error) {
      if (controller.signal.aborted) return [];
      throw error;
    } finally {
      clearTimeout(timer); sender.removeListener('destroyed', onDestroyed);
      if (this.jobs.get(key) === job) this.jobs.delete(key);
    }
  }
  cancel(sender, id) {
    const job = this.jobs.get(this.key(sender, id));
    if (job) job.controller.abort();
    return { ok: true, canceled: Boolean(job) };
  }
  cancelAll() { for (const job of this.jobs.values()) job.controller.abort(); }
  get pending() { return this.jobs.size; }
}
module.exports = { LibraryImportTasks };
