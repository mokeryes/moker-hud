#!/usr/bin/env node
// moker-agy-hud —— Antigravity CLI (agy) 版极简双轨彩虹进度条 statusline
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isZh, parseModelAndVendor, renderHud } from '../lib/core.mjs';

// 终端直接运行 `node moker-agy-hud.mjs`（或在 agy `!` 模式加 `--install` / 空 stdin 跑副本）时自动安装
const selfPath = fileURLToPath(import.meta.url);
const agyDir = path.join(os.homedir(), '.gemini', 'antigravity-cli');
const dstScript = path.join(agyDir, 'moker-agy-hud.mjs');
// 已安装的位置可能是指向本文件的链接，所以按真实路径比较，避免把链接当成另一份副本而覆盖掉
const realPath = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
const isInstalledCopy = realPath(selfPath) === realPath(dstScript);

let raw = '';
const explicitInstall = process.stdin.isTTY || process.argv.includes('--install');
if (!explicitInstall) {
  try { raw = fs.readFileSync(0, 'utf8'); } catch {}
}

if (explicitInstall || (!raw.trim() && !isInstalledCopy)) {
  const settingsPath = path.join(agyDir, 'settings.json');

  fs.mkdirSync(agyDir, { recursive: true });
  if (!isInstalledCopy) {
    try {
      const st = fs.lstatSync(dstScript);
      if (!st.isSymbolicLink()) fs.renameSync(dstScript, `${dstScript}.bak`);
      else fs.unlinkSync(dstScript);
    } catch {}
    fs.symlinkSync(selfPath, dstScript);
  }
  try { fs.chmodSync(selfPath, 0o755); } catch {}

  let cfg = {};
  try { cfg = JSON.parse(fs.readFileSync(settingsPath, 'utf8')); } catch {}
  cfg.statusLine = {
    type: 'command',
    command: `"${process.execPath}" "${dstScript}"`,
    enabled: true,
    padding: 0,
    stack_with_default: true,
  };
  fs.writeFileSync(settingsPath, JSON.stringify(cfg, null, 2) + '\n', 'utf8');
  console.log(`\x1b[32m✔ ${isZh() ? 'moker-agy-hud 已安装至:' : 'moker-agy-hud installed at:'}\x1b[0m`, dstScript);
  console.log(`\x1b[36m➜ ${isZh() ? '状态栏已更新（如未刷新可输入 /statusline 回车）！' : 'Status line updated (type /statusline and press Enter if it does not refresh).'}\x1b[0m`);
  process.exit(0);
}

if (!raw.trim()) process.exit(0);

let d;
try { d = JSON.parse(raw); } catch { process.exit(0); }

// agy 传入的 transcript_path 默认写的是 ~/.gemini/antigravity/brain/...，但 CLI 实际落盘在 ~/.gemini/antigravity-cli/brain/...
let tp = d.transcript_path;
if (tp && !fs.existsSync(tp)) tp = tp.replace('/.gemini/antigravity/', '/.gemini/antigravity-cli/');
if ((!tp || !fs.existsSync(tp)) && (d.conversation_id || d.session_id)) {
  tp = path.join(agyDir, 'brain', String(d.conversation_id || d.session_id), '.system_generated', 'logs', 'transcript.jsonl');
}
if (tp && tp !== d.transcript_path) d = { ...d, transcript_path: tp };

// agy 特有的输入字段差异：把 quota（按模型家族分桶，给剩余比例 remaining_fraction）归一化成 rate_limits
if (!d.rate_limits) {
  const qObj = d.quota || d.usage;
  if (qObj && typeof qObj === 'object' && !Array.isArray(qObj)) {
    const mInfo = parseModelAndVendor(d);
    const targetPrefix = mInfo.isGemini ? 'gemini' : '3p';
    const keys = Object.keys(qObj);
    let matchedKeys = keys.filter((k) => k.toLowerCase().startsWith(targetPrefix));
    if (matchedKeys.length === 0) matchedKeys = keys;

    const rl = {};
    for (const k of matchedKeys) {
      const v = qObj[k];
      if (!v || typeof v !== 'object' || v.disabled) continue;
      const usedPct = typeof v.used_percentage === 'number' ? v.used_percentage
        : typeof v.remaining_fraction === 'number' ? 100 - (v.remaining_fraction <= 1 ? v.remaining_fraction * 100 : v.remaining_fraction)
        : typeof v.remaining_percentage === 'number' ? 100 - v.remaining_percentage : null;
      if (usedPct == null || !Number.isFinite(usedPct)) continue;

      const slot = /weekly|7d|seven/i.test(k) ? 'seven_day' : 'five_hour';
      rl[slot] = {
        used_percentage: usedPct,
        resets_at: v.reset_time ?? v.resets_at,
        reset_in_seconds: v.reset_in_seconds,
        scope: `agy:${k}`, // 用量历史按额度桶分开记
      };
    }
    if (Object.keys(rl).length) d = { ...d, rate_limits: rl };
  }
}

process.stdout.write(renderHud({ usage_scope: 'agy', ...d }));
