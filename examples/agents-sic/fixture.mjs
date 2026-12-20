import { createServer } from 'node:http';
import { once } from 'node:events';
import { decodeFunctionData, encodeFunctionResult, erc20Abi, zeroAddress, zeroHash } from 'viem';
import { sicEscrowAbi } from 'sic-escrow-mcp';

const escrow = '0x' + '11'.repeat(20);
const usdcAddress = '0x' + '22'.repeat(20);
const now = 1800000000;
const task = (status, deadline) => ({
  poster: '0x' + '33'.repeat(20), worker: status === 2 ? '0x' + '44'.repeat(20) : zeroAddress,
  amount: 25000000n, postedAt: BigInt(now - 60), deadline: BigInt(deadline), submittedAt: 0n,
  status, feeBpsSnapshot: 50, specHash: '0x' + 'aa'.repeat(32), resultHash: zeroHash, disputeReasonHash: zeroHash,
});

// Only the RPC boundary is simulated. The npm reader still encodes and decodes each ABI call.
export async function startFixture({ chain = 31337, decimals = 6, badFee = false } = {}) {
  const tasks = new Map([[1n, task(1, now + 60)], [2n, task(2, now + 60)], [3n, task(1, now)]]);
  const calls = [];
  function reply({ method, params }) {
    calls.push(method);
    if (method === 'eth_chainId') return '0x' + chain.toString(16);
    if (method !== 'eth_call') throw new Error('Reads only');
    const { to, data } = params[0];
    const abi = to === escrow ? sicEscrowAbi : to === usdcAddress ? erc20Abi : null;
    if (!abi) throw new Error('Unknown address');
    const { functionName, args } = decodeFunctionData({ abi, data });
    let result;
    switch (functionName) {
      case 'decimals': result = decimals; break;
      case 'nextTaskId': result = 4n; break;
      case 'getTask': result = tasks.get(args[0]) ?? task(0, 0); break;
      case 'quoteFee': {
        const fee = args[0] * 50n / 10000n;
        result = [fee, args[0] - fee + (badFee ? 1n : 0n)];
        break;
      }
      default: throw new Error('No such fixture call');
    }
    return encodeFunctionResult({ abi, functionName, result });
  }
  const server = createServer(async (req, res) => {
    let id = null;
    res.setHeader('Content-Type', 'application/json');
    try {
      if (req.method !== 'POST' || req.url !== '/') throw new Error();
      let input = '';
      for await (const bytes of req) {
        input += bytes;
        if (input.length > 16384) throw new Error();
      }
      const rpc = JSON.parse(input);
      id = rpc.id;
      res.end(JSON.stringify({ jsonrpc: '2.0', id, result: reply(rpc) }));
    } catch {
      res.end(JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32600, message: 'Unsupported fixture request' } }));
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    config: { rpcUrl: 'http://127.0.0.1:' + server.address().port, escrow, usdcAddress, now: () => now },
    calls,
    async close() {
      const closed = once(server, 'close');
      server.close();
      server.closeAllConnections();
      await closed;
    },
  };
}
