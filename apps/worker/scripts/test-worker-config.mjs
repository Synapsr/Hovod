import assert from 'node:assert/strict';
import test from 'node:test';
import { computeWorkerConfig, MEM_PER_JOB_GIB } from '../dist/hardware.js';

const GIB = 1024 ** 3;
const host = (cpuCores, memGib) => ({ cpuCores, totalMemBytes: memGib * GIB });

/** Peak RAM measured for one 4K transcode job, in GiB (rounded up). */
const PEAK_4K_JOB_GIB = 2;

test('the per-job budget covers a 4K job', () => {
  assert.ok(MEM_PER_JOB_GIB >= PEAK_4K_JOB_GIB, `${MEM_PER_JOB_GIB} GiB per job is below a 4K peak`);
});

test('concurrent 4K jobs fit in memory on small, CPU-rich instances', () => {
  for (const [cores, memGib] of [[4, 4], [8, 4], [8, 6], [16, 8], [16, 12], [32, 16], [64, 24]]) {
    const { concurrency } = computeWorkerConfig(host(cores, memGib));
    const peak = 1 + concurrency * PEAK_4K_JOB_GIB;
    assert.ok(peak <= memGib, `${cores} cores / ${memGib} GiB runs ${concurrency} jobs: ${peak} GiB at peak`);
  }
  // Hosts the previous 1.5 GiB budget over-committed.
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
