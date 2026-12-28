#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
科技新闻总结视频生成管线（具身智能人形机器人知识平台）—— 动画版

把一条新闻总结对象（与 js/news-summaries.js 里同一形状）做成 720p 动画解说视频：
  标题场景 → 每条大事件一个场景（文字逐行显现 + 与事件相关的动画）→ 结尾场景。
不是静态幻灯片：背景粒子持续漂移，场景之间有滑动淡入转场，
每条事件右侧面板有相关动画（数字滚动 / 柱状图 / 智能体网络 / 盾牌 / 锁 /
机器人 / 轨道 / 关键词 / 立方体 / 价格牌 / 机构建筑 / 声波 / 文档扫描）。

渲染方式：生成一个自包含 HTML 页面（1280x720 canvas），所有运动都是时间的
纯函数 window.renderAt(t)；用无头 Chrome（CPU canvas，--disable-gpu）逐帧
确定性捕获 JPEG（24fps），再用 ffmpeg 与旁白合成。不要去掉 --disable-gpu：
这台机器上 SwiftShader GPU canvas 读回慢约 9 倍（实测 148ms/帧 vs 17ms/帧）。

用法（在 public-site 仓库根目录，与旧版完全一致）：
  python3 scripts/make-summary-video.py --input summary.json \
      --output assets/videos/summary-weekly-ai-20261227.mp4 \
      --poster assets/covers/summary-weekly-ai-20261227-poster.png

输入 JSON = 一条总结对象，字段：
  id, period('weekly'|'monthly'), category('AI 大模型'|'具身智能'),
  title, dateRange('2026-12-21 ~ 2026-12-27'), published, intro,
  events: [{headline, detail, source, date, narration?, anim?}],
  text, closing?, introNarration?, video, videoLen
旁白取词顺序：introNarration（缺省：标题 + 日期范围 + intro）；
每条事件 narration（缺省：headline + detail）；closing（缺省一句套话）。
narration 里数字要写成读出来的样子（如“七千五百四十亿”“十二分之一”）。
旁白逐段合成（平台解说音色，中文，速度 90），场景时长 = 旁白 + 停顿 + 转场。

events[].anim（可选）：事件相关动画提示，{type, ...参数}。类型与参数：
  counter {value, suffix, label, decimals?}      大数字滚动（如 754B 总参数）
  bars    {items:[{label,value,display}], label} 柱状图生长（成本 1/12、市值增长）
  network {label, density?, escape?}             智能体网络（escape=一个节点逃出圈外）
  shield  {label}                                安全盾牌（描边+对勾+扫描）
  lock    {label}                                密码锁（锁梁合上+扫描）
  robot   {label, pose:'wave'|'walk'|'duck', booths?} 机器人（挥手/行走/鸭子机器人）
  orbit   {label}                                轨道卫星（Voyager、航天器）
  chips   {items:[...], label?}                  关键词标签逐个弹出
  cube    {label}                                旋转线框立方体（3D 建模）
  tag     {text, label}                          摆动的价格牌（收费/定价）
  columns {label}                                机构建筑（联邦机构/监管）
  wave    {label}                                声波（语音模型）
  doc     {label}                                文档扫描（文档转换）
anim 缺省时自动推断：标题里有突出数字（如 754B、25 万亿美元）→ counter；
否则具身智能 → robot 行走，AI 大模型 → network。
动画里的数字与标签必须来自事件原文，不许编造。

输出：MP4（H.264 + AAC, 1280x720, faststart）+ 可选海报 PNG（标题场景一帧）。
stdout 打印一行 JSON：{output, poster, durationSec, videoLen, sizeBytes, segments}，
把 videoLen 填回 js/news-summaries.js 对应条目即可。

依赖：/opt/hatch/bin/tts（旁白）、node + /opt/meta-chromium/chrome（逐帧捕获）、
ffmpeg/ffprobe、Noto Sans CJK 字体（页面用 fontconfig 解析 "Noto Sans CJK SC"）。
"""
import argparse
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time

TTS = "/opt/hatch/bin/tts"
CHROME = "/opt/meta-chromium/chrome"
VOICE = "avocado_v2:MAI_03_zh_cn_033d776d"  # 平台解说音色
PLATFORM = "具身智能人形机器人知识平台"
TRANSITION = 0.6  # 场景转场秒数


def period_label(s):
    return "每月大事件" if s.get("period") == "monthly" else "每周大事件"


def spoken_date_range(dr):
    m = re.match(r"(\d{4})-(\d{2})-(\d{2})\s*~\s*(\d{4})-(\d{2})-(\d{2})", dr or "")
    if not m:
        return dr or ""
    y1, mo1, d1, y2, mo2, d2 = (int(x) for x in m.groups())
    if y1 == y2 and mo1 == mo2:
        return f"{y1}年{mo1}月{d1}日到{d2}日"
    if y1 == y2:
        return f"{y1}年{mo1}月{d1}日到{mo2}月{d2}日"
    return f"{y1}年{mo1}月{d1}日到{y2}年{mo2}月{d2}日"


def narration_segments(s):
    """返回 [(kind, event_index_or_None, narration_text), ...]"""
    title_narr = s.get("introNarration") or (
        f"{s['category']}，{period_label(s)}。{spoken_date_range(s['dateRange'])}。{s['intro']}")
    segs = [("title", None, title_narr)]
    for i, ev in enumerate(s["events"]):
        narr = ev.get("narration") or f"{ev['headline']}。{ev['detail']}"
        segs.append(("event", i, narr))
    segs.append(("closing", None, s.get("closing") or "以上就是本期总结。"))
    return segs


def run(cmd, stdin=None):
    r = subprocess.run(cmd, input=stdin, capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(f"command failed: {' '.join(cmd[:6])}...\n{r.stdout}\n{r.stderr}")
    return r.stdout


def probe_duration(path):
    out = run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
               "-of", "csv=p=0", path])
    return float(out.strip())


# ---------------------------------------------------------------------------
# 动画页面模板：1280x720 canvas，所有运动是时间的纯函数 renderAt(t)。
# 静态层（背景/顶栏/面板框）与文字行预渲染成 sprite，逐帧只合成动态部分，
# 保证 CPU canvas 下逐帧捕获足够快（实测约 17ms/帧）。
# ---------------------------------------------------------------------------
PAGE_TEMPLATE = r"""<!doctype html>
<meta charset="utf-8">
<body style="margin:0;background:#04070f;overflow:hidden">
<canvas id="c" width="1280" height="720"></canvas>
<script>
"use strict";
const DATA = /*__DATA__*/null;
const W = 1280, H = 720;
const cv = document.getElementById('c');
const ctx = cv.getContext('2d');
const INK = '#eaf2f8', INK_SOFT = '#c7d6e2', INK_FAINT = '#7e96a8';
const CYAN = '#22d3ee', GOLD = '#d6b25e';
const FONT = '"Noto Sans CJK SC", sans-serif';
const PANEL = {x: 822, y: 150, w: 368, h: 430};
PANEL.cx = PANEL.x + PANEL.w / 2;

