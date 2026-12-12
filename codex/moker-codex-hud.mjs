#!/usr/bin/env node
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { renderCodex } from './render.mjs';

const uri = 'ui://moker-hud/footer';
const name = 'moker_hud';
const title = 'Moker HUD';
const versions = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const tool = {
  name, title,
  description: 'Render the Codex status line.',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  _meta: { 'openai/ui': { entrypoints: [{ type: 'statusline', resourceUri: uri }] } },
};
const resource = { uri, name: title, mimeType: 'application/json' };
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const failure = (code, message) => ({ error: { code, message } });
const invalidParams = failure(-32602, 'Invalid params');

async function renderText(params) {
  const snapshot = params._meta?.['com.openai/codex-statusline-state'] ?? {};
  const text = JSON.stringify(await renderCodex(snapshot));
  if (text === undefined) throw new Error('Missing UI tree');
  return text;
}

async function dispatch(method, params = {}) {
  if (!isObject(params)) return invalidParams;
  switch (method) {
    case 'initialize':
      return { result: {
        protocolVersion: versions.includes(params.protocolVersion) ? params.protocolVersion : versions[0],
        capabilities: { tools: {}, resources: {} },
        serverInfo: { name: 'moker-hud', version: '1.0.0' },
      } };
    case 'ping':
      return { result: {} };
    case 'tools/list':
      return { result: { tools: [tool] } };
    case 'resources/list':
      return { result: { resources: [resource] } };
    case 'resources/templates/list':
      return { result: { resourceTemplates: [] } };
    case 'resources/read': {
      if (typeof params.uri !== 'string') return invalidParams;
      if (params.uri !== uri) return failure(-32002, 'Resource not found');
      const text = await renderText(params);
      return { result: { contents: [{ uri, mimeType: resource.mimeType, text }] } };
    }
    case 'tools/call': {
      if (params.name !== name) return invalidParams;
      const args = params.arguments;
      if (args !== undefined && (!isObject(args) || Object.keys(args).length)) return invalidParams;
      const text = await renderText(params);
      return { result: { content: [{ type: 'text', text }] } };
    }
    default:
      return failure(-32601, 'Method not found');
  }
}

async function handleLine(line) {
  let request;
  try {
    request = JSON.parse(line);
  } catch {
    return { id: null, ...failure(-32700, 'Parse error') };
  }
  if (!isObject(request) || request.jsonrpc !== '2.0' || typeof request.method !== 'string'
    || ('id' in request && typeof request.id !== 'string' && !Number.isSafeInteger(request.id))) {
    return { id: null, ...failure(-32600, 'Invalid Request') };
  }
  if (!('id' in request)) return; // 通知不产生响应，也不触发渲染。
  const { id, method, params } = request;
  try {
    return { id, ...await dispatch(method, params) };
  } catch {
    // 异常消息可能包含快照中的隐私信息。
    return { id, ...failure(-32603, 'Internal error') };
  }
}

const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
for await (const line of lines) {
  if (!line.trim()) continue;
  const response = await handleLine(line);
  if (response && !process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...response }) + '\n')) {
    await once(process.stdout, 'drain');
  }
}
