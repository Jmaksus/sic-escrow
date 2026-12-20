import test from 'node:test';
import assert from 'node:assert/strict';
import { RunContext } from '@openai/agents-core';
import { startFixture } from './fixture.mjs';
import { createSicTools } from './tools.mjs';

async function setup(t, options) {
  const fixture = await startFixture(options);
  t.after(() => fixture.close());
  return fixture;
}
async function call(tool, input) {
  return JSON.parse(await tool.invoke(new RunContext(), JSON.stringify(input)));
}

test('only read tools are visible and only read RPC methods reach the fixture', async t => {
  const f = await setup(t);
  const tools = await createSicTools(f.config);
  assert.deepEqual(tools.map(x => x.name), ['sic_list_open', 'sic_read', 'sic_quote']);
  const [list, read, quote] = tools;
  const open = await call(list, {});
  assert.deepEqual(open.map(x => x.taskId), ['1']);
  assert.deepEqual(await call(read, { taskId: '1' }), open[0]);
  assert.equal((await call(read, { taskId: '2' })).status, 'Assigned');
  assert.equal((await call(read, { taskId: '3' })).openBeforeDeadline, false);
  assert.deepEqual(await call(quote, { amountUSDC: '25' }), {
    grossUSDC: '25.000000', feeUSDC: '0.125000', netUSDC: '24.875000',
  });
  assert.deepEqual([...new Set(f.calls)], ['eth_chainId', 'eth_call']);
});

test('retains the last micro-unit and handles the inclusive upper bound', async t => {
  const f = await setup(t);
  const [,,quote] = await createSicTools(f.config);
  for (const amountUSDC of ['0.000001','1.000001','25.000199','100']) {
    const out = await call(quote, { amountUSDC });
    const units = key => BigInt(out[key].replace('.', ''));
    assert.equal(units('netUSDC') + units('feeUSDC'), units('grossUSDC'));
    assert.equal(units('feeUSDC'), units('grossUSDC') / 200n);
  }
});

test('rejects malformed amounts before any contract read', async t => {
  const f = await setup(t);
  const [,,quote] = await createSicTools(f.config);
  const before = f.calls.length;
  for (const amountUSDC of [0.1, '0','-1','01',' 1','1.','1e1','0.0000001','100.000001','1000']) {
    await assert.rejects(call(quote, { amountUSDC }));
  }
  assert.equal(f.calls.length, before);
});

test('rejects invalid IDs before RPC and distinguishes missing tasks', async t => {
  const f = await setup(t);
  const [,read] = await createSicTools(f.config);
  const before = f.calls.length;
  for (const taskId of ['0','-1','01','1.0','1e3','0xff',String(2n ** 256n),1]) {
    await assert.rejects(call(read, { taskId }));
  }
  assert.equal(f.calls.length, before);
  await assert.rejects(call(read, { taskId: '4' }), /No such task/);
});

test('declines remote, malformed and credential-bearing endpoints', async () => {
  for (const rpcUrl of ['https://example.org:443','http://127.0.0.1:0','http://127.0.0.1:99999',
    'http://127.0.0.1:8545/path','http://127.0.0.1:8545@localhost:8545','http://[::1]:8545']) {
    await assert.rejects(createSicTools({ rpcUrl }), /loopback/);
  }
});

test('refuses a loopback provider advertising Base before any eth_call', async t => {
  const f = await setup(t, { chain: 8453 });
  await assert.rejects(createSicTools(f.config), /mainnet|31337|8453/i);
  assert.deepEqual(f.calls, ['eth_chainId']);
});

test('refuses an incompatible token', async t => {
  const f = await setup(t, { decimals: 18 });
  await assert.rejects(createSicTools(f.config), /six-decimal/);
});

test('refuses to present a quote that does not balance', async t => {
  const f = await setup(t, { badFee: true });
  const [,,quote] = await createSicTools(f.config);
  await assert.rejects(call(quote, { amountUSDC: '25' }), /Inconsistent fee/);
});