const clamp01 = t => Math.max(0, Math.min(1, t));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOut = t => 1 - Math.pow(1 - t, 3);
const easeInOut = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const easeOutBack = t => { const s = 1.70158; return 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2); };
const rev = (lt, start, dur) => easeOut(clamp01((lt - start) / dur));
const fract = t => t - Math.floor(t);
function mulberry(seed) {
  return function () {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function rrp(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }

// 文字 sprite：预渲染一行字，逐帧 drawImage（带 alpha/位移做显现动画）
function textSprite(text, font, color) {
  const meas = mkCanvas(8, 8).getContext('2d');
  meas.font = font;
  const pad = 10;
  const w = Math.ceil(meas.measureText(text).width) + pad * 2;
  const size = parseInt(font.match(/(\d+)px/)[1], 10);
  const h = Math.ceil(size * 1.5) + pad * 2;
  const c = mkCanvas(Math.max(2, w), h);
  const x = c.getContext('2d');
  x.font = font; x.fillStyle = color; x.textBaseline = 'middle';
  x.fillText(text, pad, h / 2 + 1);
  return {c, w, h, pad, textW: w - pad * 2};
}
// 按像素宽度折行：中文逐字，西文/数字串（如 GPT-6.2、754B）不拆，标点不落行首
function wrapText(text, font, maxW) {
  const meas = mkCanvas(8, 8).getContext('2d');
  meas.font = font;
  const tokens = text.match(/[A-Za-z0-9][A-Za-z0-9._\-]*|\s+|./gs) || [];
  const lines = []; let cur = '';
  for (const tok of tokens) {
    if (tok === '\n') { lines.push(cur.trimEnd()); cur = ''; continue; }
    if (meas.measureText(cur + tok).width <= maxW || !cur.trim()) {
      cur += tok;
    } else if (tok.trim() && [...tok].every(ch => '，。、；：！？）】」』%'.includes(ch))) {
      cur += tok; lines.push(cur.trimEnd()); cur = '';
    } else {
      lines.push(cur.trimEnd()); cur = tok.trimStart();
    }
  }
  if (cur.trim()) lines.push(cur.trimEnd());
  return lines;
}
function lineSprites(text, font, color, maxW) {
  return wrapText(text, font, maxW).map(ln => textSprite(ln, font, color));
}

// ---- 背景：静态层 + 光晕 sprite + 粒子（位置是全局时间的函数，转场时无缝）----
const bgStatic = (() => {
  const c = mkCanvas(W, H), b = c.getContext('2d');
  const g = b.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#04070f'); g.addColorStop(1, '#0b1d33');
  b.fillStyle = g; b.fillRect(0, 0, W, H);
  b.strokeStyle = 'rgba(120,180,220,0.055)'; b.lineWidth = 1;
  for (let x = 80; x < W; x += 80) { b.beginPath(); b.moveTo(x + .5, 0); b.lineTo(x + .5, H); b.stroke(); }
  for (let y = 80; y < H; y += 80) { b.beginPath(); b.moveTo(0, y + .5); b.lineTo(W, y + .5); b.stroke(); }
  // 金色四角括号（与课程封面同一语言）
  b.strokeStyle = GOLD; b.lineWidth = 3;
  const m = 28, arm = 38;
  for (const [cx, cy, sx, sy] of [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]]) {
    b.beginPath(); b.moveTo(cx + sx * arm, cy); b.lineTo(cx, cy); b.lineTo(cx, cy + sy * arm); b.stroke();
  }
  return c;
})();
const glowSprite = (() => {
  const c = mkCanvas(640, 640), g = c.getContext('2d');
  const rg = g.createRadialGradient(320, 320, 0, 320, 320, 320);
  rg.addColorStop(0, 'rgba(34,211,238,0.15)'); rg.addColorStop(1, 'rgba(34,211,238,0)');
  g.fillStyle = rg; g.fillRect(0, 0, 640, 640);
  return c;
})();
const particles = (() => {
  const rnd = mulberry(1234);
  return Array.from({length: 80}, () => ({
    x: rnd() * W, y: rnd() * H, vx: (rnd() - .5) * 12, vy: -5 - rnd() * 14,
    r: .8 + rnd() * 2, ph: rnd() * 6.28
  }));
})();
function drawBackdrop(c, gt) {
  c.drawImage(bgStatic, 0, 0);
  c.drawImage(glowSprite, 790 + Math.sin(gt * .25) * 55, -250 + Math.cos(gt * .19) * 30);
  c.drawImage(glowSprite, -320 + Math.cos(gt * .17) * 40, 380 + Math.sin(gt * .21) * 36);
  for (const p of particles) {
    const x = ((p.x + p.vx * gt) % W + W) % W;
    const y = ((p.y + p.vy * gt) % H + H) % H;
    c.fillStyle = 'rgba(160,220,245,' + (.18 + .5 * Math.abs(Math.sin(gt * 1.2 + p.ph))) + ')';
    c.beginPath(); c.arc(x, y, p.r, 0, 6.29); c.fill();
  }
}
// 标题/结尾的旋转虚线环
function drawRings(c, cx, cy, gt, alpha) {
  c.save();
  c.globalAlpha = alpha;
  c.strokeStyle = 'rgba(34,211,238,0.35)'; c.lineWidth = 1.6;
  c.setLineDash([4, 11]); c.lineDashOffset = -gt * 16;
  c.beginPath(); c.arc(cx, cy, 262, 0, 6.29); c.stroke();
  c.strokeStyle = 'rgba(214,178,94,0.30)';
  c.setLineDash([2, 15]); c.lineDashOffset = gt * 11;
  c.beginPath(); c.arc(cx, cy, 322, 0, 6.29); c.stroke();
  c.setLineDash([]);
  for (let k = 0; k < 3; k++) {
    const a = gt * .3 + k * 2.094;
    c.fillStyle = k === 0 ? GOLD : CYAN;
    c.beginPath(); c.arc(cx + Math.cos(a) * 262, cy + Math.sin(a) * 262, 4, 0, 6.29); c.fill();
  }
  c.restore();
}
function captionSprite(label) {
  return label ? textSprite(label, '400 22px ' + FONT, INK_SOFT) : null;
}
function drawCaption(c, sprite, lt) {
  if (!sprite) return;
  c.globalAlpha = rev(lt, 0.85, 0.7);
  c.drawImage(sprite.c, PANEL.cx - sprite.w / 2, 548 - sprite.h / 2);
  c.globalAlpha = 1;
}
const buildP = (lt, dur) => easeOut(clamp01((lt - 0.45) / Math.min(2.4, Math.max(1.2, dur * 0.3))));

// ================= 事件相关动画（右侧面板）=================
const VIS = {
  counter(c, lt, dur, a) {
    const bp = buildP(lt, dur), cx = PANEL.cx, cy = 336, R = 104;
    c.strokeStyle = 'rgba(94,140,175,0.30)'; c.lineWidth = 6;
    c.beginPath(); c.arc(cx, cy, R, 0, 6.29); c.stroke();
    c.strokeStyle = GOLD; c.lineCap = 'round';
    c.beginPath(); c.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + 6.283 * bp); c.stroke();
    c.lineCap = 'butt';
    for (let k = 0; k < 4; k++) {
      const ang = k * Math.PI / 2;
      c.fillStyle = 'rgba(126,150,168,0.8)';
      c.beginPath(); c.arc(cx + Math.cos(ang) * (R + 16), cy + Math.sin(ang) * (R + 16), 3, 0, 6.29); c.fill();
    }
    const dec = a.decimals || 0;
    let v = (a.value || 0) * bp;
    let num = dec ? v.toFixed(dec) : String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    const suffix = a.suffix || '';
    let size = 88;
    c.font = '700 ' + size + 'px ' + FONT;
    const numW = c.measureText(num).width;
    c.font = '700 38px ' + FONT;
    const sufW = suffix ? c.measureText(suffix).width + 8 : 0;
    const scale = Math.min(1, 310 / (numW + sufW)) * (bp >= 1 ? 1 + 0.012 * Math.sin(lt * 2.2) : 1);
    c.save(); c.translate(cx, cy); c.scale(scale, scale);
    c.globalAlpha = rev(lt, 0.45, 0.5);
    c.textBaseline = 'middle';
    c.font = '700 ' + size + 'px ' + FONT; c.fillStyle = INK;
    c.fillText(num, -(numW + sufW) / 2, 2);
    if (suffix) {
      c.font = '700 38px ' + FONT; c.fillStyle = GOLD;
      c.fillText(suffix, -(numW + sufW) / 2 + numW + 8, 16);
    }
    c.restore(); c.globalAlpha = 1;
  },

  bars(c, lt, dur, a) {
    const items = a.items || [];
    const maxV = Math.max(...items.map(i => i.value), 0.0001);
    const x0 = PANEL.x + 24, trackW = PANEL.w - 48, blockH = 68;
    const top = 345 - items.length * blockH / 2;
    items.forEach((it, i) => {
      const y = top + i * blockH;
      const p = easeOut(clamp01((lt - 0.5 - i * 0.35) / 1.1));
      c.globalAlpha = rev(lt, 0.45 + i * 0.35, 0.5);
      c.font = '400 22px ' + FONT; c.fillStyle = INK_SOFT; c.textBaseline = 'middle';
      c.fillText(it.label, x0, y + 12);
      c.font = '700 25px ' + FONT; c.fillStyle = INK;
      const dw = c.measureText(it.display).width;
      c.fillText(it.display, x0 + trackW - dw, y + 12);
      c.globalAlpha = 1;
      c.fillStyle = 'rgba(50,75,95,0.85)';
      c.beginPath(); c.roundRect(x0, y + 30, trackW, 24, 12); c.fill();
      const w = Math.max(16, it.value / maxV * trackW) * p;
      if (w > 4) {
        c.fillStyle = i === items.length - 1 ? GOLD : CYAN;
        c.beginPath(); c.roundRect(x0, y + 30, w, 24, 12); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.85)';
        c.beginPath(); c.arc(x0 + w - 4, y + 42, 3.5, 0, 6.29); c.fill();
      }
    });
  },

  network(c, lt, dur, a, seed) {
    const rnd = mulberry(seed * 7919 + 13);
    const n = a.density || 15;
    const cx = PANEL.cx, cy = 345;
    const nodes = [];
    for (let i = 0; i < n; i++) {
      let x, y;
      if (a.escape) {
        const ang = rnd() * 6.283, rad = Math.sqrt(rnd()) * 96;
        x = cx + Math.cos(ang) * rad; y = cy + Math.sin(ang) * rad * 0.92;
      } else {
        x = PANEL.x + 34 + rnd() * (PANEL.w - 68);
        y = 188 + rnd() * 314;
      }
      nodes.push({x, y, ph: rnd() * 6.28, hub: i % 5 === 0});
    }
    const edges = [];
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const d = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y);
      if (d < 178) edges.push([i, j, d]);
    }
    const bp = buildP(lt, dur);
    if (a.escape) {
      const gap = 0.55 * bp;
      c.strokeStyle = 'rgba(214,178,94,0.55)'; c.lineWidth = 2;
      c.setLineDash([7, 8]); c.lineDashOffset = -lt * 9;
      c.beginPath(); c.arc(cx, cy, 118, -0.6 + gap / 2, -0.6 - gap / 2 + 6.283); c.stroke();
      c.setLineDash([]);
    }
    c.strokeStyle = CYAN; c.lineWidth = 1.2;
    for (const [i, j, d] of edges) {
      c.globalAlpha = bp * 0.42 * (1 - d / 178);
      c.beginPath(); c.moveTo(nodes[i].x, nodes[i].y); c.lineTo(nodes[j].x, nodes[j].y); c.stroke();
    }
    c.globalAlpha = 1;
    if (edges.length) {
      for (let k = 0; k < 7; k++) {
        const e = edges[(k * 5 + 2) % edges.length];
        const ph = fract(lt * 0.22 + k * 0.31);
        const x = lerp(nodes[e[0]].x, nodes[e[1]].x, ph);
        const y = lerp(nodes[e[0]].y, nodes[e[1]].y, ph);
        c.globalAlpha = Math.sin(ph * Math.PI) * bp;
        c.fillStyle = GOLD;
        c.beginPath(); c.arc(x, y, 3.2, 0, 6.29); c.fill();
      }
      c.globalAlpha = 1;
    }
    nodes.forEach((nd, i) => {
      const p = rev(lt, 0.45 + i * 0.05, 0.5);
      const r = (nd.hub ? 6.5 : 4.5) * p * (1 + 0.18 * Math.sin(lt * 2.1 + nd.ph));
      c.fillStyle = nd.hub ? GOLD : CYAN;
      c.beginPath(); c.arc(nd.x, nd.y, Math.max(0.1, r), 0, 6.29); c.fill();
    });
    if (a.escape) {
      const p = easeInOut(clamp01((lt - 0.9) / Math.min(2.6, Math.max(1.4, dur * 0.32))));
      const sx = cx + 26, sy = cy - 18;
      const ex = cx + Math.cos(-0.6) * 176, ey = cy + Math.sin(-0.6) * 176;
      const x = lerp(sx, ex, p), y = lerp(sy, ey, p) - Math.sin(p * Math.PI) * 22;
      c.strokeStyle = 'rgba(214,178,94,0.65)'; c.lineWidth = 2;
      c.setLineDash([4, 6]);
      c.beginPath(); c.moveTo(sx, sy); c.quadraticCurveTo((sx + x) / 2, Math.min(sy, y) - 26, x, y); c.stroke();
      c.setLineDash([]);
      c.fillStyle = GOLD;
      c.beginPath(); c.arc(x, y, 7.5, 0, 6.29); c.fill();
      c.strokeStyle = 'rgba(214,178,94,' + (0.55 * (1 - fract(lt * 0.8))) + ')';
      c.beginPath(); c.arc(x, y, 10 + fract(lt * 0.8) * 16, 0, 6.29); c.stroke();
    }
  },

  shield(c, lt, dur, a) {
    const bp = buildP(lt, dur), cx = PANEL.cx, cy = 338, w = 192, h = 238;
    const path = (s) => {
      const ww = w * s, hh = h * s;
      c.beginPath();
      c.moveTo(cx, cy - hh / 2);
      c.bezierCurveTo(cx + ww * 0.30, cy - hh / 2 + 16 * s, cx + ww / 2, cy - hh / 2 + 20 * s, cx + ww / 2, cy - hh / 2 + 34 * s);
      c.bezierCurveTo(cx + ww / 2, cy + hh * 0.18, cx + ww * 0.34, cy + hh * 0.36, cx, cy + hh / 2);
      c.bezierCurveTo(cx - ww * 0.34, cy + hh * 0.36, cx - ww / 2, cy + hh * 0.18, cx - ww / 2, cy - hh / 2 + 34 * s);
      c.bezierCurveTo(cx - ww / 2, cy - hh / 2 + 20 * s, cx - ww * 0.30, cy - hh / 2 + 16 * s, cx, cy - hh / 2);
      c.closePath();
    };
    c.globalAlpha = 0.5 * (1 - fract(lt * 0.45));
    c.strokeStyle = 'rgba(34,211,238,0.5)'; c.lineWidth = 2;
    c.beginPath(); c.arc(cx, cy, 128 + fract(lt * 0.45) * 34, 0, 6.29); c.stroke();
    c.globalAlpha = 1;
    path(1);
    c.fillStyle = 'rgba(34,211,238,' + (0.10 * bp) + ')'; c.fill();
    c.save(); path(1); c.clip();
    if (bp > 0.55) {
      const sy = cy - h / 2 + fract(lt * 0.26) * h;
      c.globalAlpha = clamp01((bp - 0.55) / 0.45);
      c.fillStyle = 'rgba(34,211,238,0.10)'; c.fillRect(cx - w / 2, sy - 15, w, 30);
      c.fillStyle = 'rgba(34,211,238,0.55)'; c.fillRect(cx - w / 2, sy - 1, w, 2);
      c.globalAlpha = 1;
    }
    c.restore();
    path(1);
    c.strokeStyle = CYAN; c.lineWidth = 4; c.lineJoin = 'round';
    c.setLineDash([780, 780]); c.lineDashOffset = (1 - bp) * 780;
    c.stroke(); c.setLineDash([]);
    path(0.78);
    c.strokeStyle = 'rgba(214,178,94,' + (0.55 * bp) + ')'; c.lineWidth = 2; c.stroke();
    const cp = rev(lt, 1.55, 0.7);
    if (cp > 0) {
      c.strokeStyle = GOLD; c.lineWidth = 10; c.lineCap = 'round'; c.lineJoin = 'round';
      c.setLineDash([160, 160]); c.lineDashOffset = (1 - cp) * 160;
      c.beginPath();
      c.moveTo(cx - 44, cy + 4); c.lineTo(cx - 15, cy + 34); c.lineTo(cx + 50, cy - 38);
      c.stroke(); c.setLineDash([]); c.lineCap = 'butt';
    }
  },

  lock(c, lt, dur, a) {
    const cx = PANEL.cx;
    const bp = rev(lt, 0.45, 0.6);
    const bodyY = 336, bodyW = 168, bodyH = 130;
    // 锁梁：从打开旋转到合上
    const close = easeInOut(clamp01((lt - 0.95) / 0.9));
    c.save();
    c.globalAlpha = bp;
    c.translate(cx - 54, bodyY + 6);
    c.rotate((1 - close) * -0.68);
    c.strokeStyle = '#9fc6e2'; c.lineWidth = 14; c.lineCap = 'round';
    c.beginPath();
    c.moveTo(0, 0); c.lineTo(0, -38);
    c.arc(54, -38, 54, Math.PI, 0);
    c.lineTo(108, 0);
    c.stroke();
    c.restore();
    c.lineCap = 'butt';
    // 锁体
    c.save();
    c.globalAlpha = bp;
    c.translate(0, (1 - bp) * 22);
    c.fillStyle = '#16324f';
    c.beginPath(); c.roundRect(cx - bodyW / 2, bodyY, bodyW, bodyH, 18); c.fill();
    c.strokeStyle = 'rgba(94,140,175,0.65)'; c.lineWidth = 2;
    c.beginPath(); c.roundRect(cx - bodyW / 2, bodyY, bodyW, bodyH, 18); c.stroke();
    c.save();
    c.beginPath(); c.roundRect(cx - bodyW / 2, bodyY, bodyW, bodyH, 18); c.clip();
    const sy = bodyY + fract(lt * 0.3) * bodyH;
    c.fillStyle = 'rgba(34,211,238,0.10)'; c.fillRect(cx - bodyW / 2, sy - 13, bodyW, 26);
    c.fillStyle = 'rgba(34,211,238,0.5)'; c.fillRect(cx - bodyW / 2, sy - 1, bodyW, 2);
    c.restore();
    c.globalAlpha = bp * rev(lt, 1.25, 0.5);
    c.fillStyle = GOLD;
    c.beginPath(); c.arc(cx, bodyY + 54, 15, 0, 6.29); c.fill();
    c.beginPath();
    c.moveTo(cx - 8, bodyY + 62); c.lineTo(cx + 8, bodyY + 62);
    c.lineTo(cx + 12, bodyY + 98); c.lineTo(cx - 12, bodyY + 98);
    c.closePath(); c.fill();
    c.restore();
    c.globalAlpha = 1;
    // 合上瞬间的脉冲圈
    const q = clamp01((lt - 1.85) / 0.7);
    if (q > 0 && q < 1) {
      c.strokeStyle = 'rgba(214,178,94,' + (0.6 * (1 - q)) + ')'; c.lineWidth = 2.5;
      c.beginPath(); c.arc(cx + 54, bodyY + 6, 8 + q * 32, 0, 6.29); c.stroke();
    }
  },

  robot(c, lt, dur, a) {
    const cx = PANEL.cx, groundY = 514;
    const bp = rev(lt, 0.45, 0.8);
    const rise = (1 - bp) * 38;
    c.save();
    c.globalAlpha = bp;
    if (a.booths) {
      const bpp = rev(lt, 0.5, 0.9);
      for (const bx of [PANEL.x + 26, PANEL.x + PANEL.w - 112]) {
        c.globalAlpha = bp * bpp;
        c.fillStyle = 'rgba(22,50,79,0.55)';
        c.beginPath(); c.roundRect(bx, 316, 86, 198, 10); c.fill();
        c.strokeStyle = 'rgba(94,140,175,0.4)'; c.lineWidth = 1.5;
        c.beginPath(); c.roundRect(bx, 316, 86, 198, 10); c.stroke();
        c.fillStyle = GOLD;
        c.fillRect(bx, 316, 86, 7);
        c.fillStyle = 'rgba(160,220,245,0.5)';
        c.beginPath(); c.arc(bx + 43, 366, 5, 0, 6.29); c.fill();
      }
      c.globalAlpha = bp;
    }
    // 地面
    c.strokeStyle = 'rgba(94,140,175,0.45)'; c.lineWidth = 2;
    c.setLineDash([10, 12]);
    c.lineDashOffset = (a.pose === 'walk' || a.pose === 'duck') ? -lt * 95 : 0;
    c.beginPath(); c.moveTo(PANEL.x + 30, groundY + 4); c.lineTo(PANEL.x + PANEL.w - 30, groundY + 4); c.stroke();
    c.setLineDash([]);
    const blink = fract(lt / 3.4) < 0.035 ? 0.12 : 1;
    const bodyFill = '#1d3f5e', bodyStroke = 'rgba(140,190,225,0.55)';
    if (a.pose === 'duck') {
      const bob = Math.abs(Math.sin(lt * 7)) * 5;
      c.fillStyle = 'rgba(0,0,0,0.35)';
      c.beginPath(); c.ellipse(cx, groundY + 2, 76, 11, 0, 0, 6.29); c.fill();
      c.save();
      c.translate(cx, groundY - 44 + rise);
      c.rotate(Math.sin(lt * 7) * 0.055);
      // 脚
      c.fillStyle = GOLD;
      for (const s of [-1, 1]) {
        const fy = Math.max(0, Math.sin(lt * 7 + (s > 0 ? Math.PI : 0))) * -9;
        c.beginPath(); c.roundRect(s * 26 - 17, 34 + fy, 36, 11, 5); c.fill();
      }
      // 身体
      c.fillStyle = bodyFill; c.strokeStyle = bodyStroke; c.lineWidth = 2;
      c.beginPath(); c.ellipse(0, -52 - bob, 76, 58, 0, 0, 6.29); c.fill(); c.stroke();
      c.fillStyle = 'rgba(199,214,226,0.20)';
      c.beginPath(); c.ellipse(10, -38 - bob, 46, 36, 0, 0, 6.29); c.fill();
      // 翅膀
      c.save();
      c.translate(-16, -66 - bob); c.rotate(-0.35 + Math.sin(lt * 7) * 0.22);
      c.fillStyle = '#26506f'; c.strokeStyle = bodyStroke;
      c.beginPath(); c.ellipse(0, 0, 40, 20, 0.5, 0, 6.29); c.fill(); c.stroke();
      c.restore();
      // 头 + 喙
      c.fillStyle = '#26506f'; c.strokeStyle = bodyStroke;
      c.beginPath(); c.arc(46, -138 - bob, 41, 0, 6.29); c.fill(); c.stroke();
      c.fillStyle = GOLD;
      c.beginPath();
      c.moveTo(78, -140 - bob); c.quadraticCurveTo(112, -132 - bob, 80, -120 - bob);
      c.quadraticCurveTo(72, -130 - bob, 78, -140 - bob);
      c.fill();
      c.fillStyle = CYAN;
      c.beginPath(); c.ellipse(56, -146 - bob, 5.5, 5.5 * blink, 0, 0, 6.29); c.fill();
      // 天线
      c.strokeStyle = '#9fc6e2'; c.lineWidth = 3.5; c.lineCap = 'round';
      c.beginPath(); c.moveTo(38, -176 - bob); c.lineTo(32, -198 - bob); c.stroke();
      c.lineCap = 'butt';
      c.fillStyle = GOLD;
      c.globalAlpha = bp * (0.55 + 0.45 * Math.sin(lt * 4));
      c.beginPath(); c.arc(32, -202 - bob, 6, 0, 6.29); c.fill();
      c.globalAlpha = bp;
      c.restore();
      c.restore();
      return;
    }
    // 人形机器人（wave / walk）
    const walking = a.pose === 'walk';
    const bob = walking ? Math.abs(Math.sin(lt * 5.4)) * 5 : Math.sin(lt * 1.8) * 3;
    const hipY = 408 - bob + rise, shoulderY = 324 - bob + rise, headCY = 254 - bob + rise;
    c.fillStyle = 'rgba(0,0,0,0.35)';
    c.beginPath(); c.ellipse(cx, groundY + 2, 80, 11, 0, 0, 6.29); c.fill();
    const limb = (x, y, ang, len, wdt, color) => {
      const ex = x + Math.sin(ang) * len, ey = y + Math.cos(ang) * len;
      c.strokeStyle = color; c.lineWidth = wdt; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x, y); c.lineTo(ex, ey); c.stroke();
      c.lineCap = 'butt';
      return [ex, ey];
    };
    const legPhase = lt * 5.4;
    for (const s of [-1, 1]) {
      const hipX = cx + s * 26;
      let thigh = s * 0.07, shin = s * 0.07;
      if (walking) {
        const ph = legPhase + (s > 0 ? Math.PI : 0);
        thigh = Math.sin(ph) * 0.58;
        shin = thigh - Math.max(0, Math.sin(ph - 0.7)) * 0.85;
      }
      const knee = limb(hipX, hipY, thigh, 52, 17, '#26506f');
      const foot = limb(knee[0], knee[1], shin, 50, 14, '#1d3f5e');
      c.fillStyle = bodyStroke;
      c.beginPath(); c.arc(knee[0], knee[1], 8, 0, 6.29); c.fill();
      c.fillStyle = '#2c587e';
      c.beginPath(); c.roundRect(foot[0] - 13, foot[1] - 4, 34, 11, 5); c.fill();
    }
    // 躯干
    c.fillStyle = bodyFill; c.strokeStyle = bodyStroke; c.lineWidth = 2;
    c.beginPath(); c.roundRect(cx - 57, 300 - bob + rise, 114, 108, 20); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(214,178,94,0.7)'; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(cx - 57, 392 - bob + rise); c.lineTo(cx + 57, 392 - bob + rise); c.stroke();
    const chestPulse = 0.65 + 0.35 * Math.sin(lt * 3.2);
    c.fillStyle = 'rgba(34,211,238,' + chestPulse + ')';
    c.beginPath(); c.arc(cx, 346 - bob + rise, 13, 0, 6.29); c.fill();
    c.strokeStyle = GOLD; c.lineWidth = 2.5;
    c.beginPath(); c.arc(cx, 346 - bob + rise, 19, 0, 6.29); c.stroke();
    // 手臂
    for (const s of [-1, 1]) {
      const shX = cx + s * 63;
      let upper, fore;
      if (a.pose === 'wave' && s > 0) {
        upper = -2.42; fore = -2.42 + Math.sin(lt * 6.2) * 0.48;
      } else if (walking) {
        const ph = legPhase + (s > 0 ? 0 : Math.PI);
        upper = Math.sin(ph) * 0.52; fore = upper - 0.35;
      } else {
        upper = s * 0.16 + Math.sin(lt * 1.8) * 0.05; fore = upper - s * 0.22;
      }
      const elbow = limb(shX, shoulderY, upper, 52, 15, '#26506f');
      const hand = limb(elbow[0], elbow[1], fore, 48, 12, '#1d3f5e');
      c.fillStyle = bodyStroke;
      c.beginPath(); c.arc(shX, shoulderY, 10, 0, 6.29); c.fill();
      c.beginPath(); c.arc(elbow[0], elbow[1], 7.5, 0, 6.29); c.fill();
      c.fillStyle = GOLD;
      c.beginPath(); c.arc(hand[0], hand[1], 8, 0, 6.29); c.fill();
    }
    // 头
    c.strokeStyle = '#9fc6e2'; c.lineWidth = 4; c.lineCap = 'round';
    c.beginPath(); c.moveTo(cx, headCY - 40); c.lineTo(cx, headCY - 64); c.stroke();
    c.lineCap = 'butt';
    c.fillStyle = GOLD;
    c.globalAlpha = bp * (0.55 + 0.45 * Math.sin(lt * 4));
    c.beginPath(); c.arc(cx, headCY - 69, 6.5, 0, 6.29); c.fill();
    c.globalAlpha = bp;
    c.fillStyle = '#26506f'; c.strokeStyle = bodyStroke; c.lineWidth = 2;
    c.beginPath(); c.roundRect(cx - 49, headCY - 41, 98, 82, 23); c.fill(); c.stroke();
    c.fillStyle = '#0a1626';
    c.beginPath(); c.roundRect(cx - 38, headCY - 24, 76, 44, 16); c.fill();
    c.fillStyle = CYAN;
    for (const s of [-1, 1]) {
      c.beginPath(); c.ellipse(cx + s * 19, headCY - 3, 6, 6 * blink, 0, 0, 6.29); c.fill();
    }
    c.strokeStyle = 'rgba(34,211,238,0.75)'; c.lineWidth = 3; c.lineCap = 'round';
    c.beginPath(); c.arc(cx, headCY + 6, 13, 0.35, Math.PI - 0.35); c.stroke();
    c.lineCap = 'butt';
    c.restore();
  },

  orbit(c, lt, dur, a, seed) {
    const cx = PANEL.cx, cy = 348;
    const rnd = mulberry(seed * 3313 + 7);
    for (let i = 0; i < 46; i++) {
      const x = PANEL.x + 18 + rnd() * (PANEL.w - 36);
      const y = 172 + rnd() * 348;
      const ph = rnd() * 6.28;
      c.globalAlpha = (0.25 + 0.6 * Math.abs(Math.sin(lt * 1.6 + ph))) * rev(lt, 0.4, 0.8);
      c.fillStyle = '#cfe9f7';
      c.beginPath(); c.arc(x, y, 1.6, 0, 6.29); c.fill();
    }
    c.globalAlpha = 1;
    const rot = -0.32, rx = 152, ry = 60;
    const pos = (th) => {
      const ex = Math.cos(th) * rx, ey = Math.sin(th) * ry;
      return [cx + ex * Math.cos(rot) - ey * Math.sin(rot),
              cy + ex * Math.sin(rot) + ey * Math.cos(rot)];
    };
    // 轨道
    c.save();
    c.translate(cx, cy); c.rotate(rot);
    c.strokeStyle = 'rgba(34,211,238,' + (0.55 * rev(lt, 0.45, 1)) + ')';
    c.lineWidth = 1.8; c.setLineDash([6, 7]); c.lineDashOffset = -lt * 16;
    c.beginPath(); c.ellipse(0, 0, rx, ry, 0, 0, 6.29); c.stroke();
    c.setLineDash([]);
    // 行星环（后半）
    c.strokeStyle = 'rgba(214,178,94,' + (0.45 * rev(lt, 0.35, 0.7)) + ')'; c.lineWidth = 3;
    c.beginPath(); c.ellipse(0, 0, 80, 21, 0, Math.PI, 6.29); c.stroke();
    c.restore();
    // 行星
    const pp = easeOutBack(rev(lt, 0.4, 0.8));
    c.save(); c.translate(cx, cy); c.scale(Math.max(0.01, pp), Math.max(0.01, pp));
    const pg = c.createRadialGradient(-16, -18, 6, 0, 0, 48);
    pg.addColorStop(0, '#7dd3fc'); pg.addColorStop(0.55, '#2b7fb8'); pg.addColorStop(1, '#123f63');
    c.fillStyle = pg;
    c.beginPath(); c.arc(0, 0, 45, 0, 6.29); c.fill();
    c.strokeStyle = 'rgba(160,220,245,0.35)'; c.lineWidth = 1.6;
    c.beginPath(); c.ellipse(0, 6, 45, 13, 0, 0.25, Math.PI - 0.25); c.stroke();
    c.beginPath(); c.ellipse(0, -12, 40, 11, 0, 0.4, Math.PI - 0.4); c.stroke();
    c.restore();
    // 行星环（前半）
    c.save();
    c.translate(cx, cy); c.rotate(rot);
    c.strokeStyle = 'rgba(214,178,94,' + (0.8 * rev(lt, 0.35, 0.7)) + ')'; c.lineWidth = 3;
    c.beginPath(); c.ellipse(0, 0, 80, 21, 0, 0, Math.PI); c.stroke();
    c.restore();
    // 卫星 + 尾迹
    const th = -0.8 + lt * 0.52;
    const satAlpha = rev(lt, 0.9, 0.6);
    for (let k = 5; k >= 1; k--) {
      const p = pos(th - k * 0.085);
      c.globalAlpha = satAlpha * (1 - k / 6) * 0.55;
      c.fillStyle = CYAN;
      c.beginPath(); c.arc(p[0], p[1], 3.6 - k * 0.42, 0, 6.29); c.fill();
    }
    c.globalAlpha = satAlpha;
    const sp = pos(th), sp2 = pos(th + 0.03);
    const ang = Math.atan2(sp2[1] - sp[1], sp2[0] - sp[0]);
    const depth = 0.82 + 0.3 * Math.sin(th);
    c.save();
    c.translate(sp[0], sp[1]); c.rotate(ang); c.scale(depth, depth);
    c.fillStyle = '#1d4ed8'; c.strokeStyle = 'rgba(125,211,252,0.8)'; c.lineWidth = 1.2;
    c.beginPath(); c.roundRect(-46, -7, 32, 14, 3); c.fill(); c.stroke();
    c.beginPath(); c.roundRect(14, -7, 32, 14, 3); c.fill(); c.stroke();
    c.fillStyle = '#dbeafe'; c.strokeStyle = 'rgba(94,140,175,0.8)';
    c.beginPath(); c.roundRect(-15, -10, 30, 20, 5); c.fill(); c.stroke();
    c.fillStyle = GOLD;
    c.globalAlpha = satAlpha * (0.4 + 0.6 * Math.abs(Math.sin(lt * 4.5)));
    c.beginPath(); c.arc(0, -13, 3.4, 0, 6.29); c.fill();
    c.restore();
    c.globalAlpha = 1;
  },

  chips(c, lt, dur, a) {
    const items = a.items || [];
    c.font = '700 25px ' + FONT;
    const widths = items.map(s => c.measureText(s).width + 42);
    const rows = []; let row = [], rowW = 0;
    items.forEach((s, i) => {
      const w = widths[i];
      if (row.length && rowW + 14 + w > 324) { rows.push(row); row = []; rowW = 0; }
      row.push(i); rowW += (row.length > 1 ? 14 : 0) + w;
    });
    if (row.length) rows.push(row);
    const rowH = 62, totalH = rows.length * rowH - 16;
    const top = 345 - totalH / 2;
    const centers = [];
    rows.forEach((r, ri) => {
      const wsum = r.reduce((s, i) => s + widths[i], 0) + (r.length - 1) * 14;
      let x = PANEL.cx - wsum / 2;
      const y = top + ri * rowH + 23;
      r.forEach(i => { centers[i] = [x + widths[i] / 2, y]; x += widths[i] + 14; });
    });
    const bp = buildP(lt, dur);
    c.strokeStyle = 'rgba(34,211,238,0.20)'; c.lineWidth = 1.4;
    for (let i = 0; i + 1 < centers.length; i++) {
      c.globalAlpha = bp;
      c.beginPath(); c.moveTo(centers[i][0], centers[i][1]);
      c.lineTo(centers[i + 1][0], centers[i + 1][1]); c.stroke();
    }
    c.globalAlpha = 1;
    items.forEach((s, i) => {
      const p = clamp01((lt - 0.5 - i * 0.22) / 0.55);
      if (p <= 0) return;
      const sc = easeOutBack(p);
      const [ccx, ccy] = centers[i];
      const fy = Math.sin(lt * 1.6 + i * 1.3) * 3;
      c.save();
      c.translate(ccx, ccy + fy); c.scale(sc, sc);
      c.globalAlpha = clamp01(p * 1.6);
      c.fillStyle = 'rgba(22,50,79,0.92)';
      c.beginPath(); c.roundRect(-widths[i] / 2, -23, widths[i], 46, 23); c.fill();
      c.strokeStyle = i === items.length - 1 ? GOLD : 'rgba(34,211,238,0.6)';
      c.lineWidth = 1.8;
      c.beginPath(); c.roundRect(-widths[i] / 2, -23, widths[i], 46, 23); c.stroke();
      c.font = '700 25px ' + FONT; c.fillStyle = INK;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(s, 0, 1);
      c.restore();
    });
    c.globalAlpha = 1; c.textAlign = 'left';
  },

  cube(c, lt, dur, a) {
    const cx = PANEL.cx, cy = 340;
    const bp = easeOutBack(rev(lt, 0.45, 0.85));
    const S = 84 * Math.max(0.01, bp);
    const rotY = lt * 0.55, rotX = 0.52 + Math.sin(lt * 0.4) * 0.16;
    const verts = [];
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) verts.push([x, y, z]);
    const proj = verts.map(([x, y, z]) => {
      const x1 = x * Math.cos(rotY) + z * Math.sin(rotY);
      const z1 = -x * Math.sin(rotY) + z * Math.cos(rotY);
      const y2 = y * Math.cos(rotX) - z1 * Math.sin(rotX);
      const z2 = y * Math.sin(rotX) + z1 * Math.cos(rotX);
      return [cx + x1 * S * 0.72, cy + y2 * S * 0.72, z2];
    });
    const faces = [[0,1,3,2],[4,5,7,6],[0,1,5,4],[2,3,7,6],[0,2,6,4],[1,3,7,5]];
    const sorted = faces.map(f => [f, f.reduce((s, i) => s + proj[i][2], 0) / 4])
      .sort((p, q) => p[1] - q[1]);
    for (const [f, z] of sorted.slice(3)) {
      c.fillStyle = 'rgba(34,211,238,' + (0.05 + 0.05 * (z + 1.7) / 3.4) + ')';
      c.beginPath();
      f.forEach((vi, k) => k ? c.lineTo(proj[vi][0], proj[vi][1]) : c.moveTo(proj[vi][0], proj[vi][1]));
      c.closePath(); c.fill();
    }
    const edges = [[0,1],[2,3],[4,5],[6,7],[0,2],[1,3],[4,6],[5,7],[0,4],[1,5],[2,6],[3,7]];
    c.strokeStyle = 'rgba(34,211,238,0.9)'; c.lineWidth = 2.2; c.lineJoin = 'round';
    for (const [i, j] of edges) {
      c.beginPath(); c.moveTo(proj[i][0], proj[i][1]); c.lineTo(proj[j][0], proj[j][1]); c.stroke();
    }
    proj.forEach((p, i) => {
      c.fillStyle = i % 2 ? GOLD : CYAN;
      c.beginPath(); c.arc(p[0], p[1], 3.6, 0, 6.29); c.fill();
    });
    c.strokeStyle = 'rgba(126,150,168,0.5)'; c.lineWidth = 1.4;
    c.setLineDash([3, 6]);
    c.beginPath(); c.moveTo(cx, cy + S * 0.95); c.lineTo(cx, 476); c.stroke();
    c.setLineDash([]);
    c.fillStyle = 'rgba(0,0,0,0.32)';
    c.beginPath(); c.ellipse(cx, 482, 72, 10, 0, 0, 6.29); c.fill();
    // 四角取景框
    c.strokeStyle = 'rgba(214,178,94,0.55)'; c.lineWidth = 2.4;
    const fx = 128, fy = 128, arm = 22;
    for (const [sx, sy] of [[-1,-1],[1,-1],[-1,1],[1,1]]) {
      c.beginPath();
      c.moveTo(cx + sx * fx - sx * arm, cy + sy * fy);
      c.lineTo(cx + sx * fx, cy + sy * fy);
      c.lineTo(cx + sx * fx, cy + sy * fy - sy * arm);
      c.stroke();
    }
  },

  tag(c, lt, dur, a) {
    // 锚点左移，使牌身（宽 240）整体落在面板内居中
    const cx = PANEL.cx - 112, anchorY = 196;
    const bp = rev(lt, 0.45, 0.7);
    const ang = Math.sin(lt * 1.7) * 0.115 * (0.45 + 0.55 * Math.exp(-lt * 0.22));
    const stringLen = 96;
    const holeX = cx + Math.sin(ang) * stringLen;
    const holeY = anchorY + Math.cos(ang) * stringLen + (1 - bp) * -34;
    c.globalAlpha = bp;
    c.strokeStyle = 'rgba(214,178,94,0.35)'; c.lineWidth = 1.4;
    c.setLineDash([3, 7]);
    c.beginPath(); c.arc(cx, anchorY, stringLen, Math.PI / 2 - 0.16, Math.PI / 2 + 0.16); c.stroke();
    c.setLineDash([]);
    c.strokeStyle = '#9fc6e2'; c.lineWidth = 2.4;
    c.beginPath(); c.moveTo(cx, anchorY); c.lineTo(holeX, holeY); c.stroke();
    c.fillStyle = GOLD;
    c.beginPath(); c.arc(cx, anchorY, 5.5, 0, 6.29); c.fill();
    c.save();
    c.translate(holeX, holeY); c.rotate(ang * 0.92);
    // 牌身：左端尖角，孔在尖角处
    c.fillStyle = '#14304d'; c.strokeStyle = GOLD; c.lineWidth = 2.6; c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(0, 0); c.lineTo(40, -60); c.lineTo(226, -60);
    c.quadraticCurveTo(240, -60, 240, -44); c.lineTo(240, 44);
    c.quadraticCurveTo(240, 60, 226, 60); c.lineTo(40, 60);
    c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#0b1d33'; c.strokeStyle = GOLD; c.lineWidth = 2.2;
    c.beginPath(); c.arc(17, 0, 9, 0, 6.29); c.fill(); c.stroke();
    c.font = '700 37px ' + FONT; c.fillStyle = INK;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(a.text || '', 140, -8);
    const lw = 118 * buildP(lt, dur);
    c.fillStyle = GOLD;
    c.beginPath(); c.roundRect(140 - lw / 2, 24, lw, 4, 2); c.fill();
    c.restore();
    c.globalAlpha = 1; c.textAlign = 'left';
  },

  columns(c, lt, dur, a) {
    const cx = PANEL.cx;
    const bp = buildP(lt, dur);
    const seg = (from, to) => clamp01((bp - from) / (to - from));
    c.lineCap = 'round';
    // 山花（三角楣）
    const p1 = easeOut(seg(0, 0.34));
    c.strokeStyle = '#cfe9f7'; c.lineWidth = 4;
    const apex = [cx, 230], eaveL = [cx - 112, 284], eaveR = [cx + 112, 284];
    const tri = [apex, eaveR, eaveL, apex];
    let total = 0; const lens = [];
    for (let i = 0; i < 3; i++) {
      const l = Math.hypot(tri[i+1][0] - tri[i][0], tri[i+1][1] - tri[i][1]);
      lens.push(l); total += l;
    }
    let remain = total * p1;
    c.beginPath(); c.moveTo(apex[0], apex[1]);
    for (let i = 0; i < 3 && remain > 0; i++) {
      const l = lens[i], f = Math.min(1, remain / l);
      c.lineTo(lerp(tri[i][0], tri[i+1][0], f), lerp(tri[i][1], tri[i+1][1], f));
      remain -= l;
    }
    c.stroke();
    c.fillStyle = GOLD;
    c.globalAlpha = seg(0.3, 0.45) * (0.65 + 0.35 * Math.sin(lt * 3));
    c.beginPath(); c.arc(cx, 264, 7.5, 0, 6.29); c.fill();
    c.globalAlpha = 1;
    // 檐部双线
    const p2 = easeOut(seg(0.3, 0.48));
    c.strokeStyle = '#9fc6e2'; c.lineWidth = 3.4;
    for (const y of [296, 308]) {
      c.beginPath(); c.moveTo(cx - 112 * p2, y); c.lineTo(cx + 112 * p2, y); c.stroke();
    }
    // 立柱
    [-84, -28, 28, 84].forEach((dx, i) => {
      const p = easeOut(seg(0.44 + i * 0.09, 0.72 + i * 0.09));
      if (p <= 0) return;
      const x = cx + dx, topY = 320, botY = 446;
      c.strokeStyle = '#cfe9f7'; c.lineWidth = 9;
      c.beginPath(); c.moveTo(x, topY); c.lineTo(x, lerp(topY, botY, p)); c.stroke();
      c.fillStyle = GOLD;
      c.fillRect(x - 11, topY - 7, 22, 6);
      if (p >= 1) c.fillRect(x - 11, botY, 22, 6);
    });
    // 台基
    const p3 = easeOut(seg(0.78, 1));
    c.strokeStyle = '#9fc6e2'; c.lineWidth = 3.4;
    c.beginPath(); c.moveTo(cx - 122 * p3, 462); c.lineTo(cx + 122 * p3, 462); c.stroke();
    c.beginPath(); c.moveTo(cx - 138 * p3, 480); c.lineTo(cx + 138 * p3, 480); c.stroke();
    c.lineCap = 'butt';
  },

  wave(c, lt, dur, a) {
    const bp = buildP(lt, dur);
    const n = 19, bw = 11, gap = 6;
    const totalW = n * bw + (n - 1) * gap;
    const x0 = PANEL.cx - totalW / 2, cy = 345;
    for (let i = 0; i < n; i++) {
      const env = 0.55 + 0.45 * Math.sin(lt * 0.9 + i * 0.3);
      const h = (24 + 86 * Math.abs(Math.sin(lt * 2.6 + i * 0.62)) * env) * bp;
      const t = Math.abs(i - (n - 1) / 2) / ((n - 1) / 2);
      const col = t < 0.34 ? GOLD : CYAN;
      c.fillStyle = col;
      c.beginPath(); c.roundRect(x0 + i * (bw + gap), cy - h / 2, bw, h, 5.5); c.fill();
      c.globalAlpha = 0.16;
      c.beginPath(); c.roundRect(x0 + i * (bw + gap), cy + h / 2 + 10, bw, h * 0.42, 5.5); c.fill();
      c.globalAlpha = 1;
    }
    c.strokeStyle = 'rgba(126,150,168,0.4)'; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(x0 - 14, cy); c.lineTo(x0 + totalW + 14, cy); c.stroke();
  },

  doc(c, lt, dur, a, seed) {
    const cx = PANEL.cx;
    const bp = rev(lt, 0.45, 0.7);
    const px = cx - 72, py = 210 + (1 - bp) * 26, pw = 144, ph = 192;
    c.globalAlpha = bp * 0.4;
    c.strokeStyle = 'rgba(140,190,225,0.7)'; c.lineWidth = 2;
    c.beginPath(); c.roundRect(px - 15, py + 14, pw, ph, 10); c.stroke();
    c.globalAlpha = bp;
    c.fillStyle = 'rgba(234,242,248,0.96)';
    c.beginPath(); c.roundRect(px, py, pw, ph, 10); c.fill();
    // 折角
    c.fillStyle = '#b9cddd';
    c.beginPath();
    c.moveTo(px + pw - 30, py); c.lineTo(px + pw, py + 30); c.lineTo(px + pw - 30, py + 30);
    c.closePath(); c.fill();
    // 文字行
    const rnd = mulberry(seed * 104729 + 3);
    const widths = [88, 104, 76, 98, 62, 90, 70];
    widths.forEach((w, i) => {
      const p = rev(lt, 0.9 + i * 0.17, 0.42);
      if (p <= 0) return;
      c.fillStyle = i === 0 ? '#2b7fb8' : '#5b7a94';
      c.beginPath(); c.roundRect(px + 18, py + 30 + i * 21, w * p, i === 0 ? 10 : 7.5, 3.5); c.fill();
    });
    // 扫描线
    c.save();
    c.beginPath(); c.roundRect(px, py, pw, ph, 10); c.clip();
    const sy = py + 12 + fract(lt * 0.22) * (ph - 24);
    c.fillStyle = 'rgba(34,211,238,0.16)'; c.fillRect(px, sy - 13, pw, 26);
    c.fillStyle = 'rgba(34,211,238,0.85)'; c.fillRect(px, sy - 1.2, pw, 2.4);
    c.restore();
    // 完成徽章
    const cp = clamp01((lt - 2.0) / 0.5);
    if (cp > 0) {
      const sc = easeOutBack(cp);
      c.save();
      c.translate(px + pw - 4, py + ph - 8); c.scale(sc, sc);
      c.fillStyle = GOLD;
      c.beginPath(); c.arc(0, 0, 22, 0, 6.29); c.fill();
      c.strokeStyle = '#0b1d33'; c.lineWidth = 4.6; c.lineCap = 'round'; c.lineJoin = 'round';
      c.beginPath(); c.moveTo(-9, 0); c.lineTo(-3, 7); c.lineTo(10, -7); c.stroke();
      c.restore(); c.lineCap = 'butt';
    }
    c.globalAlpha = 1;
  },
};

