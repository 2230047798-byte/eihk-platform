#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
科技新闻总结视频生成管线（具身智能人形机器人知识平台）—— 逐句动画版

把一条新闻总结对象（与 js/news-summaries.js 里同一形状）做成 540p 动画解说视频：
  标题场景 → 每条大事件一个场景 → 结尾场景。
用户 2026-12-28 的要求：不要讲 PPT 式静态幻灯片，每句话（一两句话）都要有
与内容相关的动画。因此画面按“节拍”推进：
  - 旁白逐句合成（平台解说音色，中文，速度 90），句间停顿约 0.18 秒，
    每句的起止时刻精确已知；
  - 每句再按分句切成视觉节拍（约每 2.5-4.5 秒一拍），每拍画面有实质变化：
    新元素进入、柱子逐根长高、数字在念到时滚动、节点逐个点亮、机器人换动作、
    关键词标签弹出、锁梁合上、箭头画向正在讲的东西；
  - 屏幕文字卡拉 OK 式跟随旁白逐字高亮（事件详情、标题导语、结尾句）；
  - 场景内缓慢推镜，每拍有脉冲圈/扫描线 accent，背景粒子持续漂移，
    场景之间滑动淡入转场。没有超过约 6 秒的静止画面。
用户 2026-12-28 晚补充：视频里不标来源——事件场景不渲染来源/日期标签，
旁白也不出现「IT之家/TechCrunch/BBC/Hugging Face Blog 称、据…报道」这类
来源归因，只讲事实本身（页面上的总结全文与大事列表仍保留来源标注）。
同晚还指出视频加载太慢：画布仍 1280x720 渲染，编码时降到 960x540、
crf 按时长 28/29/30 + maxrate 上限、AAC 64k、GOP 48 帧（拖进度起播更快），
体积约为旧 720p 版的一半上下，手机上文字仍清晰。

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
  events: [{headline, detail, source, date, narration?, anim?, beats?,
            videoHeadline?, videoDetail?}],
  text, closing?, introNarration?, closingNarration?,
  videoIntro?, videoClosing?, video, videoLen
旁白取词顺序：introNarration（缺省：标题 + 日期范围 + intro）；
每条事件 narration（缺省：headline + detail）；closingNarration（缺省 closing）。
画面文字：标题场景用 videoIntro（缺省 intro），结尾场景用 videoClosing
（缺省 closing），事件场景用 videoHeadline/videoDetail（缺省 headline/detail）。
这四个 video* 覆盖字段只影响视频画面、不影响页面——当 intro/detail 等页面
文字里带来源说法时，用它们给视频一份无来源版本，页面原文不动。
narration 里数字要写成读出来的样子（如“七千五百四十亿”“十二分之一”），
且不要出现来源归因（不标 IT之家/TechCrunch/BBC/Hugging Face Blog、不说
「据…报道」），只讲事实本身；公司/机构自己的表态（官方称、OpenAI 表示）
是事实的一部分，可以保留。
场景时长 = 旁白（逐句 + 句间停顿）+ 段后停顿 + 转场。

events[].anim（可选）：事件相关动画提示，{type, ...参数}。类型与参数：
  counter {value, suffix, label, decimals?}      大数字滚动（如 754B 总参数）
  bars    {items:[{label,value,display}], label, order?} 柱状图逐根生长
  network {label, density?, escape?}             智能体网络逐个点亮（escape=节点逃出圈外）
  shield  {label}                                安全盾牌（描边→内层→对勾）
  lock    {label}                                密码锁（锁体→锁梁合上→钥匙孔）
  robot   {label, pose:'wave'|'walk'|'duck', booths?} 机器人逐拍换动作
  orbit   {label}                                轨道卫星（轨道→发射→信号）
  chips   {items:[...], label?}                  关键词标签逐个弹出
  cube    {label}                                立方体组装（描边→面→内芯）
  tag     {text, label}                          价格牌（摆入→盖章→金币）
  columns {label}                                机构建筑逐段建成
  wave    {label}                                声波（语音模型）
  doc     {label}                                文档扫描转换
  loop    {label, nodes?}                        循环箭头图（Loop 架构等）
  download{label}                                开放下载（箭头落入托盘+进度）
  name    {text, sub?, label?}                   模型名大字逐字显现
anim 缺省时自动推断：标题里有突出数字（如 754B、25 万亿美元）→ counter；
否则具身智能 → robot 行走，AI 大模型 → network。
动画里的数字与标签必须来自事件原文，不许编造。

events[].beats（可选）：逐拍手工编排，与管线按分句切出的节拍按下标对齐。
每项可覆盖该拍的画面：{anim?: {type,...}, chip?: '关键词', caption?: '面板说明'}。
例（GLM-5.4，旁白切出 8 拍中的前 4 拍）：
  "beats": [
    {"anim": {"type": "name", "text": "GLM-5.4", "sub": "智谱开源"}},
    {"anim": {"type": "counter", "value": 754, "suffix": "B", "label": "总参数"}},
    {"anim": {"type": "download", "label": "权重开放"}, "chip": "Hugging Face"},
    {"anim": {"type": "loop", "label": "Loop Transformer"}}
  ]
未覆盖的拍用事件 anim 的分步版 + 自动推导的关键词 chip（从分句文本里认
开源/收费/安全/机器人/多模态等词与英文模型名）。beats 长度与节拍数不一致时
管线打印警告并只应用对齐的部分——改了 narration 就要同步核对 beats。

输出：MP4（H.264 + AAC, 960x540, faststart）+ 可选海报 PNG（标题场景一帧）。
stdout 打印一行 JSON：{output, poster, durationSec, videoLen, sizeBytes, segments}，
把 videoLen 填回 js/news-summaries.js 对应条目即可。工作目录里另有
timeline.json（每段/每拍的绝对时刻），供抽帧核对节拍推进。

