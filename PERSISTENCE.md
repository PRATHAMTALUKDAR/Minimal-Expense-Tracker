# Persistent storage for Remote MCP

The Remote MCP endpoint (`/api/mcp`) stores prices in Upstash Redis when these
Vercel environment variables are set:

- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`

To enable persistent prices:

1. Create an Upstash Redis database and copy its REST URL and REST token.
2. In the Vercel project that serves this app, open **Settings → Environment Variables**.
3. Add both variables for the environments where the Remote MCP is deployed.
4. Redeploy the project so the API can read the new variables.
5. In Claude, use the deployed MCP connection and add a test price. Reload the
   website and confirm the entry remains. Delete the test entry manually when done.

The app stores the full list under the Redis key `ledger:expenses`. It does not
set a time to live, so entries remain until deleted through the app or MCP.
Redis eviction is disabled by default, so reaching the database size limit
rejects new writes instead of removing old entries. The page checks for changes
every 30 seconds to keep usage within the free database's command allowance.
Without these variables on Vercel, the API returns a storage configuration error
instead of accepting data into temporary storage.

For local development, entries are stored in `data/expenses.json`.