function defaultAnim(ev, category) {
  const m = (ev.headline || '').match(/(\d+(?:\.\d+)?)\s*(万亿美元|亿美元|亿台|亿|B|倍|%)/);
  if (m) return {type: 'counter', value: parseFloat(m[1]), suffix: m[2], label: '关键数字'};
  return category === '具身智能'
    ? {type: 'robot', pose: 'walk', label: ''}
    : {type: 'network', label: ''};
}

// ================= 场景 =================
function buildTitleScene() {
  const per = DATA.period === 'monthly' ? '每月大事件' : '每周大事件';
  const eyebrow = textSprite('科技新闻总结 · ' + (DATA.period === 'monthly' ? '每月' : '每周'),
    '700 26px ' + FONT, CYAN);
  const catChars = [...DATA.category].map(ch => ({
    ch, sprite: ch === ' ' ? null : textSprite(ch, '700 88px ' + FONT, INK),
    w: ch === ' ' ? 30 : 0
  }));
  const meas = mkCanvas(8, 8).getContext('2d');
  meas.font = '700 88px ' + FONT;
  let catW = 0;
  for (const cc of catChars) { cc.w = cc.ch === ' ' ? 30 : meas.measureText(cc.ch).width; catW += cc.w; }
  const perSprite = textSprite(per, '700 56px ' + FONT, GOLD);
  const dateSprite = textSprite(DATA.dateRange, '400 32px ' + FONT, INK_SOFT);
  const introLines = lineSprites(DATA.intro, '400 27px ' + FONT, INK_SOFT, 980).slice(0, 3);
  const pillText = '本期 ' + DATA.events.length + ' 件大事';
  const pillSprite = textSprite(pillText, '700 23px ' + FONT, CYAN);
  const platSprite = textSprite(DATA.platform, '400 22px ' + FONT, INK_FAINT);
  return {
    draw(c, lt, dur, gt) {
      drawBackdrop(c, gt);
      drawRings(c, 640, 352, gt, rev(lt, 0.1, 1.2));
      c.globalAlpha = rev(lt, 0.1, 0.6);
      c.drawImage(eyebrow.c, 640 - eyebrow.w / 2, 118 - eyebrow.h / 2 + (1 - rev(lt, 0.1, 0.6)) * 14);
      let x = 640 - catW / 2;
      catChars.forEach((cc, i) => {
        if (cc.sprite) {
          const p = clamp01((lt - 0.18 - i * 0.09) / 0.55);
          if (p > 0) {
            const sc = 0.85 + 0.15 * easeOutBack(p);
            c.save();
            c.globalAlpha = clamp01(p * 1.7);
            c.translate(x + cc.w / 2, 212 + (1 - easeOut(p)) * 28);
            c.scale(sc, sc);
            c.drawImage(cc.sprite.c, -cc.sprite.w / 2, -cc.sprite.h / 2);
            c.restore();
          }
        }
        x += cc.w;
      });
      c.globalAlpha = rev(lt, 0.55, 0.6);
      c.drawImage(perSprite.c, 640 - perSprite.w / 2, 296 - perSprite.h / 2 + (1 - rev(lt, 0.55, 0.6)) * 18);
      const lw = 140 * rev(lt, 0.8, 0.5);
      c.globalAlpha = 1; c.fillStyle = GOLD;
      c.beginPath(); c.roundRect(640 - lw / 2, 340, lw, 4, 2); c.fill();
      c.globalAlpha = rev(lt, 0.95, 0.6);
      c.drawImage(dateSprite.c, 640 - dateSprite.w / 2, 382 - dateSprite.h / 2);
      introLines.forEach((s, i) => {
        const p = rev(lt, 1.1 + i * 0.16, 0.6);
        c.globalAlpha = p;
        c.drawImage(s.c, 640 - s.w / 2, 452 + i * 42 - s.h / 2 + (1 - p) * 14);
      });
      const pillY = 452 + introLines.length * 42 + 16;
      const pp = clamp01((lt - 1.55) / 0.5);
      if (pp > 0) {
        const sc = easeOutBack(pp);
        const pw = pillSprite.textW + 48;
        c.save();
        c.translate(640, pillY); c.scale(sc, sc);
        c.globalAlpha = clamp01(pp * 1.7);
        c.fillStyle = 'rgba(34,211,238,0.12)';
        c.beginPath(); c.roundRect(-pw / 2, -21, pw, 42, 21); c.fill();
        c.strokeStyle = 'rgba(34,211,238,0.45)'; c.lineWidth = 1.6;
        c.beginPath(); c.roundRect(-pw / 2, -21, pw, 42, 21); c.stroke();
        c.drawImage(pillSprite.c, -pillSprite.w / 2, -pillSprite.h / 2);
        c.restore();
      }
      c.globalAlpha = rev(lt, 1.75, 0.8);
      c.drawImage(platSprite.c, 640 - platSprite.w / 2, 678 - platSprite.h / 2);
      c.globalAlpha = 1;
    }
  };
}

