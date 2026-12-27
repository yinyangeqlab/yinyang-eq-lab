// A player that is closed leaves nothing in memory: its dynamics worklet loses the input, is told to stop, really ends,
// and only then does the sound engine close.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { closeWithDynamics } from '../../../site/lib/close-dynamics.ts';

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const sent = [];
let Processor;
vm.runInNewContext(fs.readFileSync('public/dynamic-range-worklet.js', 'utf8'), {
  sampleRate: 48000,
  AudioWorkletProcessor: class { port = { postMessage: message => sent.push(message.type) }; },
  registerProcessor: (_name, value) => { Processor = value; },
});
const processor = new Processor(), input = new Float32Array(128).fill(.25), output = new Float32Array(128);
assert.equal(processor.process([[input]], [[output]]), true, 'It runs until it is told to stop.');
assert.equal(output[64], .25);
processor.port.onmessage({ data: { stop: true } });
assert.equal(processor.process([[]], [[output]]), false, 'Only false lets the browser drop the processor.');
assert.equal(processor.process([[]], [[output]]), false);
assert.deepEqual(sent.filter(type => type === 'stopped'), ['stopped'], 'It answers once.');

function player(answers) {
  const steps = [], context = { state: 'running', close() { steps.push('close'); this.state = 'closed'; } };
  const port = { onmessage: null, postMessage(message) { steps.push(message.stop ? 'stop' : 'other'); if (answers) queueMicrotask(() => { port.onmessage?.({ data: { type: 'dynamics' } }); steps.push('answer'); port.onmessage?.({ data: { type: 'stopped' } }); }); } };
  return { steps, context, input: { disconnect: () => steps.push('input off') }, node: { port, disconnect: () => steps.push('dynamics off') } };
}
const usual = player(true);
closeWithDynamics(usual.context, usual.input, usual.node);
await wait(400);
assert.deepEqual(usual.steps, ['input off', 'stop', 'answer', 'dynamics off', 'close'], 'In this order, and closed once.');

const silent = player(false);
closeWithDynamics(silent.context, silent.input, silent.node);
assert.ok(!silent.steps.includes('close'));
await wait(400);
assert.deepEqual(silent.steps, ['input off', 'stop', 'dynamics off', 'close'], 'A paused engine never answers and is closed all the same.');

const plain = player(false);
closeWithDynamics(plain.context);
closeWithDynamics(plain.context);
assert.deepEqual(plain.steps, ['close'], 'Without dynamics it closes at once, and never twice.');
console.log('Closing a player ends its dynamics worklet and then its sound engine.');
