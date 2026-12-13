import type { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise';

/** Only pool a session once every lock it took has been released. */
export async function withNamedLock<T>(
  pool: Pool,
  name: string,
  timeout: number,
  busy: Error,
  run: (conn: PoolConnection, discard: () => void) => Promise<T>,
): Promise<T> {
  const conn = await pool.getConnection();
  let reusable = false;
  try {
    const [rows] = await conn.query<RowDataPacket[]>('SELECT GET_LOCK(?, ?) AS locked', [name, timeout]);
    reusable = true;
    if (Number(rows[0]?.locked) !== 1) throw busy;
    try {
      return await run(conn, () => { reusable = false; });
    } finally {
      if (reusable) {
        try {
          const [result] = await conn.query<RowDataPacket[]>('SELECT RELEASE_LOCK(?) AS released', [name]);
          reusable = Number(result[0]?.released) === 1;
        } catch {
          reusable = false;
        }
      }
    }
  } finally {
    if (reusable) conn.release();
    else conn.destroy();
  }
}