function buildClosingScene() {
  const eyebrow = textSprite('科技新闻总结', '700 24px ' + FONT, CYAN);
  const head = textSprite(DATA.period === 'monthly' ? '本月总结' : '本周总结',
    '700 56px ' + FONT, GOLD);
  const lines = lineSprites(DATA.closing || '以上就是本期总结。',
    '400 31px ' + FONT, INK_SOFT, 960).slice(0, 5);
  const platSprite = textSprite(DATA.platform, '400 22px ' + FONT, INK_FAINT);
  return {
    draw(c, lt, dur, gt) {
      drawBackdrop(c, gt);
      drawRings(c, 640, 360, gt, 0.75 * rev(lt, 0.1, 1.2));
      c.globalAlpha = rev(lt, 0.15, 0.6);
      c.drawImage(eyebrow.c, 640 - eyebrow.w / 2, 152 - eyebrow.h / 2);
      const hp = rev(lt, 0.3, 0.65);
      c.globalAlpha = hp;
      c.drawImage(head.c, 640 - head.w / 2, 216 - head.h / 2 + (1 - hp) * 20);
      const lw = 140 * rev(lt, 0.75, 0.5);
      c.globalAlpha = 1; c.fillStyle = GOLD;
      c.beginPath(); c.roundRect(640 - lw / 2, 262, lw, 4, 2); c.fill();
      lines.forEach((s, i) => {
        const p = rev(lt, 0.95 + i * 0.16, 0.6);
        c.globalAlpha = p;
        c.drawImage(s.c, 640 - s.w / 2, 322 + i * 50 - s.h / 2 + (1 - p) * 14);
      });
      c.globalAlpha = rev(lt, 1.6, 0.8);
      c.drawImage(platSprite.c, 640 - platSprite.w / 2, 678 - platSprite.h / 2);
      c.globalAlpha = 1;
    }
  };
}

