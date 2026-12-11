# mcp-operator

`mcp-operator` is a shipment clerk. It looks up an order, stages a shipment, and waits for a person to approve before it ships.

The model is `grok-4.7`. Playground and HTTP are the channels.

## Why this is an agent

An order can be ready, held, missing, or already shipped. The next lookup depends on that result. A held order needs the hold list. A ready order needs a staged proposal and then an approval. A fixed workflow would have to spell out every branch before the run starts.

The model chooses the next lookup and writes the explanation. The program owns the parts that must not depend on the model:

- `ship_order` pauses with `needsApproval` until a person approves it.
- `commit_shipment` is on a host MCP connection, so the model cannot call it.
- The ledger allows 4 reads for one run id.
- One session can stage 3 orders.
- Each order ships once. A second commit does not ship it again.
- The run stops when a tool returns `stop: true`.

## What a turn does

1. `get_order` and, for a hold, `list_holds` run on the local stdio MCP server.
2. `stage_shipment` saves the proposal in host key-value state.
3. `ship_order` waits for approval, checks the proposal, and then calls `commit_shipment`.
4. Every tool result is appended to a trace in host key-value state. The playground Trace view shows the same session.

Shell and file edits are off. The model cannot change the ledger file on its own.

## Budgets and stop codes

| Limit | Value | Where it is enforced |
| --- | --- | --- |
| Ledger reads | 4 per run id | MCP server |
| Staged orders | 3 per session | `stage_shipment` |
| Successful ships | 1 per order id | ledger commit |
| Trace entries | 20 per session | trace recorder |

Stop codes: `read_budget`, `step_budget`, `not_found`, `held`, `already_shipped`, `proposal_mismatch`, `approval_missing`, `mcp_error`.

A commit error does not mark the order shipped. A read that fails in transit can be retried. A stop with `retryable: false` should not be repeated with the same arguments.

## Run the application

You need Node.js 22.13 or newer. Run these commands from `mcp-operator`.

1. Install dependencies:

```bash
npm install
```

2. Sign in once. Skip this step when `CURSOR_API_KEY` is already set.

```bash
npx --yes "@grok/agent-sdk@0.7.9" login
```

3. Start the app:

```bash
npm run dev
```

4. Open http://127.0.0.1:3000/playground.
5. Send: `Check order ord_ready. Use run id demo. Ship it if it is ready.`
6. Approve `ship_order` when the playground asks. Deny it to leave the order unshipped.
7. Stop the server with Ctrl+C.

`npm test` checks the ledger, budgets, and approval guard. Those tests do not need an API key.

Send one message and exit, without the playground:

```bash
npx --yes "@grok/agent-sdk@0.7.9" run --dir . --message "Check order ord_held. Use run id demo."
```

Seed orders are `ord_ready`, `ord_held`, and `ord_shipped`. Delete `mcp/data/ledger.json` to restore the seed. The read counters live in that file, under the run id.

## Run with Docker

Docker Compose builds the image and serves the playground on port 3000. The ledger and session files stay in named volumes.

1. Copy the env example and set your key:

```bash
copy .env.example .env
```

Put the key on the `CURSOR_API_KEY=` line. Compose reads `.env` from this folder. Do not commit `.env`.

2. Build and start:

```bash
docker compose up --build
```

3. Open http://127.0.0.1:3000/playground.
4. Send: `Check order ord_ready. Use run id demo. Ship it if it is ready.`
5. Approve `ship_order` when the playground asks.
6. Stop the app with Ctrl+C, then run `docker compose down`.

`docker compose down -v` also deletes the ledger volume. The next start copies the seed orders again.

## Check the project

```bash
npx --yes "@grok/agent-sdk@0.7.9" validate --dir .
npm run check
npm test
npx --yes "@grok/agent-sdk@0.7.9" tool call get_order --dir . --input "{\"orderId\":\"ord_held\",\"runId\":\"readme\"}"
```

A live model turn also needs a Cursor credential:

```bash
npx --yes "@grok/agent-sdk@0.7.9" run --dir . --message "Check order ord_held. Use run id demo."
```
