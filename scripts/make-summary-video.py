#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
科技新闻总结视频生成管线（具身智能人形机器人知识平台）

把一条新闻总结对象（与 js/news-summaries.js 里同一形状）做成 720p 解说视频：
  标题页（类目 + 每周/每月大事件 + 日期范围 + 导语）→ 每条大事件一页 → 结尾页。
旁白逐段合成（标题段 / 每条事件一段 / 结尾段），每页停留时长 = 该段旁白时长 + 0.4 秒停顿。

用法（在 public-site 仓库根目录）：
  python3 scripts/make-summary-video.py --input summary.json \
      --output assets/videos/summary-weekly-ai-20261227.mp4 \
      --poster assets/covers/summary-weekly-ai-20261227-poster.png

输入 JSON = 一条总结对象，字段：
  id, period('weekly'|'monthly'), category('AI 大模型'|'具身智能'),
  title, dateRange('2026-12-21 ~ 2026-12-27'), published, intro,
  events: [{headline, detail, source, date, narration?}],
  text, closing?, introNarration?, video, videoLen
旁白取词顺序：introNarration（缺省：标题 + 日期范围 + intro）；
每条事件 narration（缺省：headline + detail）；closing（缺省一句套话）。
narration 里数字要写成读出来的样子（如“七千五百四十亿”“十二分之一”）。

输出：MP4（H.264 + AAC, 1280x720, faststart）+ 可选海报 PNG（标题页）。
stdout 打印一行 JSON：{output, poster, durationSec, videoLen, sizeBytes}，
把 videoLen 填回 js/news-summaries.js 对应条目即可。