function buildEventScene(idx) {
  const ev = DATA.events[idx];
  const total = DATA.events.length;
  const anim = ev.anim && VIS[ev.anim.type] ? ev.anim : defaultAnim(ev, DATA.category);
  // 静态层：顶栏 + 面板框 + 来源标签 + 页码
  const staticLayer = mkCanvas(W, H);
  {
    const b = staticLayer.getContext('2d');
    b.font = '700 23px ' + FONT; b.fillStyle = CYAN; b.textBaseline = 'middle';
    b.fillText('科技新闻总结', 90, 68);
    const right = DATA.category + ' · ' + DATA.dateRange;
    b.fillStyle = INK_FAINT;
    b.fillText(right, W - 90 - b.measureText(right).width, 68);
    b.strokeStyle = 'rgba(60,90,115,0.9)'; b.lineWidth = 2;
    b.beginPath(); b.moveTo(90, 102); b.lineTo(W - 90, 102); b.stroke();
    b.fillStyle = 'rgba(16,34,54,0.55)';
    b.beginPath(); b.roundRect(PANEL.x, PANEL.y, PANEL.w, PANEL.h, 18); b.fill();
    b.strokeStyle = 'rgba(94,140,175,0.35)'; b.lineWidth = 1.5;
    b.beginPath(); b.roundRect(PANEL.x, PANEL.y, PANEL.w, PANEL.h, 18); b.stroke();
    // 来源标签
    const srcText = (ev.source || '') + ' · ' + (ev.date || '');
    b.font = '400 23px ' + FONT;
    const sw = b.measureText(srcText).width + 40;
    b.fillStyle = 'rgba(22,50,79,0.75)';
    b.beginPath(); b.roundRect(90, 620, sw, 40, 20); b.fill();
    b.strokeStyle = 'rgba(94,140,175,0.4)'; b.lineWidth = 1.4;
    b.beginPath(); b.roundRect(90, 620, sw, 40, 20); b.stroke();
    b.fillStyle = INK_SOFT;
    b.fillText(srcText, 110, 641);
    // 页码
    b.font = '400 24px ' + FONT; b.fillStyle = INK_FAINT;
    const prog = (idx + 1) + ' / ' + total;
    b.fillText(prog, W - 90 - b.measureText(prog).width, 641);
  }
  // 标题/详情行 sprite（自动适配字号，保证不溢出）
  let headSize = 46;
  let headLines = lineSprites(ev.headline, '700 ' + headSize + 'px ' + FONT, INK, 602);
  if (headLines.length > 3) {
    headSize = 41;
    headLines = lineSprites(ev.headline, '700 ' + headSize + 'px ' + FONT, INK, 602).slice(0, 3);
  }
  const headLH = headSize === 46 ? 58 : 52;
  let detSize = 29;
  let detLines = lineSprites(ev.detail, '400 ' + detSize + 'px ' + FONT, '#c7d6e2', 602);
  if (detLines.length > 6) {
    detSize = 26.5;
    detLines = lineSprites(ev.detail, '400 ' + detSize + 'px ' + FONT, '#c7d6e2', 602).slice(0, 6);
  }
  const detLH = detSize === 29 ? 44 : 40;
  const headFirstCY = 178;
  const detFirstCY = headFirstCY + headLines.length * headLH + 32;
  const numSprite = textSprite(String(idx + 1), '700 38px ' + FONT, GOLD);
  const capSprite = captionSprite(anim.label || '');
  return {
    draw(c, lt, dur, gt) {
      drawBackdrop(c, gt);
      c.drawImage(staticLayer, 0, 0);
      // 右侧相关动画
      c.save();
      c.beginPath(); c.roundRect(PANEL.x, PANEL.y, PANEL.w, PANEL.h, 18); c.clip();
      VIS[anim.type](c, lt, dur, anim, idx + 1);
      c.restore();
      drawCaption(c, capSprite, lt);
      // 编号徽章
      const bp = clamp01((lt - 0.05) / 0.6);
      if (bp > 0) {
        const sc = 0.6 + 0.4 * easeOutBack(bp);
        c.save();
        c.translate(126, 196); c.scale(sc, sc);
        c.globalAlpha = clamp01(bp * 1.7);
        c.strokeStyle = 'rgba(214,178,94,0.28)'; c.lineWidth = 3;
        c.beginPath(); c.arc(0, 0, 36, 0, 6.29); c.stroke();
        c.strokeStyle = GOLD; c.lineWidth = 3.5; c.lineCap = 'round';
        c.beginPath();
        c.arc(0, 0, 36, -Math.PI / 2, -Math.PI / 2 + 6.283 * rev(lt, 0.05, 0.9));
        c.stroke(); c.lineCap = 'butt';
        c.drawImage(numSprite.c, -numSprite.w / 2, -numSprite.h / 2);
        c.restore();
        if (lt > 1.1) {
          const q = fract((lt - 1.1) / 2.6);
          c.strokeStyle = 'rgba(214,178,94,' + (0.32 * (1 - q)) + ')'; c.lineWidth = 2;
          c.beginPath(); c.arc(126, 196, 38 + q * 24, 0, 6.29); c.stroke();
        }
      }
      // 标题逐行显现
      headLines.forEach((s, i) => {
        const p = rev(lt, 0.22 + i * 0.15, 0.6);
        c.globalAlpha = p;
        c.drawImage(s.c, 196 - s.pad + (1 - p) * -30, headFirstCY + i * headLH - s.h / 2);
      });
      // 详情左侧金色 accent 竖线
      const detBlockH = detLines.length * detLH;
      const barP = rev(lt, 0.7, 0.9);
      c.globalAlpha = 1; c.fillStyle = GOLD;
      c.beginPath();
      c.roundRect(180, detFirstCY - detLH / 2 + 4, 4, Math.max(0.1, detBlockH * barP - 8), 2);
      c.fill();
      detLines.forEach((s, i) => {
        const p = rev(lt, 0.7 + i * 0.13, 0.55);
        c.globalAlpha = p;
        c.drawImage(s.c, 196 - s.pad, detFirstCY + i * detLH - s.h / 2 + (1 - p) * 14);
      });
      c.globalAlpha = 1;
      // 本段进度条
      const prog = clamp01(lt / dur);
      c.fillStyle = 'rgba(50,75,95,0.9)';
      c.beginPath(); c.roundRect(90, 676, 1100, 6, 3); c.fill();
      if (prog > 0.001) {
        c.fillStyle = CYAN;
        c.beginPath(); c.roundRect(90, 676, 1100 * prog, 6, 3); c.fill();
        c.fillStyle = 'rgba(160,230,250,' + (0.6 + 0.4 * Math.sin(gt * 5)) + ')';
        c.beginPath(); c.arc(90 + 1100 * prog, 679, 5, 0, 6.29); c.fill();
      }
    }
  };
}

