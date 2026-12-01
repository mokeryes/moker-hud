#!/usr/bin/env node
// moker-claude-hud —— Claude Code 版极简双轨彩虹进度条 statusline
import fs from 'node:fs';
import { renderHud } from '../lib/core.mjs';

let raw = '';
try { raw = fs.readFileSync(0, 'utf8'); } catch { process.exit(0); }
if (!raw.trim()) process.exit(0);

let d;
try { d = JSON.parse(raw); } catch { process.exit(0); }

// 额度是 Claude 账号的：用量历史单独记一份，不和别的宿主混在一起
process.stdout.write(renderHud({ usage_scope: 'claude', ...d }));