依赖：/opt/hatch/bin/tts（旁白）、node + /opt/meta-chromium/chrome（逐帧捕获）、
ffmpeg/ffprobe、Noto Sans CJK 字体（页面用 fontconfig 解析 "Noto Sans CJK SC"）。
"""
import argparse
import hashlib
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor

TTS = "/opt/hatch/bin/tts"
CHROME = "/opt/meta-chromium/chrome"
VOICE = "avocado_v2:MAI_03_zh_cn_033d776d"  # 平台解说音色
PLATFORM = "具身智能人形机器人知识平台"
TRANSITION = 0.6  # 场景转场秒数
SENT_PAUSE = 0.18  # 句间停顿秒数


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
        narr = ev.get("narration") or (
            f"{ev.get('videoHeadline') or ev['headline']}。"
            f"{ev.get('videoDetail') or ev['detail']}")
        segs.append(("event", i, narr))
    segs.append(("closing", None,
                 s.get("closingNarration") or s.get("closing") or "以上就是本期总结。"))
    return segs


# ---------------------------------------------------------------------------
# 逐句 / 分句节拍
# 旁白逐句合成（时刻精确）；每句按分句切视觉节拍，拍时刻按字数比例估算
# （一句之内语速近似恒定，误差通常 <0.5 秒）。
# ---------------------------------------------------------------------------
def split_sentences(text):
    """按句末标点切句，返回 [(句文本, 起始字偏移), ...]。拉丁句点只在后跟空格时切，
    避免把 5.6 / GPT-6.2 这类数字版本号切开。"""
    out = []
    start = 0
    for m in re.finditer(r"[。！？；]|[.!?;](?=\s)", text):
        end = m.end()
        piece = text[start:end].strip()
        if piece:
            out.append((piece, start))
        start = end
    tail = text[start:].strip()
    if tail:
        out.append((tail, start))
    return out or [(text.strip(), 0)]


def split_clauses(sent):
    """一句切成视觉节拍：按 ，、；： 切分，短分句合并，长分句再切，
    保证每拍约 9-32 字（约 1.5-5 秒），画面变化足够密。"""
    parts = [p for p in re.split(r"(?<=[，、；：])", sent) if p]
    merged = []
    for p in parts:
        if merged and len(merged[-1]) < 10:
            merged[-1] += p
        else:
            merged.append(p)
    if len(merged) > 1 and len(merged[-1]) < 7:
        merged[-2] += merged[-1]
        merged.pop()
    out = []
    for p in merged:
        while len(p) > 32:
            cut = max(p.rfind("、", 12, 32), p.rfind(" ", 12, 32),
                      p.rfind("，", 12, 32), p.rfind("的", 14, 32))
            cut = cut + 1 if cut >= 12 else 28
            out.append(p[:cut])
            p = p[cut:]
        if p:
            out.append(p)
    return out or [sent]


# 自动关键词 chip：从分句文本认概念词（顺序即优先级），chip 只许来自原文概念。
CHIP_RULES = [
    (r"开源", "开源"), (r"开放权重", "开放权重"), (r"按量计费", "按量计费"),
    (r"收费|付费", "收费"), (r"默认免费|免费额度", "默认免费"),
    (r"联邦机构|监管", "联邦监管"), (r"密码|加密", "加密防护"),
    (r"安全控制|安全措施|安全限制", "安全控制"), (r"安全", "安全"),
    (r"自行设定目标|设定并追求目标", "自行设定目标"), (r"留言板", "共享留言板"),
    (r"数万名智能体|数万", "数万名智能体"), (r"智能体", "智能体"),
    (r"多模态", "多模态"), (r"标记语言", "标记语言"), (r"端侧", "端侧运行"),
    (r"本地部署|本地环境|本地", "本地部署"), (r"语音", "语音"),
    (r"文档转换|文档", "文档转换"), (r"基准|评估", "基准评估"),
    (r"三维建模|3D 建模|建模", "3D 建模"), (r"三维打印|3D 打印", "3D 打印"),
    (r"编程|法律", "编程 · 法律"), (r"定价不变", "定价不变"),
    (r"网络安全", "网络安全"), (r"防御团队|安全防御", "安全防御"),
    (r"公测", "开放公测"), (r"日常办公|办公任务", "日常办公"),
    (r"轻量级", "轻量级"), (r"成本", "成本"), (r"仿真", "仿真"),
    (r"运动指令", "运动指令"), (r"相机图像|传感器", "相机 · 传感器"),
    (r"场景理解|导航", "场景理解 · 导航"), (r"芯片设计", "芯片设计"),
    (r"内核优化", "内核优化"), (r"物理工程", "物理工程"),
    (r"工业与医疗|工业|医疗", "工业 · 医疗"), (r"电动交通", "电动交通"),
    (r"展位", "双展位"), (r"消费电子展", "CES"), (r"机器人", "机器人"),
    (r"航天器", "航天器"), (r"自主行动|自主", "自主行动"),
    (r"销售额|市场", "市场规模"), (r"年销量|在运", "年销量 · 在运"),
    (r"减速器", "减速器"), (r"稀土|磁体", "稀土磁体"), (r"电池", "电池"),
    (r"后训练", "后训练"), (r"推理", "推理"), (r"参数", "参数"),
    (r"多语言|种语言", "多语言"), (r"个人助手", "个人助手"),
    (r"前沿性能|前沿", "前沿性能"), (r"构建|训练与评估", "构建 · 训练 · 评估"),
    (r"权重", "权重开放"), (r"架构", "新架构"), (r"视频创作|游戏开发", "视频 · 游戏"),
    (r"政策", "政策更新"), (r"防护机制|防护", "防护机制"),
    (r"更聪明|质的转变", "质的转变"), (r"灾难性", "灾难性伤害"),
    (r"配置失误", "配置失误"), (r"叫停", "叫停实验"),
    (r"难以检测|检测和阻止", "难以检测阻止"), (r"完全强大", "并非完全强大"),
    (r"首度|首次", "首次"), (r"联手", "联手"), (r"更好跑|更容易运行", "更好跑"),
]
LATIN_NAME = re.compile(r"[A-Z][A-Za-z0-9]*(?:[ \-][A-Z0-9][A-Za-z0-9]*)+|[A-Z]{2,}[A-Za-z0-9]*")


def auto_chip(clause, anim_type):
    """从分句文本推导关键词 chip；认不出返回 None（该拍靠视觉分步 + accent）。"""
    m = LATIN_NAME.search(clause)
    latin = m.group(0).strip() if m and len(m.group(0).strip()) >= 3 else None
    if latin and latin not in ("CES", "AI", "API", "App", "CAD", "GB", "TTS"):
        return latin[:22]
    for pat, chip in CHIP_RULES:
        if re.search(pat, clause):
            if chip == "参数" and anim_type in ("counter", "bars"):
                continue
            return chip
    if latin and latin not in ("CES", "AI", "API", "App", "CAD", "GB", "TTS"):
        return latin[:22]
    return None


def derive_beats(narr, sentences, sent_starts, sent_durs, ev):
    """把一段旁白切成节拍。sentences=[(文本,字偏移)]，sent_starts/durs 为
    该段音频内每句的起始秒与时长。返回 beats 列表（t 为音频内相对秒，
    cs/ce 为旁白字偏移，供卡拉 OK 高亮）。"""
    beats = []
    for (sent, char_off), s_start, s_dur in zip(sentences, sent_starts, sent_durs):
        clauses = split_clauses(sent)
        total = sum(len(c) for c in clauses) or 1
        pos = 0
        for clause in clauses:
            frac0 = pos / total
            frac1 = (pos + len(clause)) / total
            beats.append({
                "t": round(s_start + frac0 * s_dur, 4),
                "dur": round(max(0.35, (frac1 - frac0) * s_dur), 4),
                "cs": char_off + pos,
                "ce": char_off + pos + len(clause),
                "text": clause,
                "chip": None,
                "anim": None,
                "caption": None,
            })
            pos += len(clause)
    # 自动 chip（与上一拍相同则不重复弹）
    anim_type = (ev.get("anim") or {}).get("type") if ev else None
    prev_chip = None
    for b in beats:
        chip = auto_chip(b["text"], anim_type)
        b["chip"] = chip if chip and chip != prev_chip else None
        if chip:
            prev_chip = chip
    # 手工 beats 覆盖（按下标对齐）
    manual = (ev or {}).get("beats") or []
    if manual and len(manual) != len(beats):
        print(f"warning: event beats length {len(manual)} != derived {len(beats)} "
              f"({(ev or {}).get('headline', '')[:24]}); applying aligned prefix",
              file=sys.stderr)
    for i, ov in enumerate(manual[:len(beats)]):
        if not isinstance(ov, dict):
            continue
        if ov.get("anim"):
            beats[i]["anim"] = ov["anim"]
        if "chip" in ov:
            beats[i]["chip"] = ov["chip"]
        if ov.get("caption"):
            beats[i]["caption"] = ov["caption"]
    return beats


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
# 画面按节拍推进：每段旁白切成 beats（分句），视觉分步发展、文字卡拉 OK
# 高亮跟随旁白、每拍有 accent。静态层与文字行预渲染成 sprite，逐帧只合成
# 动态部分，保证 CPU canvas 下逐帧捕获足够快。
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
// 分步进度：step 在 [a,b] 区间内 0→1（带缓出）
const sliceP = (step, a, b) => easeOut(clamp01((step - a) / Math.max(0.001, b - a)));
function mulberry(seed) {
  return function () {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

// 文字 sprite：预渲染一行字，逐帧 drawImage（带 alpha/位移做显现动画）
function textSprite(text, font, color) {
  const meas = mkCanvas(8, 8).getContext('2d');
  meas.font = font;
  const pad = 10;
  const w = Math.ceil(meas.measureText(text).width) + pad * 2;
  const size = parseInt(font.match(/(\d+(?:\.\d+)?)px/)[1], 10);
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
// 卡拉 OK 文字：每行暗/亮两版 sprite + 字偏移区间，高亮随旁白字位置推进
function buildKaraoke(text, font, dimColor, brightColor, maxW, maxLines) {
  const raw = wrapText(text, font, maxW).slice(0, maxLines || 99);
  let pos = 0;
  const lines = raw.map(ln => {
    const o = {dim: textSprite(ln, font, dimColor),
               bright: textSprite(ln, font, brightColor),
               cs: pos, ce: pos + ln.length};
    pos += ln.length;
    return o;
  });
  return {lines, totalChars: Math.max(1, pos)};
}
function drawKaraoke(c, kara, x, firstCY, lh, charPos, alpha, centered) {
  kara.lines.forEach((ln, i) => {
    const cy = firstCY + i * lh;
    const lx = centered ? 640 - ln.dim.w / 2 : x - ln.dim.pad;
    c.globalAlpha = alpha;
    c.drawImage(ln.dim.c, lx, cy - ln.dim.h / 2);
    const frac = clamp01((charPos - ln.cs) / Math.max(1, ln.ce - ln.cs));
    if (frac > 0) {
      const clipW = ln.bright.pad + ln.bright.textW * frac;
      c.save();
      c.beginPath(); c.rect(lx, cy - ln.bright.h / 2, clipW, ln.bright.h); c.clip();
      c.drawImage(ln.bright.c, lx, cy - ln.bright.h / 2);
      c.restore();
      if (frac < 1) { // 高亮前沿光标
        c.globalAlpha = alpha * 0.85;
        c.fillStyle = GOLD;
        c.beginPath();
        c.roundRect(lx + clipW - 1.5, cy - 13, 3, 26, 1.5);
        c.fill();
      }
    }
  });
  c.globalAlpha = 1;
}

// ---- 节拍上下文 ----
// seg.beats[i] = {t(场景内秒), dur, cs, ce(旁白字偏移), chip, anim, caption}
// 同一 anim 连续多拍构成一个 run，视觉的 step 在 run 内 0→1 分步发展。
function resolvedAnim(seg, evAnim, beat) {
  const a = beat.anim || evAnim;
  return a && VIS[a.type] ? a : defaultAnim(DATA.events[seg.eventIndex] || {}, DATA.category);
}
function beatCtx(seg, evAnim, lt, gt) {
  const beats = seg.beats;
  let i = beats.length - 1;
  for (let k = 0; k < beats.length; k++) {
    if (lt < beats[k].t + beats[k].dur) { i = k; break; }
  }
  const b = beats[i];
  const local = lt - b.t;
  const prog = clamp01(local / Math.max(0.001, b.dur));
  const keyOf = k => JSON.stringify(resolvedAnim(seg, evAnim, beats[k]));
  const key = keyOf(i);
  let rs = i; while (rs > 0 && keyOf(rs - 1) === key) rs--;
  let re = i; while (re < beats.length - 1 && keyOf(re + 1) === key) re++;
  const runLen = re - rs + 1, beatInRun = i - rs;
  // run 首拍允许提前 0.55s 预建（转场期间视觉就开始组装）
  const lead = beatInRun === 0 ? 0.55 : 0;
  const stepProg = clamp01((local + lead) / Math.max(0.001, b.dur + lead));
  const step = clamp01((beatInRun + stepProg) / runLen);
  let runDur = 0;
  for (let k = rs; k <= re; k++) runDur += beats[k].dur;
  return {
    i, n: beats.length, beat: b, local, prog, step, beatInRun, runLen, runDur,
    vt: lt - (beats[rs].t - 0.55),           // 视觉激活以来秒数（含预建）
    charPos: b.cs + (b.ce - b.cs) * prog,    // 旁白字位置（卡拉 OK）
    pulse: local >= 0 && local < 0.5 ? Math.sin(clamp01(local / 0.5) * Math.PI) : 0,
    anim: resolvedAnim(seg, evAnim, b),
    gt,
  };
}
function prevBeatCtx(seg, evAnim, lt, gt) {
  const bx = beatCtx(seg, evAnim, lt, gt);
  if (bx.i === 0) return null;
  const prev = seg.beats[bx.i - 1];
  const pAnim = resolvedAnim(seg, evAnim, prev);
  if (JSON.stringify(pAnim) === JSON.stringify(bx.anim)) return null;
  // 上一视觉的定格终态（step=1），供拍间交叉淡入
  return {i: bx.i - 1, n: bx.n, beat: prev, local: prev.dur, prog: 1, step: 1,
          beatInRun: 0, runLen: 1, runDur: prev.dur, vt: lt - (prev.t - 0.55),
          charPos: prev.ce, pulse: 0, anim: pAnim, gt};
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
// 标题/结尾的旋转虚线环 + 事件圆点逐个点亮
function drawRings(c, cx, cy, gt, alpha, dotFrac, dotCount) {
  c.save();
  c.globalAlpha = alpha;
  c.strokeStyle = 'rgba(34,211,238,0.35)'; c.lineWidth = 1.6;
  c.setLineDash([4, 11]); c.lineDashOffset = -gt * 16;
  c.beginPath(); c.arc(cx, cy, 262, 0, 6.29); c.stroke();
  c.strokeStyle = 'rgba(214,178,94,0.30)';
  c.setLineDash([2, 15]); c.lineDashOffset = gt * 11;
  c.beginPath(); c.arc(cx, cy, 322, 0, 6.29); c.stroke();
  c.setLineDash([]);
  const n = Math.max(3, Math.min(12, dotCount || 3));
  for (let k = 0; k < n; k++) {
    const a = gt * .12 + k * 6.283 / n;
    const lit = dotFrac === undefined ? 1 : clamp01(dotFrac * n - k);
    const x = cx + Math.cos(a) * 262, y = cy + Math.sin(a) * 262;
    c.fillStyle = k % 3 === 0 ? GOLD : CYAN;
    c.globalAlpha = alpha * (0.18 + 0.82 * lit);
    c.beginPath(); c.arc(x, y, 3 + 2.2 * lit, 0, 6.29); c.fill();
    if (lit > 0 && lit < 1) {
      c.strokeStyle = 'rgba(214,178,94,' + (0.7 * (1 - lit)) + ')'; c.lineWidth = 2;
      c.beginPath(); c.arc(x, y, 8 + lit * 14, 0, 6.29); c.stroke();
    }
  }
  c.restore();
}
// 每拍 accent：面板脉冲圈 + 扫描线扫过
function drawBeatAccent(c, bx) {
  if (bx.local < 0 || bx.local > 0.75) return;
  const p = clamp01(bx.local / 0.75);
  c.save();
  c.beginPath(); c.roundRect(PANEL.x, PANEL.y, PANEL.w, PANEL.h, 18); c.clip();
  c.strokeStyle = 'rgba(34,211,238,' + (0.35 * (1 - p)) + ')'; c.lineWidth = 2.5;
  c.beginPath(); c.arc(PANEL.cx, 345, 50 + p * 190, 0, 6.29); c.stroke();
  const sy = PANEL.y + p * PANEL.h;
  c.fillStyle = 'rgba(34,211,238,' + (0.13 * (1 - p)) + ')';
  c.fillRect(PANEL.x, sy - 16, PANEL.w, 32);
  c.fillStyle = 'rgba(34,211,238,' + (0.5 * (1 - p)) + ')';
  c.fillRect(PANEL.x, sy - 1, PANEL.w, 2);
  c.restore();
}

// ================= 事件相关动画（右侧面板，按节拍分步发展）=================
// 每个视觉签名 (c, bx, anim, seed)：bx.step 是该视觉在本轮节拍内的分步进度
// 0→1，bx.vt 是激活以来秒数，bx.gt 全局时间（待机运动），bx.pulse 拍首脉冲。
const VIS = {
  counter(c, bx, a) {
    const cx = PANEL.cx, cy = 336, R = 104;
    const countDur = Math.max(0.7, Math.min(1.9, bx.runDur * 0.55));
    const bp = easeOut(clamp01(bx.vt / countDur));
    c.strokeStyle = 'rgba(94,140,175,0.30)'; c.lineWidth = 6;
    c.beginPath(); c.arc(cx, cy, R, 0, 6.29); c.stroke();
    c.strokeStyle = GOLD; c.lineCap = 'round';
    c.beginPath(); c.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + 6.283 * bp); c.stroke();
    c.lineCap = 'butt';
    // 环外刻度随节拍逐个点亮
    for (let k = 0; k < 12; k++) {
      const ang = k * Math.PI / 6 - Math.PI / 2;
      const lit = clamp01(bx.step * 12 - k);
      c.fillStyle = lit > 0 ? GOLD : 'rgba(126,150,168,0.45)';
      c.globalAlpha = 0.35 + 0.65 * lit;
      c.beginPath();
      c.arc(cx + Math.cos(ang) * (R + 17), cy + Math.sin(ang) * (R + 17), 2.4 + 1.4 * lit, 0, 6.29);
      c.fill();
    }
    c.globalAlpha = 1;
    // 环上巡游光点
    const oa = bx.gt * 0.9;
    c.fillStyle = CYAN;
    c.beginPath(); c.arc(cx + Math.cos(oa) * R, cy + Math.sin(oa) * R, 4, 0, 6.29); c.fill();
    const dec = a.decimals || 0;
    const v = (a.value || 0) * bp;
    const num = dec ? v.toFixed(dec) : String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    const suffix = a.suffix || '';
    const size = 88;
    c.font = '700 ' + size + 'px ' + FONT;
    const numW = c.measureText(num).width;
    c.font = '700 38px ' + FONT;
    const sufW = suffix ? c.measureText(suffix).width + 8 : 0;
    const scale = Math.min(1, 310 / (numW + sufW)) *
      (1 + 0.02 * bx.pulse + (bp >= 1 ? 0.008 * Math.sin(bx.gt * 2.2) : 0));
    c.save(); c.translate(cx, cy); c.scale(scale, scale);
    c.globalAlpha = rev(bx.vt, 0.1, 0.5);
    c.textBaseline = 'middle';
    c.font = '700 ' + size + 'px ' + FONT; c.fillStyle = INK;
    c.fillText(num, -(numW + sufW) / 2, 2);
    if (suffix) {
      c.font = '700 38px ' + FONT; c.fillStyle = GOLD;
      c.fillText(suffix, -(numW + sufW) / 2 + numW + 8, 16);
    }
    c.restore(); c.globalAlpha = 1;
  },

  bars(c, bx, a) {
    const items = a.items || [];
    const n = items.length;
    const order = a.order && a.order.length === n ? a.order : items.map((_, i) => i);
    const rank = {}; order.forEach((idx, r) => rank[idx] = r);
    const maxV = Math.max(...items.map(i => i.value), 0.0001);
    const x0 = PANEL.x + 24, trackW = PANEL.w - 48, blockH = 68;
    const top = 345 - n * blockH / 2;
    // 基线
    const baseP = sliceP(bx.step, 0, 0.14);
    c.strokeStyle = 'rgba(94,140,175,0.5)'; c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x0, top + n * blockH + 6);
    c.lineTo(x0 + trackW * baseP, top + n * blockH + 6);
    c.stroke();
    items.forEach((it, i) => {
      const y = top + i * blockH;
      const r = rank[i];
      // 第 r 根柱在 step 的对应切片内生长，全部长完约在 step 0.78
      const p = sliceP(bx.step, r * 0.78 / (n + 0.4), r * 0.78 / (n + 0.4) + 0.78 / (n + 0.4) * 1.7);
      const grown = p >= 1;
      const highlight = bx.step > 0.78 &&
        order[Math.min(n - 1, Math.floor((bx.step - 0.78) / 0.22 * n))] === i;
      c.globalAlpha = clamp01(p * 2.2);
      c.font = '400 22px ' + FONT; c.fillStyle = INK_SOFT; c.textBaseline = 'middle';
      c.fillText(it.label, x0, y + 12);
      const pop = grown ? 1 + 0.1 * bx.pulse : 1;
      c.save();
      c.translate(x0 + trackW, y + 12); c.scale(pop, pop);
      c.font = '700 25px ' + FONT; c.fillStyle = highlight ? GOLD : INK;
      const dw = c.measureText(it.display).width;
      c.fillText(it.display, -dw, 0);
      c.restore();
      c.globalAlpha = 1;
      c.fillStyle = 'rgba(50,75,95,0.85)';
      c.beginPath(); c.roundRect(x0, y + 30, trackW, 24, 12); c.fill();
      const w = Math.max(16, it.value / maxV * trackW) * p;
      if (w > 4) {
        c.fillStyle = i === n - 1 ? GOLD : CYAN;
        if (highlight) { c.shadowColor = GOLD; c.shadowBlur = 16; }
        c.beginPath(); c.roundRect(x0, y + 30, w, 24, 12); c.fill();
        c.shadowBlur = 0;
        c.fillStyle = 'rgba(255,255,255,0.9)';
        c.beginPath(); c.arc(x0 + w - 4, y + 42, 3.5 + 1.5 * bx.pulse, 0, 6.29); c.fill();
      }
      // 生长中的柱顶数值气泡点
      if (p > 0 && p < 1) {
        c.fillStyle = 'rgba(214,178,94,0.9)';
        c.beginPath(); c.arc(x0 + w, y + 18, 4, 0, 6.29); c.fill();
      }
    });
  },

  network(c, bx, a, seed) {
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
    // 节点随节拍逐个点亮
    const visFrac = 0.14 + 0.86 * sliceP(bx.step, 0, 0.94);
    const nodeP = nodes.map((_, i) => clamp01(visFrac * n - i));
    if (a.escape) {
      const gap = 0.55 * sliceP(bx.step, 0.26, 0.58);
      c.strokeStyle = 'rgba(214,178,94,0.55)'; c.lineWidth = 2;
      c.setLineDash([7, 8]); c.lineDashOffset = -bx.gt * 9;
      c.beginPath(); c.arc(cx, cy, 118, -0.6 + gap / 2, -0.6 - gap / 2 + 6.283); c.stroke();
      c.setLineDash([]);
    }
    c.strokeStyle = CYAN; c.lineWidth = 1.2;
    for (const [i, j, d] of edges) {
      const vis = Math.min(nodeP[i], nodeP[j]);
      if (vis <= 0) continue;
      c.globalAlpha = vis * 0.42 * (1 - d / 178);
      c.beginPath(); c.moveTo(nodes[i].x, nodes[i].y); c.lineTo(nodes[j].x, nodes[j].y); c.stroke();
    }
    c.globalAlpha = 1;
    if (edges.length) {
      for (let k = 0; k < 7; k++) {
        const e = edges[(k * 5 + 2) % edges.length];
        if (Math.min(nodeP[e[0]], nodeP[e[1]]) < 1) continue;
        const ph = fract(bx.gt * 0.22 + k * 0.31);
        const x = lerp(nodes[e[0]].x, nodes[e[1]].x, ph);
        const y = lerp(nodes[e[0]].y, nodes[e[1]].y, ph);
        c.globalAlpha = Math.sin(ph * Math.PI);
        c.fillStyle = GOLD;
        c.beginPath(); c.arc(x, y, 3.2, 0, 6.29); c.fill();
      }
      c.globalAlpha = 1;
    }
    nodes.forEach((nd, i) => {
      const p = nodeP[i];
      if (p <= 0) return;
      const pop = easeOutBack(p);
      const r = (nd.hub ? 6.5 : 4.5) * pop *
        (1 + 0.18 * Math.sin(bx.gt * 2.1 + nd.ph) + (nd.hub ? 0.35 * bx.pulse : 0));
      c.fillStyle = nd.hub ? GOLD : CYAN;
      c.beginPath(); c.arc(nd.x, nd.y, Math.max(0.1, r), 0, 6.29); c.fill();
      if (p > 0 && p < 1) { // 刚点亮的节点扩散一圈
        c.strokeStyle = 'rgba(34,211,238,' + (0.6 * (1 - p)) + ')'; c.lineWidth = 1.6;
        c.beginPath(); c.arc(nd.x, nd.y, 8 + p * 18, 0, 6.29); c.stroke();
      }
    });
    if (a.escape) {
      const p = easeInOut(sliceP(bx.step, 0.32, 0.74));
      const sx = cx + 26, sy = cy - 18;
      const ex = cx + Math.cos(-0.6) * 176, ey = cy + Math.sin(-0.6) * 176;
      const x = lerp(sx, ex, p), y = lerp(sy, ey, p) - Math.sin(p * Math.PI) * 22;
      c.strokeStyle = 'rgba(214,178,94,0.65)'; c.lineWidth = 2;
      c.setLineDash([4, 6]);
      c.beginPath(); c.moveTo(sx, sy); c.quadraticCurveTo((sx + x) / 2, Math.min(sy, y) - 26, x, y); c.stroke();
      c.setLineDash([]);
      c.fillStyle = GOLD;
      c.beginPath(); c.arc(x, y, 7.5 + 1.5 * bx.pulse, 0, 6.29); c.fill();
      c.strokeStyle = 'rgba(214,178,94,' + (0.55 * (1 - fract(bx.gt * 0.8))) + ')';
      c.beginPath(); c.arc(x, y, 10 + fract(bx.gt * 0.8) * 16, 0, 6.29); c.stroke();
    }
  },

  shield(c, bx, a) {
    const cx = PANEL.cx, cy = 338, w = 192, h = 238;
    const outline = sliceP(bx.step, 0, 0.38);
    const inner = sliceP(bx.step, 0.3, 0.62);
    const check = sliceP(bx.step, 0.6, 0.92);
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
    // 每拍一圈扩散波纹
    if (bx.local >= 0 && bx.local < 0.9) {
      const q = clamp01(bx.local / 0.9);
      c.globalAlpha = 0.45 * (1 - q);
      c.strokeStyle = 'rgba(34,211,238,0.6)'; c.lineWidth = 2;
      c.beginPath(); c.arc(cx, cy, 118 + q * 52, 0, 6.29); c.stroke();
      c.globalAlpha = 1;
    }
    path(1);
    c.fillStyle = 'rgba(34,211,238,' + (0.10 * inner) + ')'; c.fill();
    c.save(); path(1); c.clip();
    if (inner > 0.4) {
      const sy = cy - h / 2 + fract(bx.gt * 0.26) * h;
      c.globalAlpha = clamp01((inner - 0.4) / 0.6);
      c.fillStyle = 'rgba(34,211,238,0.10)'; c.fillRect(cx - w / 2, sy - 15, w, 30);
      c.fillStyle = 'rgba(34,211,238,0.55)'; c.fillRect(cx - w / 2, sy - 1, w, 2);
      c.globalAlpha = 1;
    }
    c.restore();
    path(1);
    c.strokeStyle = CYAN; c.lineWidth = 4; c.lineJoin = 'round';
    c.setLineDash([780, 780]); c.lineDashOffset = (1 - outline) * 780;
    c.stroke(); c.setLineDash([]);
    path(0.78);
    c.strokeStyle = 'rgba(214,178,94,' + (0.55 * inner) + ')'; c.lineWidth = 2; c.stroke();
    if (check > 0) {
      c.strokeStyle = GOLD; c.lineWidth = 10; c.lineCap = 'round'; c.lineJoin = 'round';
      c.setLineDash([160, 160]); c.lineDashOffset = (1 - check) * 160;
      c.beginPath();
      c.moveTo(cx - 44, cy + 4); c.lineTo(cx - 15, cy + 34); c.lineTo(cx + 50, cy - 38);
      c.stroke(); c.setLineDash([]); c.lineCap = 'butt';
    }
  },

  lock(c, bx, a) {
    const cx = PANEL.cx;
    const bodyP = sliceP(bx.step, 0, 0.22);
    const close = easeInOut(sliceP(bx.step, 0.2, 0.52));
    const keyP = sliceP(bx.step, 0.48, 0.68);
    const bodyY = 336, bodyW = 168, bodyH = 130;
    c.save();
    c.globalAlpha = bodyP;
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
    c.save();
    c.globalAlpha = bodyP;
    c.translate(0, (1 - bodyP) * 22);
    c.fillStyle = '#16324f';
    c.beginPath(); c.roundRect(cx - bodyW / 2, bodyY, bodyW, bodyH, 18); c.fill();
    c.strokeStyle = 'rgba(94,140,175,0.65)'; c.lineWidth = 2;
    c.beginPath(); c.roundRect(cx - bodyW / 2, bodyY, bodyW, bodyH, 18); c.stroke();
    c.save();
    c.beginPath(); c.roundRect(cx - bodyW / 2, bodyY, bodyW, bodyH, 18); c.clip();
    if (keyP > 0.3) {
      const sy = bodyY + fract(bx.gt * 0.3) * bodyH;
      c.fillStyle = 'rgba(34,211,238,0.10)'; c.fillRect(cx - bodyW / 2, sy - 13, bodyW, 26);
      c.fillStyle = 'rgba(34,211,238,0.5)'; c.fillRect(cx - bodyW / 2, sy - 1, bodyW, 2);
    }
    c.restore();
    if (keyP > 0) {
      const ks = easeOutBack(keyP) * (1 + 0.12 * bx.pulse);
      c.save();
      c.translate(cx, bodyY + 54); c.scale(ks, ks);
      c.fillStyle = GOLD;
      c.beginPath(); c.arc(0, 0, 15, 0, 6.29); c.fill();
      c.beginPath();
      c.moveTo(-8, 8); c.lineTo(8, 8); c.lineTo(12, 44); c.lineTo(-12, 44);
      c.closePath(); c.fill();
      c.restore();
    }
    c.restore();
    c.globalAlpha = 1;
    // 锁梁合上那一拍的脉冲圈
    if (close >= 1 && bx.local >= 0 && bx.local < 0.7) {
      const q = clamp01(bx.local / 0.7);
      c.strokeStyle = 'rgba(214,178,94,' + (0.6 * (1 - q)) + ')'; c.lineWidth = 2.5;
      c.beginPath(); c.arc(cx + 54, bodyY + 6, 8 + q * 36, 0, 6.29); c.stroke();
    }
  },

  robot(c, bx, a) {
    const cx = PANEL.cx, groundY = 514;
    const bp = rev(bx.vt, 0.05, 0.8);
    const rise = (1 - bp) * 38;
    const gt = bx.gt;
    // 动作序列：每拍换一个动作，拍首 38% 时间内平滑过渡
    const seqs = {
      wave: ['wave', 'point', 'cheer', 'wave'],
      walk: ['walk', 'point', 'wave', 'walk'],
      duck: ['duckwalk', 'peck', 'flap', 'duckwalk'],
    };
    const seq = seqs[a.pose] || seqs.walk;
    const act = seq[bx.beatInRun % seq.length];
    const prevAct = bx.beatInRun === 0 ? act : seq[(bx.beatInRun - 1) % seq.length];
    const blend = easeOut(clamp01(bx.prog / 0.38));
    const poseParams = (name) => {
      switch (name) {
        case 'wave': return {armR: [-2.42, -2.42 + Math.sin(gt * 6.2) * 0.48],
          armL: [-0.16, 0.06], headTilt: 0.06, bob: Math.sin(gt * 1.8) * 3, legAmp: 0};
        case 'point': return {armR: [-1.42, -1.5], armL: [-0.2, 0.02],
          headTilt: 0.14, bob: Math.sin(gt * 1.8) * 2, legAmp: 0};
        case 'cheer': return {armR: [-2.62, -2.5], armL: [2.62, 2.5],
          headTilt: 0, bob: -Math.abs(Math.sin(gt * 5.2)) * 9, legAmp: 0};
        case 'walk': return {armR: null, armL: null, headTilt: 0,
          bob: -Math.abs(Math.sin(gt * 5.4)) * 5, legAmp: 1};
        default: return {armR: [-0.16, 0.06], armL: [0.16, -0.06],
          headTilt: 0, bob: Math.sin(gt * 1.8) * 3, legAmp: 0};
      }
    };
    c.save();
    c.globalAlpha = bp;
    if (a.booths) {
      const bpp = rev(bx.vt, 0.1, 0.9);
      [PANEL.x + 26, PANEL.x + PANEL.w - 112].forEach((bxPos, k) => {
        const lit = sliceP(bx.step, 0.08 + k * 0.34, 0.4 + k * 0.34);
        c.globalAlpha = bp * bpp;
        c.fillStyle = 'rgba(22,50,79,' + (0.35 + 0.4 * lit) + ')';
        c.beginPath(); c.roundRect(bxPos, 316, 86, 198, 10); c.fill();
        c.strokeStyle = lit > 0.5 ? 'rgba(214,178,94,0.75)' : 'rgba(94,140,175,0.4)';
        c.lineWidth = 1.5;
        c.beginPath(); c.roundRect(bxPos, 316, 86, 198, 10); c.stroke();
        c.fillStyle = GOLD;
        c.globalAlpha = bp * bpp * (0.25 + 0.75 * lit);
        c.fillRect(bxPos, 316, 86, 7);
        c.fillStyle = 'rgba(160,220,245,' + (0.25 + 0.65 * lit) + ')';
        c.beginPath(); c.arc(bxPos + 43, 366, 5 + 2 * lit * bx.pulse, 0, 6.29); c.fill();
        if (a.boothLabels && a.boothLabels[k]) {
          c.globalAlpha = bp * lit;
          c.font = '700 21px ' + FONT; c.fillStyle = INK_SOFT; c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillText(a.boothLabels[k], bxPos + 43, 402);
          c.textAlign = 'left';
        }
      });
      c.globalAlpha = bp;
    }
    const cur = poseParams(act), prev = poseParams(prevAct);
    const legAmp = lerp(prev.legAmp, cur.legAmp, blend);
    // 地面（行走时虚线流动，站立时淡出）
    c.strokeStyle = 'rgba(94,140,175,' + (0.18 + 0.3 * legAmp) + ')'; c.lineWidth = 2;
    c.setLineDash([10, 12]);
    c.lineDashOffset = -gt * 95;
    c.beginPath(); c.moveTo(PANEL.x + 30, groundY + 4); c.lineTo(PANEL.x + PANEL.w - 30, groundY + 4); c.stroke();
    c.setLineDash([]);
    const blink = fract(gt / 3.4) < 0.035 ? 0.12 : 1;
    const bodyFill = '#1d3f5e', bodyStroke = 'rgba(140,190,225,0.55)';
    if (a.pose === 'duck') {
      const duckParams = (name) => {
        switch (name) {
          case 'peck': return {headDip: 0.5 + 0.5 * Math.sin(gt * 4.4), wingAmp: 0.1, hop: 0, bobAmp: 2};
          case 'flap': return {headDip: 0, wingAmp: 0.85, hop: Math.abs(Math.sin(gt * 6.4)) * 13, bobAmp: 3};
          default: return {headDip: 0, wingAmp: 0.22, hop: 0, bobAmp: 5};
        }
      };
      const dc = duckParams(act), dp = duckParams(prevAct);
      const headDip = lerp(dp.headDip, dc.headDip, blend);
      const wingAmp = lerp(dp.wingAmp, dc.wingAmp, blend);
      const hop = lerp(dp.hop, dc.hop, blend);
      const bobAmp = lerp(dp.bobAmp, dc.bobAmp, blend);
      const bob = Math.abs(Math.sin(gt * 7)) * bobAmp;
      c.fillStyle = 'rgba(0,0,0,0.35)';
      c.beginPath(); c.ellipse(cx, groundY + 2, 76, 11, 0, 0, 6.29); c.fill();
      c.save();
      c.translate(cx, groundY - 44 + rise - hop);
      c.rotate(Math.sin(gt * 7) * 0.055 + headDip * 0.1);
      c.fillStyle = GOLD;
      for (const s of [-1, 1]) {
        const fy = Math.max(0, Math.sin(gt * 7 + (s > 0 ? Math.PI : 0))) * -9 * (bobAmp / 5);
        c.beginPath(); c.roundRect(s * 26 - 17, 34 + fy, 36, 11, 5); c.fill();
      }
      c.fillStyle = bodyFill; c.strokeStyle = bodyStroke; c.lineWidth = 2;
      c.beginPath(); c.ellipse(0, -52 - bob, 76, 58, 0, 0, 6.29); c.fill(); c.stroke();
      c.fillStyle = 'rgba(199,214,226,0.20)';
      c.beginPath(); c.ellipse(10, -38 - bob, 46, 36, 0, 0, 6.29); c.fill();
      c.save();
      c.translate(-16, -66 - bob); c.rotate(-0.35 + Math.sin(gt * 7) * wingAmp);
      c.fillStyle = '#26506f'; c.strokeStyle = bodyStroke;
      c.beginPath(); c.ellipse(0, 0, 40, 20, 0.5, 0, 6.29); c.fill(); c.stroke();
      c.restore();
      // 头（peck 时前探下啄）
      c.save();
      c.translate(headDip * 16, headDip * 22);
      c.fillStyle = '#26506f'; c.strokeStyle = bodyStroke;
      c.beginPath(); c.arc(46, -138 - bob, 41, 0, 6.29); c.fill(); c.stroke();
      c.fillStyle = GOLD;
      c.beginPath();
      c.moveTo(78, -140 - bob); c.quadraticCurveTo(112, -132 - bob, 80, -120 - bob);
      c.quadraticCurveTo(72, -130 - bob, 78, -140 - bob);
      c.fill();
      c.fillStyle = CYAN;
      c.beginPath(); c.ellipse(56, -146 - bob, 5.5, 5.5 * blink, 0, 0, 6.29); c.fill();
      c.strokeStyle = '#9fc6e2'; c.lineWidth = 3.5; c.lineCap = 'round';
      c.beginPath(); c.moveTo(38, -176 - bob); c.lineTo(32, -198 - bob); c.stroke();
      c.lineCap = 'butt';
      c.fillStyle = GOLD;
      c.globalAlpha = bp * (0.55 + 0.45 * Math.sin(gt * 4) + 0.3 * bx.pulse);
      c.beginPath(); c.arc(32, -202 - bob, 6, 0, 6.29); c.fill();
      c.globalAlpha = bp;
      c.restore();
      // 相机取景框（flap 拍出现，表示感知/问答）
      if (act === 'flap' || prevAct === 'flap') {
        const fp = act === 'flap' ? blend : 1 - blend;
        c.strokeStyle = 'rgba(34,211,238,' + (0.75 * fp) + ')'; c.lineWidth = 2.6;
        const fx = 118, fy = 128, arm = 20, fcy = -104 - bob;
        for (const [sx, sy] of [[-1,-1],[1,-1],[-1,1],[1,1]]) {
          c.beginPath();
          c.moveTo(sx * fx - sx * arm, fcy + sy * fy);
          c.lineTo(sx * fx, fcy + sy * fy);
          c.lineTo(sx * fx, fcy + sy * fy - sy * arm);
          c.stroke();
        }
      }
      c.restore();
      c.restore();
      return;
    }
    // 人形机器人
    const bob = lerp(prev.bob, cur.bob, blend);
    const headTilt = lerp(prev.headTilt, cur.headTilt, blend);
    const hipY = 408 + bob + rise, shoulderY = 324 + bob + rise, headCY = 254 + bob + rise;
    c.fillStyle = 'rgba(0,0,0,0.35)';
    c.beginPath(); c.ellipse(cx, groundY + 2, 80, 11, 0, 0, 6.29); c.fill();
    const limb = (x, y, ang, len, wdt, color) => {
      const ex = x + Math.sin(ang) * len, ey = y + Math.cos(ang) * len;
      c.strokeStyle = color; c.lineWidth = wdt; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x, y); c.lineTo(ex, ey); c.stroke();
      c.lineCap = 'butt';
      return [ex, ey];
    };
    const legPhase = gt * 5.4;
    for (const s of [-1, 1]) {
      const hipX = cx + s * 26;
      const ph = legPhase + (s > 0 ? Math.PI : 0);
      const thigh = s * 0.07 + Math.sin(ph) * 0.58 * legAmp;
      const shin = thigh - Math.max(0, Math.sin(ph - 0.7)) * 0.85 * legAmp;
      const knee = limb(hipX, hipY, thigh, 52, 17, '#26506f');
      const foot = limb(knee[0], knee[1], shin, 50, 14, '#1d3f5e');
      c.fillStyle = bodyStroke;
      c.beginPath(); c.arc(knee[0], knee[1], 8, 0, 6.29); c.fill();
      c.fillStyle = '#2c587e';
      c.beginPath(); c.roundRect(foot[0] - 13, foot[1] - 4, 34, 11, 5); c.fill();
    }
    c.fillStyle = bodyFill; c.strokeStyle = bodyStroke; c.lineWidth = 2;
    c.beginPath(); c.roundRect(cx - 57, 300 + bob + rise, 114, 108, 20); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(214,178,94,0.7)'; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(cx - 57, 392 + bob + rise); c.lineTo(cx + 57, 392 + bob + rise); c.stroke();
    const chestPulse = 0.65 + 0.35 * Math.sin(gt * 3.2);
    c.fillStyle = 'rgba(34,211,238,' + chestPulse + ')';
    c.beginPath(); c.arc(cx, 346 + bob + rise, 13, 0, 6.29); c.fill();
    c.strokeStyle = GOLD; c.lineWidth = 2.5;
    c.beginPath(); c.arc(cx, 346 + bob + rise, 19 + 5 * bx.pulse, 0, 6.29); c.stroke();
    const armAngles = (params, s) => {
      const key = s > 0 ? 'armR' : 'armL';
      if (params[key]) return params[key];
      const ph = legPhase + (s > 0 ? 0 : Math.PI); // walk 摆臂
      const upper = Math.sin(ph) * 0.52;
      return [upper, upper - 0.35];
    };
    for (const s of [-1, 1]) {
      const shX = cx + s * 63;
      const pa = armAngles(prev, s), ca = armAngles(cur, s);
      const upper = lerp(pa[0], ca[0], blend), fore = lerp(pa[1], ca[1], blend);
      const elbow = limb(shX, shoulderY, upper, 52, 15, '#26506f');
      const hand = limb(elbow[0], elbow[1], fore, 48, 12, '#1d3f5e');
      c.fillStyle = bodyStroke;
      c.beginPath(); c.arc(shX, shoulderY, 10, 0, 6.29); c.fill();
      c.beginPath(); c.arc(elbow[0], elbow[1], 7.5, 0, 6.29); c.fill();
      c.fillStyle = GOLD;
      c.beginPath(); c.arc(hand[0], hand[1], 8, 0, 6.29); c.fill();
      if (act === 'point' && s > 0) { // 指向光束
        c.strokeStyle = 'rgba(214,178,94,' + (0.55 * blend) + ')';
        c.lineWidth = 2; c.setLineDash([4, 7]); c.lineDashOffset = -gt * 26;
        c.beginPath(); c.moveTo(hand[0] + 8, hand[1]);
        c.lineTo(PANEL.x + PANEL.w - 26, hand[1] - 8); c.stroke();
        c.setLineDash([]);
      }
    }
    c.save();
    c.translate(cx, headCY + 41);
    c.rotate(headTilt);
    c.translate(-cx, -(headCY + 41));
    c.strokeStyle = '#9fc6e2'; c.lineWidth = 4; c.lineCap = 'round';
    c.beginPath(); c.moveTo(cx, headCY - 40); c.lineTo(cx, headCY - 64); c.stroke();
    c.lineCap = 'butt';
    c.fillStyle = GOLD;
    c.globalAlpha = bp * (0.55 + 0.45 * Math.sin(gt * 4) + 0.3 * bx.pulse);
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
    c.restore();
  },

  orbit(c, bx, a, seed) {
    const cx = PANEL.cx, cy = 348;
    const rnd = mulberry(seed * 3313 + 7);
    const starP = sliceP(bx.step, 0, 0.2);
    for (let i = 0; i < 46; i++) {
      const x = PANEL.x + 18 + rnd() * (PANEL.w - 36);
      const y = 172 + rnd() * 348;
      const ph = rnd() * 6.28;
      c.globalAlpha = (0.25 + 0.6 * Math.abs(Math.sin(bx.gt * 1.6 + ph))) * starP;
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
    const ringP = sliceP(bx.step, 0.08, 0.38);
    c.save();
    c.translate(cx, cy); c.rotate(rot);
    c.strokeStyle = 'rgba(34,211,238,' + (0.55 * ringP) + ')';
    c.lineWidth = 1.8; c.setLineDash([6, 7]); c.lineDashOffset = -bx.gt * 16;
    c.beginPath(); c.ellipse(0, 0, rx, ry, 0, 0, 6.29 * ringP); c.stroke();
    c.setLineDash([]);
    c.strokeStyle = 'rgba(214,178,94,' + (0.45 * ringP) + ')'; c.lineWidth = 3;
    c.beginPath(); c.ellipse(0, 0, 80, 21, 0, Math.PI, 6.29); c.stroke();
    c.restore();
    const pp = easeOutBack(sliceP(bx.step, 0, 0.22));
    c.save(); c.translate(cx, cy); c.scale(Math.max(0.01, pp), Math.max(0.01, pp));
    const pg = c.createRadialGradient(-16, -18, 6, 0, 0, 48);
    pg.addColorStop(0, '#7dd3fc'); pg.addColorStop(0.55, '#2b7fb8'); pg.addColorStop(1, '#123f63');
    c.fillStyle = pg;
    c.beginPath(); c.arc(0, 0, 45, 0, 6.29); c.fill();
    c.strokeStyle = 'rgba(160,220,245,0.35)'; c.lineWidth = 1.6;
    c.beginPath(); c.ellipse(0, 6, 45, 13, 0, 0.25, Math.PI - 0.25); c.stroke();
    c.beginPath(); c.ellipse(0, -12, 40, 11, 0, 0.4, Math.PI - 0.4); c.stroke();
    c.restore();
    c.save();
    c.translate(cx, cy); c.rotate(rot);
    c.strokeStyle = 'rgba(214,178,94,' + (0.8 * ringP) + ')'; c.lineWidth = 3;
    c.beginPath(); c.ellipse(0, 0, 80, 21, 0, 0, Math.PI); c.stroke();
    c.restore();
    // 卫星在 step 0.4 后发射入轨，之后持续绕行；每拍发一圈信号
    const satAlpha = sliceP(bx.step, 0.4, 0.55);
    if (satAlpha > 0) {
      const th = -0.8 + bx.vt * 0.52;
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
      if (bx.local >= 0 && bx.local < 0.8) { // 信号波
        const q = clamp01(bx.local / 0.8);
        c.strokeStyle = 'rgba(214,178,94,' + (0.65 * (1 - q)) + ')'; c.lineWidth = 2;
        c.beginPath(); c.arc(sp[0], sp[1], 12 + q * 34, 0, 6.29); c.stroke();
        c.strokeStyle = 'rgba(34,211,238,' + (0.4 * (1 - q)) + ')';
        c.setLineDash([3, 6]);
        c.beginPath(); c.moveTo(sp[0], sp[1]); c.lineTo(cx, cy); c.stroke();
        c.setLineDash([]);
      }
      c.save();
      c.translate(sp[0], sp[1]); c.rotate(ang); c.scale(depth, depth);
      c.fillStyle = '#1d4ed8'; c.strokeStyle = 'rgba(125,211,252,0.8)'; c.lineWidth = 1.2;
      c.beginPath(); c.roundRect(-46, -7, 32, 14, 3); c.fill(); c.stroke();
      c.beginPath(); c.roundRect(14, -7, 32, 14, 3); c.fill(); c.stroke();
      c.fillStyle = '#dbeafe'; c.strokeStyle = 'rgba(94,140,175,0.8)';
      c.beginPath(); c.roundRect(-15, -10, 30, 20, 5); c.fill(); c.stroke();
      c.fillStyle = GOLD;
      c.globalAlpha = satAlpha * (0.4 + 0.6 * Math.abs(Math.sin(bx.gt * 4.5)));
      c.beginPath(); c.arc(0, -13, 3.4, 0, 6.29); c.fill();
      c.restore();
      c.globalAlpha = 1;
      // 第二个小节点（step 后段出现）
      const nodeP = sliceP(bx.step, 0.72, 0.88);
      if (nodeP > 0) {
        const np = pos(th + Math.PI);
        c.globalAlpha = nodeP;
        c.fillStyle = GOLD;
        c.beginPath(); c.arc(np[0], np[1], 5.5, 0, 6.29); c.fill();
        c.strokeStyle = 'rgba(214,178,94,0.5)'; c.lineWidth = 1.6;
        c.setLineDash([3, 6]);
        c.beginPath(); c.moveTo(np[0], np[1]); c.lineTo(sp[0], sp[1]); c.stroke();
        c.setLineDash([]);
        c.globalAlpha = 1;
      }
    }
  },

  chips(c, bx, a) {
    const items = a.items || [];
    const n = items.length;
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
    const chipP = i => clamp01(bx.step * (n + 0.4) / 0.92 - i);
    c.lineWidth = 1.4;
    for (let i = 0; i + 1 < centers.length; i++) {
      const lp = clamp01(chipP(i + 1) * 1.4);
      if (lp <= 0) continue;
      c.strokeStyle = 'rgba(34,211,238,' + (0.35 * lp) + ')';
      c.beginPath(); c.moveTo(centers[i][0], centers[i][1]);
      c.lineTo(lerp(centers[i][0], centers[i + 1][0], lp),
               lerp(centers[i][1], centers[i + 1][1], lp));
      c.stroke();
    }
    const latest = Math.min(n - 1, Math.floor(bx.step * n));
    items.forEach((s, i) => {
      const p = chipP(i);
      if (p <= 0) return;
      const sc = easeOutBack(p) * (i === latest ? 1 + 0.05 * bx.pulse : 1);
      const [ccx, ccy] = centers[i];
      const fy = Math.sin(bx.gt * 1.6 + i * 1.3) * 3;
      c.save();
      c.translate(ccx, ccy + fy); c.scale(sc, sc);
      c.globalAlpha = clamp01(p * 1.6);
      c.fillStyle = 'rgba(22,50,79,0.92)';
      c.beginPath(); c.roundRect(-widths[i] / 2, -23, widths[i], 46, 23); c.fill();
      c.strokeStyle = i === latest ? GOLD : 'rgba(34,211,238,0.6)';
      c.lineWidth = i === latest ? 2.4 : 1.8;
      c.beginPath(); c.roundRect(-widths[i] / 2, -23, widths[i], 46, 23); c.stroke();
      c.font = '700 25px ' + FONT; c.fillStyle = INK;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(s, 0, 1);
      c.restore();
    });
    c.globalAlpha = 1; c.textAlign = 'left';
  },

  cube(c, bx, a) {
    const cx = PANEL.cx, cy = 340;
    const bp = easeOutBack(sliceP(bx.step, 0, 0.3));
    const S = 84 * Math.max(0.01, bp);
    const rotY = bx.gt * 0.55, rotX = 0.52 + Math.sin(bx.gt * 0.4) * 0.16;
    const verts = [];
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) verts.push([x, y, z]);
    const proj = (scale) => verts.map(([x, y, z]) => {
      const x1 = x * Math.cos(rotY) + z * Math.sin(rotY);
      const z1 = -x * Math.sin(rotY) + z * Math.cos(rotY);
      const y2 = y * Math.cos(rotX) - z1 * Math.sin(rotX);
      const z2 = y * Math.sin(rotX) + z1 * Math.cos(rotX);
      return [cx + x1 * S * 0.72 * scale, cy + y2 * S * 0.72 * scale, z2];
    });
    const P = proj(1);
    const faces = [[0,1,3,2],[4,5,7,6],[0,1,5,4],[2,3,7,6],[0,2,6,4],[1,3,7,5]];
    const sorted = faces.map(f => [f, f.reduce((s, i) => s + P[i][2], 0) / 4])
      .sort((p, q) => p[1] - q[1]);
    const faceP = sliceP(bx.step, 0.38, 0.7);
    for (const [f, z] of sorted.slice(3)) {
      c.fillStyle = 'rgba(34,211,238,' + (faceP * (0.05 + 0.05 * (z + 1.7) / 3.4)) + ')';
      c.beginPath();
      f.forEach((vi, k) => k ? c.lineTo(P[vi][0], P[vi][1]) : c.moveTo(P[vi][0], P[vi][1]));
      c.closePath(); c.fill();
    }
    // 边逐条描出
    const edges = [[0,1],[2,3],[4,5],[6,7],[0,2],[1,3],[4,6],[5,7],[0,4],[1,5],[2,6],[3,7]];
    c.strokeStyle = 'rgba(34,211,238,0.9)'; c.lineWidth = 2.2; c.lineJoin = 'round';
    edges.forEach(([i, j], k) => {
      const p = sliceP(bx.step, 0.04 + k * 0.028, 0.42 + k * 0.028);
      if (p <= 0) return;
      c.beginPath(); c.moveTo(P[i][0], P[i][1]);
      c.lineTo(lerp(P[i][0], P[j][0], p), lerp(P[i][1], P[j][1], p));
      c.stroke();
    });
    // 内芯立方体后段出现
    const innerP = sliceP(bx.step, 0.62, 0.9);
    if (innerP > 0) {
      const Pi = proj(0.45 * easeOutBack(innerP));
      c.strokeStyle = 'rgba(214,178,94,0.85)'; c.lineWidth = 1.8;
      for (const [i, j] of edges) {
        c.beginPath(); c.moveTo(Pi[i][0], Pi[i][1]); c.lineTo(Pi[j][0], Pi[j][1]); c.stroke();
      }
    }
    P.forEach((p, i) => {
      c.fillStyle = i % 2 ? GOLD : CYAN;
      c.beginPath(); c.arc(p[0], p[1], 3.6 + 1.6 * bx.pulse, 0, 6.29); c.fill();
    });
    c.strokeStyle = 'rgba(126,150,168,0.5)'; c.lineWidth = 1.4;
    c.setLineDash([3, 6]);
    c.beginPath(); c.moveTo(cx, cy + S * 0.95); c.lineTo(cx, 476); c.stroke();
    c.setLineDash([]);
    c.fillStyle = 'rgba(0,0,0,0.32)';
    c.beginPath(); c.ellipse(cx, 482, 72, 10, 0, 0, 6.29); c.fill();
    const bracketP = sliceP(bx.step, 0.08, 0.5);
    const fx = lerp(150, 128, bracketP), fy = lerp(150, 128, bracketP), arm = 22;
    c.strokeStyle = 'rgba(214,178,94,' + (0.3 + 0.4 * bracketP) + ')'; c.lineWidth = 2.4;
    for (const [sx, sy] of [[-1,-1],[1,-1],[-1,1],[1,1]]) {
      c.beginPath();
      c.moveTo(cx + sx * fx - sx * arm, cy + sy * fy);
      c.lineTo(cx + sx * fx, cy + sy * fy);
      c.lineTo(cx + sx * fx, cy + sy * fy - sy * arm);
      c.stroke();
    }
  },

  tag(c, bx, a) {
    const cx = PANEL.cx - 112, anchorY = 196;
    const dropP = sliceP(bx.step, 0, 0.25);
    const stampP = sliceP(bx.step, 0.25, 0.45);
    const ang = Math.sin(bx.gt * 1.7) * 0.115 * (0.45 + 0.55 * Math.exp(-bx.vt * 0.22));
    const stringLen = 96;
    const holeX = cx + Math.sin(ang) * stringLen;
    const holeY = anchorY + Math.cos(ang) * stringLen + (1 - dropP) * -34;
    c.globalAlpha = dropP;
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
    c.fillStyle = '#14304d'; c.strokeStyle = GOLD; c.lineWidth = 2.6; c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(0, 0); c.lineTo(40, -60); c.lineTo(226, -60);
    c.quadraticCurveTo(240, -60, 240, -44); c.lineTo(240, 44);
    c.quadraticCurveTo(240, 60, 226, 60); c.lineTo(40, 60);
    c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#0b1d33'; c.strokeStyle = GOLD; c.lineWidth = 2.2;
    c.beginPath(); c.arc(17, 0, 9, 0, 6.29); c.fill(); c.stroke();
    if (stampP > 0) {
      const sc = 1.5 - 0.5 * easeOutBack(stampP);
      c.save();
      c.translate(140, -8); c.scale(sc, sc);
      c.globalAlpha = dropP * clamp01(stampP * 1.8);
      c.font = '700 37px ' + FONT; c.fillStyle = INK;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(a.text || '', 0, 0);
      c.restore();
    }
    const lw = 118 * sliceP(bx.step, 0.45, 0.65);
    c.globalAlpha = dropP;
    c.fillStyle = GOLD;
    c.beginPath(); c.roundRect(140 - lw / 2, 24, lw, 4, 2); c.fill();
    c.restore();
    // 金币逐枚弹出（后段节拍）
    const coinPos = [[PANEL.x + 52, 452], [PANEL.x + 108, 486], [PANEL.x + PANEL.w - 56, 462]];
    coinPos.forEach(([x, y], k) => {
      const p = sliceP(bx.step, 0.58 + k * 0.14, 0.74 + k * 0.14);
      if (p <= 0) return;
      const sc = easeOutBack(p);
      const fy = Math.sin(bx.gt * 2.2 + k * 1.7) * 4;
      c.save();
      c.translate(x, y + fy); c.scale(sc, sc);
      c.globalAlpha = clamp01(p * 1.7);
      c.fillStyle = GOLD;
      c.beginPath(); c.arc(0, 0, 19, 0, 6.29); c.fill();
      c.strokeStyle = 'rgba(11,29,51,0.55)'; c.lineWidth = 2;
      c.beginPath(); c.arc(0, 0, 14.5, 0, 6.29); c.stroke();
      c.fillStyle = '#0b1d33';
      c.font = '700 19px ' + FONT; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('¥', 0, 1);
      c.restore();
    });
    c.globalAlpha = 1; c.textAlign = 'left';
  },

  columns(c, bx, a) {
    const cx = PANEL.cx;
    c.lineCap = 'round';
    const p1 = sliceP(bx.step, 0, 0.24);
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
    const orbP = sliceP(bx.step, 0.2, 0.36);
    c.fillStyle = GOLD;
    c.globalAlpha = orbP * (0.65 + 0.35 * Math.sin(bx.gt * 3) + 0.3 * bx.pulse);
    c.beginPath(); c.arc(cx, 264, 7.5 + 2 * bx.pulse, 0, 6.29); c.fill();
    c.globalAlpha = 1;
    // 檐部双线
    const p2 = sliceP(bx.step, 0.22, 0.38);
    c.strokeStyle = '#9fc6e2'; c.lineWidth = 3.4;
    for (const y of [296, 308]) {
      c.beginPath(); c.moveTo(cx - 112 * p2, y); c.lineTo(cx + 112 * p2, y); c.stroke();
    }
    // 立柱逐根升起
    [-84, -28, 28, 84].forEach((dx, i) => {
      const p = sliceP(bx.step, 0.38 + i * 0.11, 0.62 + i * 0.11);
      if (p <= 0) return;
      const x = cx + dx, topY = 320, botY = 446;
      c.strokeStyle = '#cfe9f7'; c.lineWidth = 9;
      c.beginPath(); c.moveTo(x, topY); c.lineTo(x, lerp(topY, botY, p)); c.stroke();
      c.fillStyle = GOLD;
      c.fillRect(x - 11, topY - 7, 22, 6);
      if (p >= 1) c.fillRect(x - 11, botY, 22, 6);
    });
    const p3 = sliceP(bx.step, 0.8, 0.96);
    c.strokeStyle = '#9fc6e2'; c.lineWidth = 3.4;
    c.beginPath(); c.moveTo(cx - 122 * p3, 462); c.lineTo(cx + 122 * p3, 462); c.stroke();
    c.beginPath(); c.moveTo(cx - 138 * p3, 480); c.lineTo(cx + 138 * p3, 480); c.stroke();
    // 建成后每拍一道光从山花扫下
    if (bx.step > 0.85 && bx.local >= 0 && bx.local < 0.8) {
      const q = clamp01(bx.local / 0.8);
      const sy = 230 + q * 250;
      c.fillStyle = 'rgba(214,178,94,' + (0.14 * (1 - q)) + ')';
      c.fillRect(cx - 130, sy - 12, 260, 24);
    }
    c.lineCap = 'butt';
  },

  wave(c, bx, a) {
    const build = sliceP(bx.step, 0, 0.3);
    const n = 19, bw = 11, gap = 6;
    const totalW = n * bw + (n - 1) * gap;
    const x0 = PANEL.cx - totalW / 2, cy = 345;
    // 每拍换一个“语调”相位，拍首平滑切换；播放头随拍内进度扫过
    const phase = bx.beatInRun * 1.7 + bx.prog * 0.9;
    const headX = x0 + bx.prog * totalW;
    for (let i = 0; i < n; i++) {
      const bxPos = x0 + i * (bw + gap);
      const near = Math.exp(-Math.pow((bxPos + bw / 2 - headX) / 46, 2));
      const env = 0.5 + 0.5 * Math.sin(bx.gt * 0.9 + i * 0.3 + phase);
      const h = (20 + 78 * Math.abs(Math.sin(bx.gt * 2.6 + i * 0.62 + phase)) * env
                 + 34 * near) * build;
      const t = Math.abs(i - (n - 1) / 2) / ((n - 1) / 2);
      c.fillStyle = near > 0.55 ? GOLD : (t < 0.34 ? GOLD : CYAN);
      c.globalAlpha = 0.55 + 0.45 * near;
      c.beginPath(); c.roundRect(bxPos, cy - h / 2, bw, h, 5.5); c.fill();
      c.globalAlpha = 0.14;
      c.beginPath(); c.roundRect(bxPos, cy + h / 2 + 10, bw, h * 0.42, 5.5); c.fill();
      c.globalAlpha = 1;
    }
    c.strokeStyle = 'rgba(126,150,168,0.4)'; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(x0 - 14, cy); c.lineTo(x0 + totalW + 14, cy); c.stroke();
    // 播放头竖线
    c.strokeStyle = 'rgba(214,178,94,0.55)'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(headX, cy - 96); c.lineTo(headX, cy + 96); c.stroke();
  },

  doc(c, bx, a, seed) {
    const cx = PANEL.cx;
    const bp = sliceP(bx.step, 0, 0.2);
    const px = cx - 72, py = 210 + (1 - bp) * 26, pw = 144, ph = 192;
    c.globalAlpha = bp * 0.4;
    c.strokeStyle = 'rgba(140,190,225,0.7)'; c.lineWidth = 2;
    c.beginPath(); c.roundRect(px - 15, py + 14, pw, ph, 10); c.stroke();
    c.globalAlpha = bp;
    c.fillStyle = 'rgba(234,242,248,0.96)';
    c.beginPath(); c.roundRect(px, py, pw, ph, 10); c.fill();
    c.fillStyle = '#b9cddd';
    c.beginPath();
    c.moveTo(px + pw - 30, py); c.lineTo(px + pw, py + 30); c.lineTo(px + pw - 30, py + 30);
    c.closePath(); c.fill();
    const widths = [88, 104, 76, 98, 62, 90, 70];
    widths.forEach((w, i) => {
      const p = sliceP(bx.step, 0.14 + i * 0.075, 0.3 + i * 0.075);
      if (p <= 0) return;
      c.fillStyle = i === 0 ? '#2b7fb8' : '#5b7a94';
      c.beginPath(); c.roundRect(px + 18, py + 30 + i * 21, w * p, i === 0 ? 10 : 7.5, 3.5); c.fill();
    });
    c.save();
    c.beginPath(); c.roundRect(px, py, pw, ph, 10); c.clip();
    if (bx.step > 0.25) {
      const sy = py + 12 + fract(bx.gt * 0.22) * (ph - 24);
      c.fillStyle = 'rgba(34,211,238,0.16)'; c.fillRect(px, sy - 13, pw, 26);
      c.fillStyle = 'rgba(34,211,238,0.85)'; c.fillRect(px, sy - 1.2, pw, 2.4);
    }
    c.restore();
    // 转换箭头 + 输出页（后段节拍）
    const outP = sliceP(bx.step, 0.6, 0.86);
    if (outP > 0) {
      const ax = px + pw + 16, ay = py + ph / 2;
      c.strokeStyle = GOLD; c.lineWidth = 4; c.lineCap = 'round';
      c.globalAlpha = outP;
      c.beginPath(); c.moveTo(ax, ay); c.lineTo(ax + 34 * outP, ay); c.stroke();
      c.beginPath();
      c.moveTo(ax + 34 * outP, ay); c.lineTo(ax + 34 * outP - 11, ay - 8);
      c.moveTo(ax + 34 * outP, ay); c.lineTo(ax + 34 * outP - 11, ay + 8);
      c.stroke();
      c.lineCap = 'butt';
      const ox = px + pw + 62, oy = py + 26;
      c.save();
      c.translate(ox + 44, oy + 70);
      c.scale(Math.max(0.01, easeOutBack(outP)), Math.max(0.01, easeOutBack(outP)));
      c.fillStyle = 'rgba(22,50,79,0.95)';
      c.beginPath(); c.roundRect(-44, -70, 88, 140, 9); c.fill();
      c.strokeStyle = 'rgba(34,211,238,0.7)'; c.lineWidth = 1.8;
      c.beginPath(); c.roundRect(-44, -70, 88, 140, 9); c.stroke();
      c.fillStyle = CYAN;
      [52, 64, 44, 58].forEach((w, i) => {
        c.globalAlpha = outP * sliceP(bx.step, 0.7 + i * 0.06, 0.86 + i * 0.06);
        c.beginPath(); c.roundRect(-30, -46 + i * 24, w, 7, 3.5); c.fill();
      });
      c.restore();
      c.globalAlpha = 1;
    }
    const cp = sliceP(bx.step, 0.86, 1);
    if (cp > 0) {
      const sc = easeOutBack(cp) * (1 + 0.08 * bx.pulse);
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

  loop(c, bx, a) {
    const cx = PANEL.cx, cy = 340, R = 106;
    const n = a.nodes || 4;
    const nodePos = k => {
      const ang = -Math.PI / 2 + k * 6.283 / n;
      return [cx + Math.cos(ang) * R, cy + Math.sin(ang) * R, ang];
    };
    // 外圈虚线环缓慢旋转
    c.strokeStyle = 'rgba(126,150,168,0.35)'; c.lineWidth = 1.4;
    c.setLineDash([3, 9]); c.lineDashOffset = -bx.gt * 10;
    c.beginPath(); c.arc(cx, cy, R + 26, 0, 6.29); c.stroke();
    c.setLineDash([]);
    // 弧线逐段画出（带箭头）
    for (let k = 0; k < n; k++) {
      const p = sliceP(bx.step, 0.06 + k * 0.8 / n, 0.06 + (k + 1) * 0.8 / n);
      if (p <= 0) continue;
      const a0 = -Math.PI / 2 + k * 6.283 / n + 0.32;
      const a1 = -Math.PI / 2 + (k + 1) * 6.283 / n - 0.32;
      c.strokeStyle = CYAN; c.lineWidth = 3.4; c.lineCap = 'round';
      c.beginPath(); c.arc(cx, cy, R, a0, lerp(a0, a1, p)); c.stroke();
      c.lineCap = 'butt';
      if (p >= 1) {
        const [ex, ey] = [cx + Math.cos(a1) * R, cy + Math.sin(a1) * R];
        const tang = a1 + Math.PI / 2;
        c.fillStyle = CYAN;
        c.save(); c.translate(ex, ey); c.rotate(tang);
        c.beginPath(); c.moveTo(9, 0); c.lineTo(-6, -6.5); c.lineTo(-6, 6.5);
        c.closePath(); c.fill();
        c.restore();
      }
    }
    // 节点逐个点亮
    for (let k = 0; k < n; k++) {
      const p = sliceP(bx.step, 0.02 + k * 0.8 / n, 0.2 + k * 0.8 / n);
      if (p <= 0) continue;
      const [x, y] = nodePos(k);
      const sc = easeOutBack(p) * (1 + 0.1 * bx.pulse);
      c.save(); c.translate(x, y); c.scale(sc, sc);
      c.fillStyle = k === 0 ? GOLD : '#26506f';
      c.strokeStyle = k === 0 ? GOLD : 'rgba(140,190,225,0.8)'; c.lineWidth = 2.2;
      c.beginPath(); c.arc(0, 0, 17, 0, 6.29); c.fill(); c.stroke();
      c.fillStyle = k === 0 ? '#0b1d33' : CYAN;
      c.beginPath(); c.arc(0, 0, 5.5, 0, 6.29); c.fill();
      c.restore();
    }
    // 循环光点持续绕行
    if (bx.step > 0.5) {
      const ang = -Math.PI / 2 + fract(bx.gt * 0.14) * 6.283;
      c.fillStyle = GOLD;
      c.globalAlpha = sliceP(bx.step, 0.5, 0.7);
      c.beginPath(); c.arc(cx + Math.cos(ang) * R, cy + Math.sin(ang) * R, 5, 0, 6.29); c.fill();
      c.globalAlpha = 1;
    }
  },

  download(c, bx, a) {
    const cx = PANEL.cx;
    const trayP = sliceP(bx.step, 0, 0.25);
    const arrowP = sliceP(bx.step, 0.15, 0.32);
    // 云朵轮廓
    c.globalAlpha = trayP;
    c.strokeStyle = 'rgba(140,190,225,0.8)'; c.lineWidth = 2.6;
    c.beginPath();
    c.arc(cx - 44, 262, 30, Math.PI * 0.5, Math.PI * 1.5);
    c.arc(cx - 8, 238, 38, Math.PI * 0.95, Math.PI * 1.95);
    c.arc(cx + 40, 260, 28, Math.PI * 1.4, Math.PI * 0.5);
    c.closePath(); c.stroke();
    c.globalAlpha = 1;
    // 下落箭头（循环下落，进度条随 step 填充）
    if (arrowP > 0) {
      const cycle = fract(bx.gt * 0.55);
      const ay = lerp(292, 372, easeInOut(cycle));
      const aAlpha = arrowP * Math.sin(Math.min(1, cycle * 1.15) * Math.PI);
      c.globalAlpha = aAlpha;
      c.fillStyle = GOLD;
      c.beginPath();
      c.roundRect(cx - 9, ay - 44, 18, 40, 5); c.fill();
      c.beginPath();
      c.moveTo(cx - 26, ay - 6); c.lineTo(cx + 26, ay - 6); c.lineTo(cx, ay + 24);
      c.closePath(); c.fill();
      c.globalAlpha = 1;
    }
    // 托盘
    c.strokeStyle = CYAN; c.lineWidth = 4; c.lineCap = 'round';
    const tw = 168 * trayP;
    c.beginPath();
    c.moveTo(cx - tw / 2, 392);
    c.lineTo(cx - tw / 2, 428);
    c.lineTo(cx + tw / 2, 428);
    c.lineTo(cx + tw / 2, 392);
    c.stroke();
    c.lineCap = 'butt';
    // 进度条
    const barW = 240;
    c.fillStyle = 'rgba(50,75,95,0.9)';
    c.beginPath(); c.roundRect(cx - barW / 2, 462, barW, 12, 6); c.fill();
    const fill = sliceP(bx.step, 0.15, 0.92);
    if (fill > 0) {
      c.fillStyle = CYAN;
      c.beginPath(); c.roundRect(cx - barW / 2, 462, barW * fill, 12, 6); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.9)';
      c.beginPath(); c.arc(cx - barW / 2 + barW * fill, 468, 4 + 1.5 * bx.pulse, 0, 6.29); c.fill();
    }
    const cp = sliceP(bx.step, 0.9, 1);
    if (cp > 0) {
      const sc = easeOutBack(cp);
      c.save(); c.translate(cx + 104, 420); c.scale(sc, sc);
      c.fillStyle = GOLD;
      c.beginPath(); c.arc(0, 0, 20, 0, 6.29); c.fill();
      c.strokeStyle = '#0b1d33'; c.lineWidth = 4.2; c.lineCap = 'round'; c.lineJoin = 'round';
      c.beginPath(); c.moveTo(-8, 0); c.lineTo(-2.5, 6.5); c.lineTo(9, -6.5); c.stroke();
      c.restore(); c.lineCap = 'butt';
    }
  },

  name(c, bx, a) {
    const cx = PANEL.cx, cy = 330;
    const text = a.text || '';
    const chars = [...text];
    let size = 64;
    c.font = '700 ' + size + 'px ' + FONT;
    while (c.measureText(text).width > 320 && size > 30) {
      size -= 4; c.font = '700 ' + size + 'px ' + FONT;
    }
    const widths = chars.map(ch => c.measureText(ch).width);
    const totalW = widths.reduce((s, w) => s + w, 0);
    let x = cx - totalW / 2;
    c.textBaseline = 'middle';
    chars.forEach((ch, i) => {
      const p = sliceP(bx.step, 0.04 + i * 0.055, 0.42 + i * 0.055);
      if (p > 0) {
        const sc = 0.7 + 0.3 * easeOutBack(p);
        c.save();
        c.translate(x + widths[i] / 2, cy + (1 - easeOut(p)) * 26);
        c.scale(sc, sc);
        c.globalAlpha = clamp01(p * 1.7);
        c.font = '700 ' + size + 'px ' + FONT;
        c.fillStyle = INK; c.textAlign = 'center';
        c.fillText(ch, 0, 0);
        c.restore();
      }
      x += widths[i];
    });
    c.textAlign = 'left';
    // 下划线扫过 + 每拍一道光
    const lineP = sliceP(bx.step, 0.5, 0.78);
    if (lineP > 0) {
      c.fillStyle = GOLD;
      c.beginPath();
      c.roundRect(cx - totalW / 2, cy + size * 0.62, totalW * lineP, 4.5, 2.2);
      c.fill();
    }
    if (a.sub) {
      const sp = sliceP(bx.step, 0.55, 0.8);
      c.globalAlpha = sp;
      c.font = '400 26px ' + FONT; c.fillStyle = INK_SOFT;
      c.textAlign = 'center';
      c.fillText(a.sub, cx, cy + size * 0.62 + 42);
      c.textAlign = 'left';
      c.globalAlpha = 1;
    }
    if (bx.local >= 0 && bx.local < 0.7 && bx.step > 0.5) {
      const q = clamp01(bx.local / 0.7);
      const gx = cx - totalW / 2 + q * totalW;
      const grad = c.createLinearGradient(gx - 42, 0, gx + 42, 0);
      grad.addColorStop(0, 'rgba(34,211,238,0)');
      grad.addColorStop(0.5, 'rgba(34,211,238,0.20)');
      grad.addColorStop(1, 'rgba(34,211,238,0)');
      c.fillStyle = grad;
      c.fillRect(gx - 42, cy - size * 0.75, 84, size * 1.5);
    }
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
function buildTitleScene(seg) {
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
  const introKara = buildKaraoke(DATA.intro, '400 27px ' + FONT,
    '#7e96a8', '#e8f3fa', 980, 3);
  const pillSprite = textSprite('本期 ' + DATA.events.length + ' 件大事',
    '700 23px ' + FONT, CYAN);
  const platSprite = textSprite(DATA.platform, '400 22px ' + FONT, INK_FAINT);
  return {
    draw(c, lt, dur, gt) {
      const bx = beatCtx(seg, null, lt, gt);
      const charFrac = clamp01(bx.charPos / Math.max(1, seg.narrChars));
      drawBackdrop(c, gt);
      drawRings(c, 640, 352, gt, rev(lt, 0.1, 1.2), charFrac, DATA.events.length);
      // 每拍中心脉冲
      if (bx.local >= 0 && bx.local < 0.8) {
        const q = clamp01(bx.local / 0.8);
        c.strokeStyle = 'rgba(34,211,238,' + (0.3 * (1 - q)) + ')'; c.lineWidth = 2.5;
        c.beginPath(); c.arc(640, 352, 90 + q * 210, 0, 6.29); c.stroke();
      }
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
      // 导语卡拉 OK：随旁白逐字点亮
      const introAlpha = rev(lt, 1.05, 0.6);
      drawKaraoke(c, introKara, 0, 452, 42,
        bx.charPos - (seg.introCharStart || 0), introAlpha, true);
      const pillY = 452 + introKara.lines.length * 42 + 16;
      const pp = sliceP(charFrac, 0.7, 0.82);
      if (pp > 0) {
        const sc = easeOutBack(pp) * (1 + 0.04 * bx.pulse);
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

function buildClosingScene(seg) {
  const eyebrow = textSprite('科技新闻总结', '700 24px ' + FONT, CYAN);
  const head = textSprite(DATA.period === 'monthly' ? '本月总结' : '本周总结',
    '700 56px ' + FONT, GOLD);
  const kara = buildKaraoke(DATA.closing || '以上就是本期总结。',
    '400 31px ' + FONT, '#7e96a8', '#e8f3fa', 960, 5);
  const platSprite = textSprite(DATA.platform, '400 22px ' + FONT, INK_FAINT);
  return {
    draw(c, lt, dur, gt) {
      const bx = beatCtx(seg, null, lt, gt);
      const charFrac = clamp01(bx.charPos / Math.max(1, seg.narrChars));
      drawBackdrop(c, gt);
      drawRings(c, 640, 360, gt, 0.75 * rev(lt, 0.1, 1.2), charFrac, DATA.events.length);
      if (bx.local >= 0 && bx.local < 0.8) {
        const q = clamp01(bx.local / 0.8);
        c.strokeStyle = 'rgba(34,211,238,' + (0.28 * (1 - q)) + ')'; c.lineWidth = 2.5;
        c.beginPath(); c.arc(640, 360, 90 + q * 210, 0, 6.29); c.stroke();
      }
      c.globalAlpha = rev(lt, 0.15, 0.6);
      c.drawImage(eyebrow.c, 640 - eyebrow.w / 2, 152 - eyebrow.h / 2);
      const hp = rev(lt, 0.3, 0.65);
      c.globalAlpha = hp;
      c.drawImage(head.c, 640 - head.w / 2, 216 - head.h / 2 + (1 - hp) * 20);
      const lw = 140 * rev(lt, 0.75, 0.5);
      c.globalAlpha = 1; c.fillStyle = GOLD;
      c.beginPath(); c.roundRect(640 - lw / 2, 262, lw, 4, 2); c.fill();
      drawKaraoke(c, kara, 0, 322, 50, bx.charPos, rev(lt, 0.9, 0.6), true);
      // 结尾对勾圈随旁白后段画出
      const cp = sliceP(charFrac, 0.55, 0.92);
      if (cp > 0) {
        const cy = 322 + kara.lines.length * 50 + 34;
        c.strokeStyle = GOLD; c.lineWidth = 3.4; c.lineCap = 'round';
        c.setLineDash([160, 160]); c.lineDashOffset = (1 - cp) * 160;
        c.beginPath(); c.arc(640, cy, 25, -Math.PI / 2, -Math.PI / 2 + 6.283); c.stroke();
        c.setLineDash([]);
        const kp = sliceP(charFrac, 0.8, 0.98);
        if (kp > 0) {
          c.lineWidth = 4.6; c.lineJoin = 'round';
          c.setLineDash([60, 60]); c.lineDashOffset = (1 - kp) * 60;
          c.beginPath();
          c.moveTo(640 - 11, cy); c.lineTo(640 - 3.5, cy + 8); c.lineTo(640 + 12, cy - 9);
          c.stroke(); c.setLineDash([]);
        }
        c.lineCap = 'butt';
      }
      c.globalAlpha = rev(lt, 1.6, 0.8);
      c.drawImage(platSprite.c, 640 - platSprite.w / 2, 678 - platSprite.h / 2);
      c.globalAlpha = 1;
    }
  };
}

function buildEventScene(seg) {
  const idx = seg.eventIndex;
  const ev = DATA.events[idx];
  const total = DATA.events.length;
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
    // 不标来源/日期（2026-12-28 用户要求：视频里不用标 IT之家等出处）
    b.font = '400 24px ' + FONT; b.fillStyle = INK_FAINT;
    const prog = (idx + 1) + ' / ' + total;
    b.fillText(prog, W - 90 - b.measureText(prog).width, 641);
  }
  let headSize = 46;
  let headLines = lineSprites(ev.headline, '700 ' + headSize + 'px ' + FONT, INK, 602);
  if (headLines.length > 3) {
    headSize = 41;
    headLines = lineSprites(ev.headline, '700 ' + headSize + 'px ' + FONT, INK, 602).slice(0, 3);
  }
  const headLH = headSize === 46 ? 58 : 52;
  let detSize = 29;
  let detKara = buildKaraoke(ev.detail, '400 ' + detSize + 'px ' + FONT,
    '#71899c', '#eef6fb', 602, 99);
  if (detKara.lines.length > 6) {
    detSize = 26.5;
    detKara = buildKaraoke(ev.detail, '400 ' + detSize + 'px ' + FONT,
      '#71899c', '#eef6fb', 602, 6);
  }
  const detLH = detSize === 29 ? 44 : 40;
  const headFirstCY = 178;
  const detFirstCY = headFirstCY + headLines.length * headLH + 32;
  const numSprite = textSprite(String(idx + 1), '700 38px ' + FONT, GOLD);
  // chip / caption sprite 缓存
  const spriteCache = new Map();
  const cached = (text, font, color) => {
    const k = text + '|' + font + '|' + color;
    if (!spriteCache.has(k)) spriteCache.set(k, textSprite(text, font, color));
    return spriteCache.get(k);
  };
  const captionOf = (beat) => {
    const anim = resolvedAnim(seg, ev.anim, beat);
    return beat.caption || anim.label || '';
  };
  return {
    draw(c, lt, dur, gt) {
      const bx = beatCtx(seg, ev.anim, lt, gt);
      drawBackdrop(c, gt);
      c.drawImage(staticLayer, 0, 0);
      // 右侧相关动画（拍间换视觉时交叉淡入）
      c.save();
      c.beginPath(); c.roundRect(PANEL.x, PANEL.y, PANEL.w, PANEL.h, 18); c.clip();
      const pbx = prevBeatCtx(seg, ev.anim, lt, gt);
      if (pbx && bx.local < 0.38) {
        const p = clamp01(bx.local / 0.38);
        c.globalAlpha = 1 - p;
        VIS[pbx.anim.type](c, pbx, pbx.anim, idx + 1);
        c.globalAlpha = p;
        VIS[bx.anim.type](c, bx, bx.anim, idx + 1);
        c.globalAlpha = 1;
      } else {
        VIS[bx.anim.type](c, bx, bx.anim, idx + 1);
      }
      c.restore();
      drawBeatAccent(c, bx);
      // 关键词 chip（面板左上角，换拍弹出）
      let chipIdx = -1;
      for (let k = bx.i; k >= 0; k--) if (seg.beats[k].chip) { chipIdx = k; break; }
      if (chipIdx >= 0) {
        const chipText = seg.beats[chipIdx].chip;
        const sprite = cached(chipText, '700 21px ' + FONT, INK);
        const isNew = chipIdx === bx.i;
        const pop = isNew ? easeOutBack(clamp01(bx.local / 0.35)) : 1;
        const pw = sprite.textW + 44;
        c.save();
        c.translate(PANEL.x + 16 + pw / 2, PANEL.y + 32);
        c.scale(Math.max(0.01, pop), Math.max(0.01, pop));
        c.globalAlpha = isNew ? clamp01(bx.local / 0.2) : 0.96;
        c.fillStyle = 'rgba(10,24,40,0.88)';
        c.beginPath(); c.roundRect(-pw / 2, -18, pw, 36, 18); c.fill();
        c.strokeStyle = 'rgba(214,178,94,0.75)'; c.lineWidth = 1.6;
        c.beginPath(); c.roundRect(-pw / 2, -18, pw, 36, 18); c.stroke();
        c.fillStyle = GOLD;
        c.beginPath(); c.arc(-pw / 2 + 17, 0, 4.5 + 1.5 * bx.pulse, 0, 6.29); c.fill();
        c.drawImage(sprite.c, -pw / 2 + 28 - sprite.pad, -sprite.h / 2);
        c.restore();
        c.globalAlpha = 1;
      }
      // 面板说明 caption（换拍交叉淡入）
      const capText = captionOf(bx.beat);
      const prevCapText = bx.i > 0 ? captionOf(seg.beats[bx.i - 1]) : '';
      const drawCap = (text, alpha) => {
        if (!text || alpha <= 0) return;
        const s = cached(text, '400 22px ' + FONT, INK_SOFT);
        c.globalAlpha = alpha;
        c.drawImage(s.c, PANEL.cx - s.w / 2, 548 - s.h / 2);
        c.globalAlpha = 1;
      };
      if (prevCapText && prevCapText !== capText && bx.local < 0.35) {
        drawCap(prevCapText, 1 - clamp01(bx.local / 0.35));
        drawCap(capText, clamp01(bx.local / 0.35));
      } else {
        drawCap(capText, rev(lt, 0.5, 0.6));
      }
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
        if (bx.local >= 0 && bx.local < 0.9) {
          const q = clamp01(bx.local / 0.9);
          c.strokeStyle = 'rgba(214,178,94,' + (0.35 * (1 - q)) + ')'; c.lineWidth = 2;
          c.beginPath(); c.arc(126, 196, 38 + q * 22, 0, 6.29); c.stroke();
        }
      }
      // 标题逐行显现 + 首句期间金色下划线扫过
      headLines.forEach((s, i) => {
        const p = rev(lt, 0.22 + i * 0.15, 0.6);
        c.globalAlpha = p;
        c.drawImage(s.c, 196 - s.pad + (1 - p) * -30, headFirstCY + i * headLH - s.h / 2);
      });
      c.globalAlpha = 1;
      const headProg = clamp01(bx.charPos / Math.max(1, seg.headChars || 1));
      if (headProg > 0 && headProg < 1) {
        const lastLine = headLines[headLines.length - 1];
        const uw = Math.min(560, lastLine.textW) * headProg;
        c.fillStyle = GOLD;
        c.beginPath();
        c.roundRect(196, headFirstCY + (headLines.length - 1) * headLH + headLH / 2 - 2,
                    uw, 4, 2);
        c.fill();
      }
      // 详情左侧金色 accent 竖线（随卡拉 OK 进度生长）
      const detBlockH = detKara.lines.length * detLH;
      const detFrac = clamp01((bx.charPos - (seg.headChars || 0)) /
        Math.max(1, seg.narrChars - (seg.headChars || 0)));
      c.fillStyle = GOLD;
      c.beginPath();
      c.roundRect(180, detFirstCY - detLH / 2 + 4, 4,
                  Math.max(0.1, detBlockH * Math.max(rev(lt, 0.7, 0.9) * 0.25, detFrac) - 8), 2);
      c.fill();
      drawKaraoke(c, detKara, 196, detFirstCY, detLH,
        detFrac * detKara.totalChars, rev(lt, 0.65, 0.6), false);
      // 本段进度条 + 节拍刻度
      const prog = clamp01(lt / dur);
      c.fillStyle = 'rgba(50,75,95,0.9)';
      c.beginPath(); c.roundRect(90, 676, 1100, 6, 3); c.fill();
      if (prog > 0.001) {
        c.fillStyle = CYAN;
        c.beginPath(); c.roundRect(90, 676, 1100 * prog, 6, 3); c.fill();
        c.fillStyle = 'rgba(160,230,250,' + (0.6 + 0.4 * Math.sin(gt * 5)) + ')';
        c.beginPath(); c.arc(90 + 1100 * prog, 679, 5, 0, 6.29); c.fill();
      }
      seg.beats.forEach((b, k) => {
        const tx = 90 + 1100 * clamp01(b.t / dur);
        c.fillStyle = k === bx.i ? GOLD : 'rgba(199,214,226,0.55)';
        c.beginPath(); c.arc(tx, 679, k === bx.i ? 4.5 : 3, 0, 6.29); c.fill();
      });
    }
  };
}

let scenes = [];
function buildScenes() {
  scenes = DATA.segments.map(seg =>
    seg.kind === 'title' ? buildTitleScene(seg)
    : seg.kind === 'closing' ? buildClosingScene(seg)
    : buildEventScene(seg));
}
const offA = mkCanvas(W, H), offB = mkCanvas(W, H);
function drawSceneScaled(off, scene, seg, lt, gt, alpha, slideX) {
  scene.draw(off.getContext('2d'), lt, seg.dur, gt);
  const p = clamp01(lt / seg.dur);
  const scale = 1 + 0.032 * easeInOut(p); // 场景内缓慢推镜
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(640 + slideX, 360);
  ctx.scale(scale, scale);
  ctx.translate(-640, -360);
  ctx.drawImage(off, 0, 0);
  ctx.restore();
}
window.renderAt = function (t) {
  const segs = DATA.segments;
  let i = segs.length - 1;
  for (let k = 0; k < segs.length; k++) {
    if (t < segs[k].vstart + segs[k].dur) { i = k; break; }
  }
  const seg = segs[i];
  const lt = t - seg.vstart;
  const transStart = seg.dur - DATA.transition;
  ctx.fillStyle = '#04070f'; ctx.fillRect(0, 0, W, H);
  if (i < segs.length - 1 && lt >= transStart) {
    const p = easeInOut(clamp01((lt - transStart) / DATA.transition));
    const next = segs[i + 1];
    drawSceneScaled(offA, scenes[i], seg, lt, t, 1 - p, -52 * p);
    drawSceneScaled(offB, scenes[i + 1], next, t - next.vstart, t, p, 52 * (1 - p));
  } else {
    drawSceneScaled(offA, scenes[i], seg, lt, t, 1, 0);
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
DRIVER_TEMPLATE = r"""
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

