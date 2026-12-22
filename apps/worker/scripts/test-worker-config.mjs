import assert from 'node:assert/strict';
import test from 'node:test';
import { computeWorkerConfig, threadsForJob } from '../dist/hardware.js';

const GIB = 1024 ** 3;
const host = (cpuCores, memGib) => ({ cpuCores, totalMemBytes: memGib * GIB });

test('the memory given to the encoders of every job fits in the machine', () => {
  for (const [cores, memGib] of [[2, 4], [4, 4], [8, 4], [8, 16], [16, 8], [32, 64], [64, 24]]) {
    const { concurrency, memoryBudgetMiB } = computeWorkerConfig(host(cores, memGib));
    assert.ok(memoryBudgetMiB >= 2.25 * 1024, `${cores} cores / ${memGib} GiB: ${memoryBudgetMiB} MiB per job`);
    assert.ok(concurrency * (memoryBudgetMiB / 1024) <= memGib - 1 + 1e-9, `${cores} cores / ${memGib} GiB`);
  }
  // Below the usual budget, what is left: the videos are encoded in more passes.
  assert.equal(computeWorkerConfig(host(2, 2)).memoryBudgetMiB, 1024);
});

test('a job alone uses the whole machine, jobs side by side share it', () => {
  const config = computeWorkerConfig(host(16, 32));
  assert.equal(config.concurrency, 4);
  assert.deepEqual([1, 2, 3, 4, 8].map((running) => threadsForJob(config, running)), [16, 8, 5, 4, 4]);
  assert.equal(threadsForJob(config, 1, 3), 3, 'FFMPEG_THREADS is obeyed');
  assert.equal(threadsForJob(config, 4, 0), 16, '0 means every core');
});

test('concurrent jobs fit in memory on small, CPU-rich instances', () => {
  for (const [cores, memGib] of [[4, 4], [8, 4], [8, 6], [16, 8], [16, 12], [32, 16], [64, 24]]) {
    const { concurrency } = computeWorkerConfig(host(cores, memGib));
    const peak = 1 + concurrency * 2;
    assert.ok(peak <= memGib, `${cores} cores / ${memGib} GiB runs ${concurrency} jobs: ${peak} GiB at peak`);
  }
  assert.equal(computeWorkerConfig(host(8, 4)).concurrency, 1);
  assert.equal(computeWorkerConfig(host(16, 8)).concurrency, 3);
});

test('large hosts keep their CPU-bound throughput', () => {
  const cases = [
    // cores, GiB, jobs, threads, pool
    [2, 4, 1, 2, 5],
    [4, 8, 1, 4, 5],
    [8, 16, 2, 4, 6],
    [16, 32, 4, 4, 10],
    [32, 64, 8, 4, 18],
    [64, 128, 16, 4, 34],
  ];
  for (const [cores, memGib, jobs, threads, pool] of cases) {
    const config = computeWorkerConfig(host(cores, memGib));
    assert.deepEqual(
      { concurrency: config.concurrency, ffmpegThreads: config.ffmpegThreads, dbPoolSize: config.dbPoolSize },
      { concurrency: jobs, ffmpegThreads: threads, dbPoolSize: pool },
      `${cores} cores / ${memGib} GiB`,
    );
  }
});

test('always at least one job, even below the budget', () => {
  assert.equal(computeWorkerConfig(host(1, 1)).concurrency, 1);
  assert.equal(computeWorkerConfig(host(4, 2)).concurrency, 1);
  assert.equal(computeWorkerConfig(host(1, 1)).ffmpegThreads, 1);
});

test('overrides win, and FFMPEG_THREADS=0 is kept', () => {
  const config = computeWorkerConfig(host(8, 4), { concurrency: 3, ffmpegThreads: 0, dbPoolSize: 7 });
  assert.equal(config.concurrency, 3);
  assert.equal(config.ffmpegThreads, 0);
  assert.equal(config.dbPoolSize, 7);
  assert.equal(computeWorkerConfig(host(16, 32), { concurrency: 2 }).ffmpegThreads, 8, 'threads follow the overridden concurrency');
});
