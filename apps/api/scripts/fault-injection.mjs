/**
 * Test-only preload (`node --import ./apps/api/scripts/fault-injection.mjs`) used by
 * test-cloud-integration.mjs to put the API's storage and database calls in the
 * states that are hard to reach otherwise: a held or failing rename of a staged
 * upload, a statement whose response is lost after the server applied it, an
 * unreachable database for a read, a failed commit, a failed S3 deletion.
 *
 * Faults are read on every call from the JSON file named by HOVOD_TEST_FAULTS_FILE,
 * so the test switches them while the API runs. Nothing is patched without it.
 *
 *   holdRename: { marker }       the first rename of a `.part` file writes `marker`, then waits until holdRename
 *                                is cleared or `marker` is removed (later renames pass while `marker` exists)
 *   failRename: true             rename of a `.part` file fails
 *   logoUpdate: 'lost'|'dropped' UPDATE of settings.logo_key: applied then reported lost, or reported lost without running
 *   logoRead: 'fail'             SELECT `logo_key` FROM settings fails as if the database were unreachable
 *   commit: 'lost'|'fail'        COMMIT applied then reported lost, or the connection dies before the commit
 *   s3Delete: 'fail'             DeleteObject fails
 */
import fs from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';

const file = process.env.HOVOD_TEST_FAULTS_FILE;

if (file) {
  const faults = () => {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; }
  };
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const connectionLost = () => Object.assign(new Error('Connection lost: The server closed the connection.'), {
    code: 'PROTOCOL_CONNECTION_LOST', fatal: true,
  });

  /* ── Filesystem: publication of a staged upload ── */
  const realRename = fs.promises.rename;
  fs.promises.rename = async function rename(from, to) {
    if (String(from).endsWith('.part')) {
      const held = faults().holdRename;
      if (held && !fs.existsSync(held.marker)) {
        fs.writeFileSync(held.marker, String(from));
        while (faults().holdRename && fs.existsSync(held.marker)) await sleep(20);
      }
      if (faults().failRename) throw Object.assign(new Error('EIO: injected rename failure'), { code: 'EIO' });
    }
    return realRename.call(this, from, to);
  };
  syncBuiltinESMExports();

  // Resolve the same driver and SDK instances the API loads
  const require = createRequire(new URL('../../../packages/db/package.json', import.meta.url));
  const apiRequire = createRequire(new URL('../package.json', import.meta.url));

  /* ── Database: lost responses, unreachable reads, failed commits ── */
  const { PromisePool, PromiseConnection } = require('mysql2/promise');
  const sqlOf = (q) => (typeof q === 'string' ? q : q?.sql ?? '').trim().toLowerCase();
  for (const proto of [PromisePool.prototype, PromiseConnection.prototype]) {
    const realQuery = proto.query;
    proto.query = async function query(q, params) {
      const s = sqlOf(q);
      const f = faults();
      if (f.logoUpdate && s.startsWith('update `settings` set `logo_key`')) {
        if (f.logoUpdate === 'lost') await realQuery.call(this, q, params);
        throw connectionLost();
      }
      if (f.logoRead && s.startsWith('select `logo_key` from `settings`')) throw connectionLost();
      if (f.commit && s === 'commit') {
        if (f.commit === 'lost') {
          await realQuery.call(this, q, params);
        } else {
          this.connection.destroy();
        }
        throw connectionLost();
      }
      return realQuery.call(this, q, params);
    };
  }

  /* ── S3: failed deletions ── */
  const { S3Client, DeleteObjectCommand } = apiRequire('@aws-sdk/client-s3');
  const realSend = S3Client.prototype.send;
  S3Client.prototype.send = function send(command, ...rest) {
    if (command instanceof DeleteObjectCommand && faults().s3Delete) {
      return Promise.reject(Object.assign(new Error('injected S3 deletion failure'), { name: 'InternalError' }));
    }
    return realSend.call(this, command, ...rest);
  };
}
