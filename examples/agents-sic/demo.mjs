import { RunContext } from '@openai/agents-core';
import { startFixture } from './fixture.mjs';
import { createSicTools } from './tools.mjs';

const fixture = await startFixture();
try {
  const [list, read, quote] = await createSicTools(fixture.config);
  const ctx = new RunContext();
  const invoke = async (fn, args) => JSON.parse(await fn.invoke(ctx, JSON.stringify(args)));
  const open = await invoke(list, {});
  const first = await invoke(read, { taskId: open[0].taskId });
  const estimate = await invoke(quote, { amountUSDC: first.amountUSDC });
  console.log('Local fixture | synthetic tasks | read only');
  console.log(JSON.stringify({ openIds: open.map(t => t.taskId), first, estimate, rpc: fixture.calls }, null, 2));
} finally {
  await fixture.close();
}