// 并行捕获：4 个 headless Chrome 各抓一段帧。单进程在机器负载高时会慢到
// 48 帧/分钟（2026-12-28 实测），分片后每片独立页面、互不拖累。
const [pagePath, framesDir, fpsS, totalS, qualityS, posterTS, posterPath] = process.argv.slice(2);
const fps = +fpsS, total = +totalS, quality = +qualityS, posterT = +posterTS;
fs.mkdirSync(framesDir, {recursive: true});
const sleep = ms => new Promise(r => setTimeout(r, ms));
const BATCH = 48;
const WORKERS = Math.max(1, Math.min(4, Math.ceil(total / (BATCH * 8))));

async function portFree(p) {
  try {
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), 1200);
    await fetch(`http://127.0.0.1:${p}/json/version`, {signal: c.signal});
    clearTimeout(t);
    return false;
  } catch { return true; }
}
let nextPort = 19331 + Math.floor(Math.random() * 500);
async function allocPort() {
  while (!(await portFree(nextPort))) nextPort++;
  return nextPort++;
}

async function worker(wid, from, to, doPoster) {
  const port = await allocPort();
  const profile = fs.mkdtempSync(path.join(framesDir, `chrome-profile-${wid}-`));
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
  try {
    let targets = null;
    for (let i = 0; i < 80; i++) {
      try {
        const r = await fetch(`http://127.0.0.1:${port}/json/list`);
        if (r.ok) { targets = await r.json(); break; }
      } catch {}
      await sleep(400);
    }
    if (!targets) throw new Error(`worker ${wid}: chrome devtools never came up`);
    const target = targets.find(t => t.type === "page");
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise(r => ws.addEventListener("open", r, {once: true}));
    let seq = 0;
    const pending = new Map();
    const pageErrors = [];
    ws.addEventListener("message", ev => {
      const m = JSON.parse(ev.data);
      if (m.method === "Runtime.exceptionThrown") pageErrors.push(JSON.stringify(m.params).slice(0, 500));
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
      try { r = await Promise.race([call, timeout]); } finally { clearTimeout(timer); }
      if (r.result && r.result.exceptionDetails) {
        throw new Error("page exception: " + JSON.stringify(r.result.exceptionDetails).slice(0, 600));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    }
    let ready = false;
    for (let i = 0; i < 120; i++) {
      const err = await evaluate("window.__error || null");
      if (err) throw new Error("page init error: " + err);
      if (await evaluate("window.__ready === true")) { ready = true; break; }
      await sleep(400);
    }
    if (!ready) throw new Error(`worker ${wid}: page never became ready`);
    if (pageErrors.length) throw new Error("page exceptions: " + pageErrors.join(" | "));
    for (let s = from; s < to; s += BATCH) {
      const count = Math.min(BATCH, to - s);
      const arr = await evaluate(`window.__batch(${s}, ${count}, ${fps}, ${quality})`);
      if (!Array.isArray(arr) || arr.length !== count) {
        throw new Error(`batch at ${s} returned ${arr && arr.length} frames, expected ${count}`);
      }
      arr.forEach((b64, k) => {
        const name = "frame-" + String(s + k).padStart(5, "0") + ".jpg";
        fs.writeFileSync(path.join(framesDir, name), Buffer.from(b64, "base64"));
      });
    }
    if (doPoster && posterPath) {
      const b64 = await evaluate(`window.__poster(${posterT})`);
      fs.mkdirSync(path.dirname(path.resolve(posterPath)), {recursive: true});
      fs.writeFileSync(posterPath, Buffer.from(b64, "base64"));
    }
    ws.close();
  } finally {
    chrome.kill();
  }
}

const t0 = Date.now();
const batches = Math.ceil(total / BATCH);
const per = Math.ceil(batches / WORKERS);
const jobs = [];
for (let w = 0; w < WORKERS; w++) {
  const from = Math.min(total, w * per * BATCH);
  const to = Math.min(total, (w + 1) * per * BATCH);
  if (from < to) jobs.push(worker(w, from, to, w === 0));
}
try {
  await Promise.all(jobs);
  console.log(JSON.stringify({frames: total, captureMs: Date.now() - t0, workers: jobs.length}));
} catch (e) {
  console.error("driver failed:", e && e.message || e);
  process.exit(3);
}
"""




def tts_sentence(text, voice, speed, workdir, cache_dir, si, sj):
    """合成一句旁白，返回 (路径, 时长)。缓存按 音色+语速+文本 哈希。"""
    audio = os.path.join(workdir, f"sent-{si:02d}-{sj:02d}.mp3")
    cache_file = ""
    if cache_dir:
        key = hashlib.sha256(
            f"{voice}|{speed}|{text}".encode("utf-8")).hexdigest()[:24]
        cache_file = os.path.join(cache_dir, key + ".mp3")
    if cache_file and os.path.exists(cache_file) and os.path.getsize(cache_file) > 0:
        shutil.copyfile(cache_file, audio)
    else:
        last_err = None
        for _attempt in range(2):
            try:
                run([TTS, "speak", "--voice", voice, "--language", "zh",
                     "--speed", str(speed), "--output", audio, "--text-stdin"],
                    stdin=text)
                last_err = None
                break
            except RuntimeError as e:
                last_err = e
        if last_err:
            raise last_err
        if cache_file:
            shutil.copyfile(audio, cache_file)
    return audio, probe_duration(audio)


def main():
    ap = argparse.ArgumentParser(description="科技新闻总结动画视频生成（逐句节拍版）")
    ap.add_argument("--input", required=True, help="总结对象 JSON 文件")
    ap.add_argument("--output", required=True, help="输出 MP4 路径")
    ap.add_argument("--poster", default="", help="海报 PNG 路径（标题场景一帧；缺省不生成）")
    ap.add_argument("--voice", default=VOICE)
    ap.add_argument("--speed", type=int, default=90)
    ap.add_argument("--pause", type=float, default=0.4, help="每段旁白后停顿秒数")
    ap.add_argument("--sentence-pause", type=float, default=SENT_PAUSE,
                    help="句间停顿秒数")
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

    # 1) 逐句 TTS（并行 4 路）：每句起止时刻精确已知，节拍与旁白严格同步。
    #    段音频时长 = 各句时长 + 句间停顿。
    if args.tts_cache:
        os.makedirs(args.tts_cache, exist_ok=True)
    seg_sents = [split_sentences(narr) for _kind, _idx, narr in segs]
    jobs = [(si, sj, text) for si, sents in enumerate(seg_sents)
            for sj, (text, _off) in enumerate(sents)]
    print(f"segments: {n}, sentences: {len(jobs)}", file=sys.stderr)
    sent_audio = {}
    with ThreadPoolExecutor(max_workers=4) as ex:
        futs = {ex.submit(tts_sentence, text, args.voice, args.speed,
                          workdir, args.tts_cache, si, sj): (si, sj)
                for si, sj, text in jobs}
        for fut in futs:
            si, sj = futs[fut]
            sent_audio[(si, sj)] = fut.result()
    seg_sent_starts, audio_durs = [], []
    for si, sents in enumerate(seg_sents):
        starts, t = [], 0.0
        for sj in range(len(sents)):
            starts.append(t)
            t += sent_audio[(si, sj)][1]
            if sj < len(sents) - 1:
                t += args.sentence_pause
        seg_sent_starts.append(starts)
        audio_durs.append(t)
        print(f"segment {si} ({segs[si][0]}): {len(sents)} sentences, "
              f"narration {t:.1f}s", file=sys.stderr)

    # 2) 时间线（与旧版一致）：场景时长 = 旁白 + 停顿 + 转场（末段留尾巴）；
    #    场景视觉起点彼此重叠一个转场，旁白在转场结束后开始（标题段 0.45s）。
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
    print(f"timeline: {n} segments, total {total_dur:.1f}s, "
          f"{total_frames} frames @ {args.fps}fps", file=sys.stderr)

    # 3) 每段节拍：分句切分 + 自动 chip + 手工 beats 覆盖；t 转场景内时间
    page_segments, timeline = [], []
    for si, (kind, idx, narr) in enumerate(segs):
        ev = s["events"][idx] if kind == "event" else None
        lead = audio_starts[si] - vstarts[si]
        beats = derive_beats(
            narr, seg_sents[si], seg_sent_starts[si],
            [sent_audio[(si, sj)][1] for sj in range(len(seg_sents[si]))], ev)
        for b in beats:
            b["t"] = round(b["t"] + lead, 3)
            b["dur"] = round(b["dur"], 3)
        print(f"  seg {si} {kind}"
              + (f" #{idx + 1}" if idx is not None else "")
              + f": {len(beats)} beats", file=sys.stderr)
        for bi, b in enumerate(beats):
            print(f"    beat {bi} @{vstarts[si] + b['t']:.2f}s "
                  f"chip={b.get('chip')} "
                  f"anim={(b.get('anim') or {}).get('type', '-')}"
                  f" 「{b['text'][:26]}」", file=sys.stderr)
        head_chars = len(seg_sents[si][0][0]) if kind == "event" else 0
        intro_char_start = 0
        if kind == "title":
            pos = narr.find(s["intro"][:12])
            intro_char_start = pos if pos >= 0 else len(narr) // 3
        page_segments.append({
            "kind": kind, "eventIndex": idx,
            "vstart": round(vstarts[si], 4), "dur": round(seg_durs[si], 4),
            "narrChars": len(narr), "headChars": head_chars,
            "introCharStart": intro_char_start,
            "beats": [{k: v for k, v in b.items() if k != "text"}
                      for b in beats],
        })
        timeline.append({
            "kind": kind, "eventIndex": idx,
            "vstart": round(vstarts[si], 3), "dur": round(seg_durs[si], 3),
            "audioStart": round(audio_starts[si], 3),
            "audioDur": round(audio_durs[si], 3),
            "sentences": [
                {"text": seg_sents[si][sj][0],
                 "start": round(audio_starts[si] + seg_sent_starts[si][sj], 3),
                 "dur": round(sent_audio[(si, sj)][1], 3)}
                for sj in range(len(seg_sents[si]))],
            "beats": [
                {"t": round(vstarts[si] + b["t"], 3), "dur": b["dur"],
                 "text": b["text"], "chip": b.get("chip"),
                 "anim": b.get("anim")}
                for b in beats],
        })
    with open(os.path.join(workdir, "timeline.json"), "w", encoding="utf-8") as f:
        json.dump({"total": round(total_dur, 3), "segments": timeline},
                  f, ensure_ascii=False, indent=1)

    # 4) 生成动画页面 + 驱动，逐帧捕获
    page_data = {
        "category": s["category"],
        "period": s.get("period", "weekly"),
        "dateRange": s["dateRange"],
        # 画面文字可用 video* 覆盖（无来源版本），页面原文不动
        "intro": s.get("videoIntro") or s["intro"],
        "closing": s.get("videoClosing") or s.get("closing") or "以上就是本期总结。",
        "platform": PLATFORM,
        "transition": TRANSITION,
        "events": [{
            "headline": ev.get("videoHeadline") or ev["headline"],
            "detail": ev.get("videoDetail") or ev["detail"],
            "anim": ev.get("anim"),
        } for ev in s["events"]],
        "segments": page_segments,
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
        ["node", driver_path, os.path.abspath(page_path),
         os.path.abspath(frames_dir),
         str(args.fps), str(total_frames), str(args.quality),
         f"{poster_t:.3f}", poster_abs],
        capture_output=True, text=True)
    sys.stderr.write(r.stderr)
    if r.returncode != 0:
        raise RuntimeError(f"frame capture failed:\n{r.stdout}\n{r.stderr}")
    print(f"capture: {r.stdout.strip()}", file=sys.stderr)

    # 5) ffmpeg 合成：帧序列 + 逐句旁白按偏移混音
    os.makedirs(os.path.dirname(os.path.abspath(args.output)), exist_ok=True)
    cmd = ["ffmpeg", "-y", "-v", "error",
           "-framerate", str(args.fps),
           "-i", os.path.join(frames_dir, "frame-%05d.jpg")]
    ordered = [(si, sj) for si in range(n)
               for sj in range(len(seg_sents[si]))]
    for si, sj in ordered:
        cmd += ["-i", sent_audio[(si, sj)][0]]
    filters, labels = [], []
    for k, (si, sj) in enumerate(ordered):
        delay_ms = int(round(
            (audio_starts[si] + seg_sent_starts[si][sj]) * 1000))
        filters.append(f"[{k + 1}:a]adelay={delay_ms}|{delay_ms}[a{k}]")
        labels.append(f"[a{k}]")
    filters.append("".join(labels) +
                   f"amix=inputs={len(ordered)}:normalize=0,apad[aout]")
    # 小体积编码（2026-12-28 用户指出加载太慢）：画布 1280x720 渲染、编码降到
    # 960x540，crf+maxrate 按时长选（长视频码率压得更低），AAC 64k，GOP 48 帧
    # 让拖进度后更快出画。实测 540p crf28-30 中文详情字仍清晰，体积约旧版一半。
    if total_dur <= 160:
        crf, maxrate = 28, "550k"
    elif total_dur <= 215:
        crf, maxrate = 29, "500k"
    else:
        crf, maxrate = 30, "450k"
    while True:
        run(cmd + ["-filter_complex", ";".join(filters),
                   "-map", "0:v", "-map", "[aout]",
                   "-t", f"{total_dur:.3f}",
                   "-r", str(args.fps),
                   "-vf", "scale=960:540,format=yuv420p",
                   "-c:v", "libx264", "-preset", "medium", "-crf", str(crf),
                   "-maxrate", maxrate, "-bufsize", "1100k", "-g", "48",
                   "-c:a", "aac", "-b:a", "64k", "-ar", "44100",
                   "-movflags", "+faststart", args.output])
        if os.path.getsize(args.output) <= 24 * 1048576 or crf >= 32:
            break
        crf += 2
        print(f"output over 24MB, re-encoding at crf {crf}", file=sys.stderr)

    dur = probe_duration(args.output)
    size = os.path.getsize(args.output)
    print(f"rendered in {time.time() - t_start:.0f}s -> {args.output} "
          f"({dur:.1f}s, {size / 1048576:.2f} MB)", file=sys.stderr)
    total_r = int(round(dur))
    print(json.dumps({
        "output": args.output,
        "poster": args.poster or None,
        "durationSec": round(dur, 1),
        "videoLen": f"{total_r // 60:02d}:{total_r % 60:02d}",
        "sizeBytes": size,
        "segments": n,
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
