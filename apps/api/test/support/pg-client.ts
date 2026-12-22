import pg from 'pg';

/**
 * Runs `work` on one plain PostgreSQL connection to `url` and always closes it. `options` are server settings for the
 * session, e.g. `-c app.user_role=SYSTEM`.
 */
export async function withClient<T>(url: string, work: (client: pg.Client) => Promise<T>, options?: string): Promise<T> {
  const client = new pg.Client({ connectionString: url, ...(options === undefined ? {} : { options }) });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}
