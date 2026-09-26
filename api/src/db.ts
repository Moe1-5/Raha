import pg, { type PoolClient, type QueryResult, type QueryResultRow } from 'pg';
import { databaseUrl } from './config.js';

export const pool = new pg.Pool({ connectionString: databaseUrl(), max: 10 });

export async function transaction<T>(run: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await run(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export type Queryable = { query<R extends QueryResultRow = QueryResultRow>(sql: string, params?: unknown[]): Promise<QueryResult<R>> };
