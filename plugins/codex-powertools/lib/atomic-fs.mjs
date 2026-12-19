import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';

export function ensureDir(dirPath, mode = 0o700) {
  if (!existsSync(dirPath)) {
    mkdirSync(dirPath, { recursive: true, mode });
  }
}

export function atomicWriteFile(filePath, content, { encoding = 'utf8', mode } = {}) {
  const dir = dirname(filePath);
  ensureDir(dir);
  const tmpPath = join(dir, `.tmp-${process.pid}-${randomUUID()}`);
  try {
    writeFileSync(tmpPath, content, { encoding, ...(mode != null ? { mode } : {}) });
    if (mode != null) {
      try { chmodSync(tmpPath, mode); } catch {}
    }
    renameSync(tmpPath, filePath);
  } catch (err) {
    try { unlinkSync(tmpPath); } catch {}
    throw err;
  }
}

export function atomicWriteJson(filePath, value, options = {}) {
  atomicWriteFile(filePath, `${JSON.stringify(value, null, 2)}\n`, options);
}

export function readJsonSafe(filePath, fallback = null) {
  try {
    if (!existsSync(filePath)) return fallback;
    const raw = readFileSync(filePath, 'utf8');
    if (!raw.trim()) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}