依赖：/opt/hatch/bin/tts（旁白）、ffmpeg/ffprobe、Pillow、Noto Sans CJK 字体。
"""
import argparse
import json
import os
import re
import subprocess
import sys
import tempfile

from PIL import Image, ImageDraw, ImageFont

TTS = "/opt/hatch/bin/tts"
VOICE = "avocado_v2:MAI_03_zh_cn_033d776d"  # 平台解说音色
FONT_BOLD = "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc"
FONT_REG = "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"
FONT_INDEX = 2  # TTC 里 Noto Sans CJK SC 的下标
W, H = 1280, 720

# 平台配色：深空蓝 + 电光青 + 金
BG_TOP = (4, 7, 15)
BG_BOT = (11, 29, 51)
INK = (234, 242, 248)
INK_SOFT = (183, 201, 216)
INK_FAINT = (126, 150, 168)
CYAN = (34, 211, 238)
GOLD = (214, 178, 94)
PLATFORM = "具身智能人形机器人知识平台"


def font(bold, size):
    return ImageFont.truetype(FONT_BOLD if bold else FONT_REG, size, index=FONT_INDEX)


def wrap(draw, text, fnt, max_w):
    """按像素宽度折行：中文逐字，西文/数字串（如 GPT-6.2、4500）不拆。"""
    tokens = re.findall(r"[A-Za-z0-9][A-Za-z0-9._\-]*|\s+|.", text, flags=re.S)
    lines, cur = [], ""
    for tok in tokens:
        if tok == "\n":
            lines.append(cur.rstrip())
            cur = ""
            continue
        if draw.textlength(cur + tok, font=fnt) <= max_w or not cur.strip():
            cur += tok
        elif tok.strip() and all(c in "，。、；：！？）】」』%" for c in tok):
            cur += tok  # 标点不落行首
            lines.append(cur.rstrip())
            cur = ""
        else:
            lines.append(cur.rstrip())
            cur = tok.lstrip()
    if cur.strip():
        lines.append(cur.rstrip())
    return lines


def draw_lines(draw, lines, x, y, fnt, fill, line_h, align="left", box_w=None):
    for ln in lines:
        lx = x
        if align == "center" and box_w:
            lx = x + (box_w - draw.textlength(ln, font=fnt)) / 2
        draw.text((lx, y), ln, font=fnt, fill=fill)
        y += line_h
    return y


def background():
    img = Image.new("RGB", (W, H), BG_TOP)
    px = img.load()
    for y in range(H):
        t = y / H
        c = tuple(int(BG_TOP[i] + (BG_BOT[i] - BG_TOP[i]) * t) for i in range(3))
        for x in range(0, W, 4):
            for dx in range(4):
                px[x + dx, y] = c
    d = ImageDraw.Draw(img, "RGBA")
    #  faint 网格
    for gx in range(80, W, 80):
        d.line([(gx, 0), (gx, H)], fill=(120, 180, 220, 14), width=1)
    for gy in range(80, H, 80):
        d.line([(0, gy), (W, gy)], fill=(120, 180, 220, 14), width=1)
    # 右上青色光晕
    for r in range(340, 0, -20):
        d.ellipse([W - 180 - r, -220 - r, W - 180 + r, -220 + r],
                  fill=(34, 211, 238, 3))
    # 金色四角括号（与课程封面同一语言）
    m, arm, wdt = 28, 38, 3
    for cx, cy, sx, sy in [(m, m, 1, 1), (W - m, m, -1, 1), (m, H - m, 1, -1), (W - m, H - m, -1, -1)]:
        d.line([(cx, cy), (cx + sx * arm, cy)], fill=GOLD + (255,), width=wdt)
        d.line([(cx, cy), (cx, cy + sy * arm)], fill=GOLD + (255,), width=wdt)
    return img


def period_label(s):
    return "每月大事件" if s.get("period") == "monthly" else "每周大事件"


def title_slide(s):
    img = background()
    d = ImageDraw.Draw(img)
    cx = W // 2
    eyebrow = "科技新闻总结 · " + ("每月" if s.get("period") == "monthly" else "每周")
    f_eye = font(True, 26)
    d.text((cx - d.textlength(eyebrow, font=f_eye) / 2, 92), eyebrow, font=f_eye, fill=CYAN)
    f_cat = font(True, 88)
    cat = s["category"]
    d.text((cx - d.textlength(cat, font=f_cat) / 2, 140), cat, font=f_cat, fill=INK)
    f_per = font(True, 56)
    per = period_label(s)
    d.text((cx - d.textlength(per, font=f_per) / 2, 258), per, font=f_per, fill=GOLD)
    # 金色短线
    d.line([(cx - 70, 352), (cx + 70, 352)], fill=GOLD, width=4)
    f_date = font(False, 32)
    dr = s["dateRange"]
    d.text((cx - d.textlength(dr, font=f_date) / 2, 378), dr, font=f_date, fill=INK_SOFT)
    f_intro = font(False, 27)
    lines = wrap(d, s["intro"], f_intro, 980)[:3]
    draw_lines(d, lines, cx - 490, 452, f_intro, INK_SOFT, 42, align="center", box_w=980)
    f_plat = font(False, 22)
    d.text((cx - d.textlength(PLATFORM, font=f_plat) / 2, H - 64), PLATFORM,
           font=f_plat, fill=INK_FAINT)
    return img


def event_slide(s, idx, ev, total):
    img = background()
    d = ImageDraw.Draw(img)
    # 顶栏
    f_top = font(True, 23)
    d.text((90, 54), "科技新闻总结", font=f_top, fill=CYAN)
    right = f"{s['category']} · {s['dateRange']}"
    d.text((W - 90 - d.textlength(right, font=f_top), 54), right, font=f_top, fill=INK_FAINT)
    d.line([(90, 102), (W - 90, 102)], fill=(60, 90, 115), width=2)
    # 编号徽章
    bx, by, r = 126, 196, 36
    d.ellipse([bx - r, by - r, bx + r, by + r], outline=GOLD, width=3)
    f_num = font(True, 38)
    num = str(idx + 1)
    d.text((bx - d.textlength(num, font=f_num) / 2, by - 27), num, font=f_num, fill=GOLD)
    # 标题 + 详情
    f_head = font(True, 47)
    head_lines = wrap(d, ev["headline"], f_head, 980)[:3]
    y = draw_lines(d, head_lines, 196, 158, f_head, INK, 62)
    f_det = font(False, 30)
    det_lines = wrap(d, ev["detail"], f_det, 980)[:6]
    draw_lines(d, det_lines, 196, y + 22, f_det, (199, 214, 226), 48)
    # 底栏：来源 + 日期 / 进度
    f_src = font(False, 24)
    src = f"{ev.get('source', '')} · {ev.get('date', '')}"
    d.text((90, H - 78), src, font=f_src, fill=INK_FAINT)
    prog = f"{idx + 1} / {total}"
    d.text((W - 90 - d.textlength(prog, font=f_src), H - 78), prog, font=f_src, fill=INK_FAINT)
    bar_w = 220
    d.rounded_rectangle([W - 90 - bar_w, H - 44, W - 90, H - 38], radius=3, fill=(50, 75, 95))
    fill_w = bar_w * (idx + 1) / total
    d.rounded_rectangle([W - 90 - bar_w, H - 44, W - 90 - bar_w + fill_w, H - 38],
                        radius=3, fill=CYAN)
    return img


def closing_slide(s):
    img = background()
    d = ImageDraw.Draw(img)
    cx = W // 2
    f_head = font(True, 54)
    head = "本月总结" if s.get("period") == "monthly" else "本周总结"
    d.text((cx - d.textlength(head, font=f_head) / 2, 168), head, font=f_head, fill=GOLD)
    d.line([(cx - 70, 262), (cx + 70, 262)], fill=GOLD, width=4)
    f_body = font(False, 31)
    lines = wrap(d, s.get("closing") or "以上就是本期总结。", f_body, 960)[:5]
    draw_lines(d, lines, cx - 480, 310, f_body, INK_SOFT, 50, align="center", box_w=960)
    f_plat = font(False, 22)
    d.text((cx - d.textlength(PLATFORM, font=f_plat) / 2, H - 64), PLATFORM,
           font=f_plat, fill=INK_FAINT)
    return img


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


def segments(s):
    """返回 [(slide_image, narration_text), ...]"""
    title_narr = s.get("introNarration") or (
        f"{s['category']}，{period_label(s)}。{spoken_date_range(s['dateRange'])}。{s['intro']}")
    segs = [(title_slide(s), title_narr)]
    total = len(s["events"])
    for i, ev in enumerate(s["events"]):
        narr = ev.get("narration") or f"{ev['headline']}。{ev['detail']}"
        segs.append((event_slide(s, i, ev, total), narr))
    segs.append((closing_slide(s), s.get("closing") or "以上就是本期总结。"))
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


def main():
    ap = argparse.ArgumentParser(description="科技新闻总结视频生成")
    ap.add_argument("--input", required=True, help="总结对象 JSON 文件")
    ap.add_argument("--output", required=True, help="输出 MP4 路径")
    ap.add_argument("--poster", default="", help="海报 PNG 路径（标题页；缺省不生成）")
    ap.add_argument("--voice", default=VOICE)
    ap.add_argument("--speed", type=int, default=90)
    ap.add_argument("--pause", type=float, default=0.4, help="每段后停顿秒数")
    args = ap.parse_args()

    with open(args.input, encoding="utf-8") as f:
        s = json.load(f)
    segs = segments(s)

    workdir = tempfile.mkdtemp(prefix="summary-video-")
    clips = []
    for i, (img, narr) in enumerate(segs):
        slide = os.path.join(workdir, f"slide-{i:02d}.png")
        img.save(slide)
        if i == 0 and args.poster:
            os.makedirs(os.path.dirname(os.path.abspath(args.poster)), exist_ok=True)
            img.save(args.poster)
        audio = os.path.join(workdir, f"seg-{i:02d}.mp3")
        run([TTS, "speak", "--voice", args.voice, "--language", "zh",
             "--speed", str(args.speed), "--output", audio, "--text-stdin"],
            stdin=narr)
        dur = probe_duration(audio) + args.pause
        clip = os.path.join(workdir, f"clip-{i:02d}.mp4")
        run(["ffmpeg", "-y", "-v", "error",
             "-loop", "1", "-framerate", "30", "-i", slide,
             "-i", audio,
             "-t", f"{dur:.3f}",
             "-vf", "scale=1280:720,format=yuv420p",
             "-r", "30", "-c:v", "libx264", "-preset", "medium", "-crf", "20",
             "-af", "apad", "-c:a", "aac", "-b:a", "128k", "-ar", "44100",
             clip])
        clips.append(clip)
        print(f"segment {i}: {dur:.1f}s  {narr[:36]}...", file=sys.stderr)

    listfile = os.path.join(workdir, "concat.txt")
    with open(listfile, "w", encoding="utf-8") as f:
        for c in clips:
            f.write(f"file '{c}'\n")
    os.makedirs(os.path.dirname(os.path.abspath(args.output)), exist_ok=True)
    run(["ffmpeg", "-y", "-v", "error",
         "-f", "concat", "-safe", "0", "-i", listfile,
         "-c:v", "libx264", "-preset", "medium", "-crf", "20",
         "-c:a", "aac", "-b:a", "128k", "-ar", "44100",
         "-movflags", "+faststart", args.output])

    dur = probe_duration(args.output)
    size = os.path.getsize(args.output)
    print(json.dumps({
        "output": args.output,
        "poster": args.poster or None,
        "durationSec": round(dur, 1),
        "videoLen": f"{int(dur) // 60:02d}:{int(round(dur)) % 60:02d}",
        "sizeBytes": size,
        "segments": len(segs),
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
