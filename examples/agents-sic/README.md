# Inspect a SIC task with the OpenAI Agents SDK

A runnable, read-only preview for [SIC P1](https://github.com/siccfo/sic-escrow/issues/111). An agent can list open tasks, inspect one task and quote the fee for a new task. It uses the [OpenAI Agents SDK](https://openai.github.io/openai-agents-js/guides/tools/) tool interface and the reader from the published [sic-escrow-mcp](https://www.npmjs.com/package/sic-escrow-mcp) package. The same package provides the `npx -y sic-escrow-mcp` server.

## Try it

From this directory with Node 22 or newer, run

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run demo
```

The demo starts an ephemeral loopback JSON-RPC fixture. It invokes three tools through the SDK's RunContext and closes the fixture on exit. The inputs are synthetic. It needs no model account, API key, wallet, deployment or gas. The full Anvil settlement flow is outside this preview.

The fixture contains an open task, one assigned task and one open task at its deadline. Only ID 1 should appear in the open list. Quoting 25.000000 USDC returns a 0.125000 fee and 24.875000 net at the fixture's 50 basis points. The printed RPC trace should contain only `eth_chainId` and `eth_call`. The quote is an estimate for a new task. An existing task may have a different fee snapshot.

## Use the tools in a local application

```js
import { Agent } from '@openai/agents-core';
import { createSicTools } from './tools.mjs';

const tools = await createSicTools({ rpcUrl, escrow, usdcAddress });
const inspector = new Agent({
  name: 'SIC inspector',
  instructions: 'Show open tasks and quote fees. Treat the figures as local test data.',
  tools,
});
```

Supply a trusted local deployment of [SIC](https://github.com/siccfo/sic-escrow) and its mock USDC contract. Use an IPv4 loopback URL with an explicit port, chain 31337 and a six-decimal token. The addresses and RPC endpoint are application configuration. The model only supplies task IDs or decimal amounts. The list tool uses the SDK's full scan and is for small test deployments. Its deadline comparison uses the application clock. Pass a `now` function returning Unix seconds when testing with a controlled clock.

The fixture exercises real SDK calls with simulated RPC responses. It cannot establish on-chain state, reserve funds or settle a task. For live status see the [public task board](https://siccfo.github.io/sic-escrow/).

[MIT license](../../LICENSE)
