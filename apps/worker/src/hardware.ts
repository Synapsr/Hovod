import { readFileSync } from 'node:fs';
import os from 'node:os';

export interface HardwareInfo {
  cpuCores: number;
  totalMemBytes: number;
  cpuSource: 'cgroup-v2' | 'os';
  memSource: 'cgroup-v2' | 'os';
}

function readCgroupFile(file: string): string | null {
  try {
    return readFileSync(file, 'utf-8').trim();
  } catch {
    return null;
  }
}

/**
 * CPU limit from cgroup v2 (`/sys/fs/cgroup/cpu.max` → "<quota> <period>" or
 * "max <period>"). Returns null when unlimited or unavailable.
 */
export function readCgroupCpuLimit(file = '/sys/fs/cgroup/cpu.max'): number | null {
  const raw = readCgroupFile(file);
  if (!raw) return null;
  const [quotaStr, periodStr] = raw.split(/\s+/);
  if (!quotaStr || quotaStr === 'max') return null;
  const quota = Number(quotaStr);
  const period = Number(periodStr) || 100_000;
  if (!Number.isFinite(quota) || quota <= 0) return null;
  return Math.max(1, Math.ceil(quota / period));
}

/**
 * Memory limit from cgroup v2 (`/sys/fs/cgroup/memory.max` → bytes or "max").
 * Returns null when unlimited or unavailable.
 */
export function readCgroupMemoryLimit(file = '/sys/fs/cgroup/memory.max'): number | null {
  const raw = readCgroupFile(file);
  if (!raw || raw === 'max') return null;
  const bytes = Number(raw);
  if (!Number.isFinite(bytes) || bytes <= 0) return null;
  return bytes;
}

/**
 * Detects the effective CPU and memory budget: cgroup v2 limits when the
 * process runs in a constrained container, otherwise the host values.
 */
export function detectHardware(): HardwareInfo {
  const hostCores = Math.max(1, os.cpus().length || 1);
  const hostMem = os.totalmem();

  const cgroupCpu = readCgroupCpuLimit();
  const cgroupMem = readCgroupMemoryLimit();

  const cpuCores = cgroupCpu !== null ? Math.min(cgroupCpu, hostCores) : hostCores;
  const totalMemBytes = cgroupMem !== null ? Math.min(cgroupMem, hostMem) : hostMem;

  return {
    cpuCores,
    totalMemBytes,
    cpuSource: cgroupCpu !== null ? 'cgroup-v2' : 'os',
    memSource: cgroupMem !== null ? 'cgroup-v2' : 'os',
  };
}

/**
 * Memory a concurrent transcode job needs at least. It holds a whole 1080p
 * video in H.264 and AV1 at once; larger ones are encoded in several passes
 * that each fit (see encoding/plan.ts).
 */
export const MEM_PER_JOB_GIB = 2.25;

/** Memory kept for the OS and the Node.js process itself. */
export const RESERVED_MEM_GIB = 1;

/** Threads a job makes full use of when others run beside it. */
export const IDEAL_THREADS_PER_JOB = 4;

export interface WorkerConfigOverrides {
  concurrency?: number;
  ffmpegThreads?: number;
  dbPoolSize?: number;
}

export interface WorkerConfig {
  concurrency: number;
  ffmpegThreads: number;
  dbPoolSize: number;
  /** Memory the encoders of one job may use together. */
  memoryBudgetMiB: number;
  cpuCores: number;
  totalMemGB: number;
}

/**
 * Concurrency, FFmpeg threads and DB pool size from the CPU / RAM budget:
 * as many jobs as both the memory budget and the CPU allow (at least one),
 * unless overridden.
 */
export function computeWorkerConfig(
  hardware: Pick<HardwareInfo, 'cpuCores' | 'totalMemBytes'>,
  overrides: WorkerConfigOverrides = {},
): WorkerConfig {
  const cpuCores = hardware.cpuCores;
  const totalMemGB = hardware.totalMemBytes / (1024 ** 3);
  const availableMemGB = Math.max(1, totalMemGB - RESERVED_MEM_GIB);
  const idealThreadsPerJob = Math.min(IDEAL_THREADS_PER_JOB, cpuCores);

  const memBasedConcurrency = Math.floor(availableMemGB / MEM_PER_JOB_GIB);
  const cpuBasedConcurrency = Math.floor(cpuCores / idealThreadsPerJob);

  const concurrency = overrides.concurrency
    ?? Math.max(1, Math.min(memBasedConcurrency, cpuBasedConcurrency));
  const ffmpegThreads = overrides.ffmpegThreads
    ?? Math.max(1, Math.floor(cpuCores / concurrency));
  const dbPoolSize = overrides.dbPoolSize
    ?? Math.max(5, concurrency * 2 + 2);

  const memoryBudgetMiB = Math.floor((availableMemGB / concurrency) * 1024);

  return { concurrency, ffmpegThreads, dbPoolSize, memoryBudgetMiB, cpuCores, totalMemGB };
}

/**
 * Threads for a job starting now. Its fixed share when the other slots are
 * busy, more when they are not: a single upload uses the whole machine.
 * `FFMPEG_THREADS` is always obeyed (`0` means every core).
 */
export function threadsForJob(
  config: Pick<WorkerConfig, 'cpuCores' | 'ffmpegThreads'>,
  runningJobs: number,
  override?: number,
): number {
  if (override !== undefined) return override > 0 ? override : config.cpuCores;
  return Math.max(config.ffmpegThreads, Math.floor(config.cpuCores / Math.max(1, runningJobs)));
}
