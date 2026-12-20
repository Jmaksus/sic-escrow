import { tool } from '@openai/agents-core';
import { createSicReader, formatUnitsExact } from 'sic-escrow-mcp';
import { z } from 'zod';

const usdc = value => formatUnitsExact(value, 6);
const local = /^http:\/\/127\.0\.0\.1:([1-9]\d{0,4})$/;

export async function createSicTools({ rpcUrl, escrow, usdcAddress, now = () => Math.floor(Date.now() / 1000) }) {
  const port = local.exec(rpcUrl)?.[1];
  if (!port || Number(port) > 65535) throw new Error('Expected an IPv4 loopback RPC port');
  const reader = await createSicReader({ rpcUrl, escrow, usdc: usdcAddress });
  if (reader.chainId !== 31337) throw new Error('The preview requires chain 31337');
  if (await reader.decimals() !== 6) throw new Error('Expected a six-decimal mock token');

  const summarize = t => ({
    taskId: t.id.toString(),
    status: t.statusName,
    amountUSDC: usdc(t.amount),
    deadlineUnix: t.deadline.toString(),
    specHash: t.specHash,
    openBeforeDeadline: t.statusName === 'Open' && t.deadline > BigInt(now()),
  });

  const inspect = tool({
    name: 'sic_read',
    description: 'Read a task by decimal ID from the local SIC escrow.',
    parameters: z.object({ taskId: z.string() }).strict(),
    errorFunction: null,
    async execute({ taskId }) {
      if (!/^[1-9][0-9]{0,77}$/.test(taskId) || BigInt(taskId) >= 2n ** 256n) {
        throw new Error('Expected a positive uint256 in decimal');
      }
      const t = await reader.readTask(BigInt(taskId));
      if (t.status === 0) throw new Error('No such task');
      return JSON.stringify(summarize(t));
    },
  });
  const list = tool({
    name: 'sic_list_open',
    description: 'List unexpired open tasks on a small local test deployment.',
    parameters: z.object({}).strict(),
    errorFunction: null,
    async execute() {
      const tasks = await reader.listTasks();
      return JSON.stringify(tasks.map(summarize).filter(t => t.openBeforeDeadline));
    },
  });
  const quote = tool({
    name: 'sic_quote',
    description: 'Quote a new task using decimal USDC, never a floating-point input.',
    parameters: z.object({ amountUSDC: z.string() }).strict(),
    errorFunction: null,
    async execute({ amountUSDC }) {
      if (!/^(0|[1-9]\d{0,2})(?:\.\d{1,6})?$/.test(amountUSDC)) throw new Error('Invalid USDC amount');
      const [whole, fraction = ''] = amountUSDC.split('.');
      const amount = BigInt(whole) * 1000000n + BigInt(fraction.padEnd(6, '0'));
      if (amount === 0n || amount > 100000000n) throw new Error('Outside the preview range');
      const { fee, workerNet } = await reader.quoteFee(amount);
      if (fee + workerNet !== amount) throw new Error('Inconsistent fee quote');
      return JSON.stringify({ grossUSDC: usdc(amount), feeUSDC: usdc(fee), netUSDC: usdc(workerNet) });
    },
  });
  return [list, inspect, quote];
}