let scenes = [];
function buildScenes() {
  scenes = DATA.segments.map(seg =>
    seg.kind === 'title' ? buildTitleScene()
    : seg.kind === 'closing' ? buildClosingScene()
    : buildEventScene(seg.eventIndex));
}
const offA = mkCanvas(W, H), offB = mkCanvas(W, H);
window.renderAt = function (t) {
  const segs = DATA.segments;
  // 当前场景 = 第一个尚未结束的段；与下一段重叠的转场窗口内两场景混合
  let i = segs.length - 1;
  for (let k = 0; k < segs.length; k++) {
    if (t < segs[k].vstart + segs[k].dur) { i = k; break; }
  }
  const seg = segs[i];
  const lt = t - seg.vstart;
  const transStart = seg.dur - DATA.transition;
  if (i < segs.length - 1 && lt >= transStart) {
    const p = easeInOut(clamp01((lt - transStart) / DATA.transition));
    const next = segs[i + 1];
    scenes[i].draw(offA.getContext('2d'), lt, seg.dur, t);
    scenes[i + 1].draw(offB.getContext('2d'), t - next.vstart, next.dur, t);
    ctx.fillStyle = '#04070f'; ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1 - p;
    ctx.drawImage(offA, -52 * p, 0);
    ctx.globalAlpha = p;
    ctx.drawImage(offB, 52 * (1 - p), 0);
    ctx.globalAlpha = 1;
  } else {
    scenes[i].draw(ctx, lt, seg.dur, t);
  }
};
window.__batch = async function (start, count, fps, quality) {
  const out = [];
  for (let i = start; i < start + count; i++) {
    window.renderAt(i / fps);
    const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', quality));
    const buf = new Uint8Array(await blob.arrayBuffer());
    let bin = '';
    const CH = 32768;
    for (let j = 0; j < buf.length; j += CH) {
      bin += String.fromCharCode.apply(null, buf.subarray(j, j + CH));
    }
    out.push(btoa(bin));
  }
  return out;
};
window.__poster = async function (t) {
  window.renderAt(t);
  const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  const CH = 32768;
  for (let j = 0; j < buf.length; j += CH) {
    bin += String.fromCharCode.apply(null, buf.subarray(j, j + CH));
  }
  return btoa(bin);
};
(async () => {
  try {
    await Promise.all([
      document.fonts.load('700 88px ' + FONT),
      document.fonts.load('700 46px ' + FONT),
      document.fonts.load('400 29px ' + FONT),
      document.fonts.load('400 22px ' + FONT),
    ]);
    await document.fonts.ready;
    buildScenes();
    window.renderAt(0);
    window.__ready = true;
  } catch (e) {
    window.__error = String(e && e.stack || e);
  }
})();
</script>
</body>
"""

# ---------------------------------------------------------------------------
# Node CDP 驱动：启动无头 Chrome（CPU canvas），逐批捕获帧到目录。
# 参数：pagePath framesDir fps totalFrames quality posterT posterPath
# ---------------------------------------------------------------------------
DRIVER_TEMPLATE = r"""
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const [pagePath, framesDir, fpsS, totalS, qualityS, posterTS, posterPath] = process.argv.slice(2);
const fps = +fpsS, total = +totalS, quality = +qualityS, posterT = +posterTS;
fs.mkdirSync(framesDir, {recursive: true});

let port = 19331;
async function portFree(p) {
  try {
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), 1200);
    await fetch(`http://127.0.0.1:${p}/json/version`, {signal: c.signal});
    clearTimeout(t);
    return false;
  } catch { return true; }
}
while (!(await portFree(port))) port++;

const profile = fs.mkdtempSync(path.join(framesDir, "chrome-profile-"));
const chrome = spawn("/opt/meta-chromium/chrome", [
  "--headless=new", "--no-sandbox", `--user-data-dir=${profile}`,
  "--hatch-webgl-allowed-domains-file=/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt",
  "--hatch-webgl-allowed-domains-sha256=8097045f0459c96c4cdc76e3a1af4e0f43f640b4b59c43d6db35e3641c0264c6",
  "--no-proxy-server",
  // CPU canvas：这台机器上 SwiftShader GPU canvas 读回慢约 9 倍，不要去掉
  "--disable-gpu", "--disable-accelerated-2d-canvas",
  `--remote-debugging-port=${port}`,
  "--hide-scrollbars", "--force-device-scale-factor=1",
  "--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests",
  "--window-size=1280,720",
  "file://" + pagePath,
], {stdio: "ignore"});

const sleep = ms => new Promise(r => setTimeout(r, ms));
let targets = null;
for (let i = 0; i < 80; i++) {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/json/list`);
    if (r.ok) { targets = await r.json(); break; }
  } catch {}
  await sleep(400);
}
if (!targets) { console.error("chrome devtools never came up"); chrome.kill(); process.exit(3); }
const target = targets.find(t => t.type === "page");
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener("open", r, {once: true}));
let seq = 0;
const pending = new Map();
const pageErrors = [];
ws.addEventListener("message", ev => {
  const m = JSON.parse(ev.data);
  if (m.method === "Runtime.exceptionThrown") {
    pageErrors.push(JSON.stringify(m.params).slice(0, 500));
  }
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
});
const send = (method, params = {}) => new Promise(res => {
  const id = ++seq; pending.set(id, res);
  ws.send(JSON.stringify({id, method, params}));
});
await send("Runtime.enable");
await send("Page.enable");

async function evaluate(expr, timeoutMs = 180000) {
  let timer;
  const call = send("Runtime.evaluate", {expression: expr, returnByValue: true, awaitPromise: true});
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("evaluate timeout: " + expr.slice(0, 60))), timeoutMs);
  });
  let r;
  try {
    r = await Promise.race([call, timeout]);
  } finally {
    clearTimeout(timer);
  }
  if (r.result && r.result.exceptionDetails) {
    throw new Error("page exception: " + JSON.stringify(r.result.exceptionDetails).slice(0, 600));
  }
  return r.result && r.result.result ? r.result.result.value : undefined;
}

try {
  let ready = false;
  for (let i = 0; i < 120; i++) {
    const err = await evaluate("window.__error || null");
    if (err) throw new Error("page init error: " + err);
    if (await evaluate("window.__ready === true")) { ready = true; break; }
    await sleep(400);
  }
  if (!ready) throw new Error("page never became ready");
  if (pageErrors.length) throw new Error("page exceptions: " + pageErrors.join(" | "));

  const t0 = Date.now();
  const BATCH = 48;
  for (let s = 0; s < total; s += BATCH) {
    const count = Math.min(BATCH, total - s);
    const arr = await evaluate(`window.__batch(${s}, ${count}, ${fps}, ${quality})`);
    if (!Array.isArray(arr) || arr.length !== count) {
      throw new Error(`batch at ${s} returned ${arr && arr.length} frames, expected ${count}`);
    }
    arr.forEach((b64, k) => {
      const name = "frame-" + String(s + k).padStart(5, "0") + ".jpg";
      fs.writeFileSync(path.join(framesDir, name), Buffer.from(b64, "base64"));
    });
    if ((s / BATCH) % 20 === 0) {
      console.error(`frames ${s + count}/${total} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
    }
  }
  if (posterPath) {
    const b64 = await evaluate(`window.__poster(${posterT})`);
    fs.mkdirSync(path.dirname(path.resolve(posterPath)), {recursive: true});
    fs.writeFileSync(posterPath, Buffer.from(b64, "base64"));
  }
  console.log(JSON.stringify({frames: total, captureMs: Date.now() - t0}));
} catch (e) {
  console.error("driver failed:", e && e.message || e);
  ws.close(); chrome.kill();
  process.exit(3);
}
ws.close();
chrome.kill();
"""


def main():
    ap = argparse.ArgumentParser(description="科技新闻总结动画视频生成")
    ap.add_argument("--input", required=True, help="总结对象 JSON 文件")
    ap.add_argument("--output", required=True, help="输出 MP4 路径")
    ap.add_argument("--poster", default="", help="海报 PNG 路径（标题场景一帧；缺省不生成）")
    ap.add_argument("--voice", default=VOICE)
    ap.add_argument("--speed", type=int, default=90)
    ap.add_argument("--pause", type=float, default=0.4, help="每段旁白后停顿秒数")
    ap.add_argument("--fps", type=int, default=24)
    ap.add_argument("--quality", type=float, default=0.88, help="帧 JPEG 质量")
    ap.add_argument("--workdir", default="", help="工作目录（缺省临时目录，调试时可指定保留帧）")
    ap.add_argument("--tts-cache", default="",
                    help="旁白缓存目录（按音色+语速+文本哈希复用已合成音频；缺省不用）")
    args = ap.parse_args()

    if not os.path.exists(CHROME):
        raise RuntimeError(f"chrome not found: {CHROME}")
    if not shutil.which("node"):
        raise RuntimeError("node not found in PATH")

    with open(args.input, encoding="utf-8") as f:
        s = json.load(f)
    segs = narration_segments(s)
    n = len(segs)

    workdir = args.workdir or tempfile.mkdtemp(prefix="summary-video-")
    os.makedirs(workdir, exist_ok=True)
    frames_dir = os.path.join(workdir, "frames")
    os.makedirs(frames_dir, exist_ok=True)
    t_start = time.time()

    # 1) 逐段旁白 TTS + 时长（可选缓存：视觉返工重渲染时不必重新合成旁白）
    audio_files, audio_durs = [], []
    if args.tts_cache:
        os.makedirs(args.tts_cache, exist_ok=True)
    for i, (kind, _idx, narr) in enumerate(segs):
        audio = os.path.join(workdir, f"seg-{i:02d}.mp3")
        cache_file = ""
        if args.tts_cache:
            import hashlib
            key = hashlib.sha256(
                f"{args.voice}|{args.speed}|{narr}".encode("utf-8")).hexdigest()[:24]
            cache_file = os.path.join(args.tts_cache, key + ".mp3")
        if cache_file and os.path.exists(cache_file) and os.path.getsize(cache_file) > 0:
            shutil.copyfile(cache_file, audio)
            print(f"segment {i} ({kind}): narration from cache", file=sys.stderr)
        else:
            run([TTS, "speak", "--voice", args.voice, "--language", "zh",
                 "--speed", str(args.speed), "--output", audio, "--text-stdin"],
                stdin=narr)
            if cache_file:
                shutil.copyfile(audio, cache_file)
        audio_files.append(audio)
        audio_durs.append(probe_duration(audio))
        print(f"segment {i} ({kind}): narration {audio_durs[-1]:.1f}s  {narr[:36]}...",
              file=sys.stderr)

    # 2) 时间线：场景时长 = 旁白 + 停顿 + 转场（末段多留尾巴）；场景视觉起点
    #    彼此重叠一个转场时长，旁白在转场结束后开始，段间停顿保持不变。
    seg_durs = []
    for i in range(n):
        tail = TRANSITION if i < n - 1 else 0.4
        seg_durs.append(audio_durs[i] + args.pause + tail)
    vstarts = [0.0]
    for i in range(1, n):
        vstarts.append(vstarts[-1] + seg_durs[i - 1] - TRANSITION)
    total_dur = vstarts[-1] + seg_durs[-1]
    audio_starts = [0.45] + [vstarts[i] + TRANSITION for i in range(1, n)]
    total_frames = int(math.ceil(total_dur * args.fps))
    poster_t = min(2.7, max(0.8, seg_durs[0] - TRANSITION - 0.2))
    print(f"timeline: {n} segments, total {total_dur:.1f}s, {total_frames} frames @ {args.fps}fps",
          file=sys.stderr)

    # 3) 生成动画页面 + 驱动，逐帧捕获
    page_data = {
        "category": s["category"],
        "period": s.get("period", "weekly"),
        "dateRange": s["dateRange"],
        "intro": s["intro"],
        "closing": s.get("closing") or "以上就是本期总结。",
        "platform": PLATFORM,
        "transition": TRANSITION,
        "events": [{
            "headline": ev["headline"],
            "detail": ev["detail"],
            "source": ev.get("source", ""),
            "date": ev.get("date", ""),
            "anim": ev.get("anim"),
        } for ev in s["events"]],
        "segments": [{
            "kind": kind,
            "eventIndex": idx,
            "vstart": round(vstarts[i], 4),
            "dur": round(seg_durs[i], 4),
        } for i, (kind, idx, _narr) in enumerate(segs)],
    }
    page_html = PAGE_TEMPLATE.replace("/*__DATA__*/null",
                                      json.dumps(page_data, ensure_ascii=False))
    page_path = os.path.join(workdir, "page.html")
    with open(page_path, "w", encoding="utf-8") as f:
        f.write(page_html)
    driver_path = os.path.join(workdir, "driver.mjs")
    with open(driver_path, "w", encoding="utf-8") as f:
        f.write(DRIVER_TEMPLATE)

    poster_abs = os.path.abspath(args.poster) if args.poster else ""
    r = subprocess.run(
        ["node", driver_path, os.path.abspath(page_path), os.path.abspath(frames_dir),
         str(args.fps), str(total_frames), str(args.quality),
         f"{poster_t:.3f}", poster_abs],
        capture_output=True, text=True)
    sys.stderr.write(r.stderr)
    if r.returncode != 0:
        raise RuntimeError(f"frame capture failed:\n{r.stdout}\n{r.stderr}")
    print(f"capture: {r.stdout.strip()}", file=sys.stderr)

    # 4) ffmpeg 合成：帧序列 + 各段旁白按偏移混音
    os.makedirs(os.path.dirname(os.path.abspath(args.output)), exist_ok=True)
    cmd = ["ffmpeg", "-y", "-v", "error",
           "-framerate", str(args.fps),
           "-i", os.path.join(frames_dir, "frame-%05d.jpg")]
    for audio in audio_files:
        cmd += ["-i", audio]
    filters = []
    labels = []
    for i in range(n):
        delay_ms = int(round(audio_starts[i] * 1000))
        filters.append(f"[{i + 1}:a]adelay={delay_ms}|{delay_ms}[a{i}]")
        labels.append(f"[a{i}]")
    filters.append("".join(labels) +
                   f"amix=inputs={n}:normalize=0,apad[aout]")
    cmd += ["-filter_complex", ";".join(filters),
            "-map", "0:v", "-map", "[aout]",
            "-t", f"{total_dur:.3f}",
            "-r", str(args.fps),
            "-vf", "scale=1280:720,format=yuv420p",
            "-c:v", "libx264", "-preset", "medium", "-crf", "23",
            "-c:a", "aac", "-b:a", "128k", "-ar", "44100",
            "-movflags", "+faststart", args.output]
    run(cmd)

    dur = probe_duration(args.output)
    size = os.path.getsize(args.output)
    print(f"rendered in {time.time() - t_start:.0f}s -> {args.output} "
          f"({dur:.1f}s, {size / 1048576:.2f} MB)", file=sys.stderr)
    print(json.dumps({
        "output": args.output,
        "poster": args.poster or None,
        "durationSec": round(dur, 1),
        "videoLen": f"{int(dur) // 60:02d}:{int(round(dur)) % 60:02d}",
        "sizeBytes": size,
        "segments": n,
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
