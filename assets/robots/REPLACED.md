# 机器人卡片图更换清单

2026-12-21 核对全部 31 张人形机器人图（`assets/robots/` 根目录，不含 `arms/` 机械臂图）。
合格标准：头、躯干、腿都在画面里。21 张合格，10 张原图本身不是全身照（CSS 改 `contain` 也修不了），已换成真实全身产品图，同名覆盖，网站代码不用改。

## 更换的 10 张

| 文件 | 型号 | 原图问题 | 新图来源 |
|---|---|---|---|
| `apptronik-apollo.jpg` | Apptronik Apollo | 半身照，膝盖以下被截掉 | TechCrunch 官方新闻配图：https://techcrunch.com/wp-content/uploads/2023/08/Apollo-Standing.png（白底全身站姿，1080×1534） |
| `engineai-pm01.jpg` | 众擎 EngineAI PM01 | 半身照，只有头和躯干 | 众擎机器人官网产品图：https://cn-engineai-1304599088.cos.ap-guangzhou.myqcloud.com/uploads/upload/images/20250804/58904aa03f0bfc5d6c1818cdaa240f07.png（官方透明底全身正视图，800×800） |
| `figure-02.webp` | Figure 02 | 半身照，腰部以下被截掉 | https://humanoidonline.com/robots/figure-02.jpg（全身正视图，379×696） |
| `figure-03.webp` | Figure 03 | 半身照，大腿中部以下被截掉 | https://lider-3d.ru/upload/iblock/ca3/t0up1q52v1ex4e9phmg1t9nzbmej334a.jpg（白底全身，900×900） |
| `fourier-gr3.png` | 傅利叶 GR-3 | 宣传拼图，主图是半身特写，全身图只占一小块 | https://cdn.eweek.com/gr3.png（白底全身产品图，793×846） |
| `galbot-et1.webp` | 银河通用 Galbot ET1 | 只有头和肩膀的特写 | 银河通用官网：https://oss-cn-beijing.galbot.com/online/portal/website/posters/et1-spec-robot-v3.webp（官方全身行走姿态，透明底，900×1500） |
| `kuavo-3.png` | 乐聚 夸父 KUAVO 3.0 | 半身照，只到腰部 | https://hynhxfggrgpuxdvtnvch.supabase.co/storage/v1/object/public/product_media/derived/5929cec117a66f5b0b6c3cde/w-640.webp（白底全身，透明底，640×1103） |
| `noetix-n2.jpg` | 松延动力 Noetix N2 | 半身照，腰部以下被截掉 | https://roboxdb.com/api/v1/assets/robots/noetix-n2/gallery/13e1296e6743d548ed4aa9d962fd953797589f833e0f1d1dff0c29f46fd22f89.png（白底全身正视图，1280×1280） |
| `one-x-neo.webp` | 1X NEO | 半身照，腰部以下被截掉，画面里还有一个人 | 1X 官网：https://www.1x.tech/_next/image?url=%2F_next%2Fstatic%2Fmedia%2Fneo.134ef894.webp&w=2048&q=75（官方全身图，透明底，1087×1600） |
| `unitree-h2.png` | 宇树 H2 | 半身照，只有头和躯干 | https://www.robotlab.com/wp-content/uploads/2026/09/unitree-h2-h2.png（全身产品图，透明底，900×1600） |

## 说明

- 全部新图都是真实产品照片/官方渲染图，没有 AI 生成图。换完后已逐张看过：每张都是对应型号，头和腿完整。
- 透明底图片（PM01、ET1、KUAVO 3.0、NEO、H2）在白底卡片上显示正常。
- 原图已备份在 `/tmp/robots-orig-backup/`（不在网站目录内）。
- 其余 21 张（智元灵犀 X2 / 远征 A2、Agility Digit / Digit 5、波士顿 Atlas、众擎 SE01 / T800、傅利叶 GR-2、银河 G1、乐聚 4Pro / 5、魔法原子小麦、Roban 2、星动 STAR1、Sanctuary Phoenix、特斯拉 Optimus、Titan O1、优必选 Walker S2、宇树 G1 / H1、小鹏 IRON）本身就是全身照，未动。

## 2026-12-21 第二批：白底统一

用户要求机器人卡片图风格统一、全部白底。把上面“本身就是全身照”里背景不是纯白的 6 张换成白底全身图，Figure 02 顺手换了高清版，夸父五代裁成单台双足版。

| 文件 | 型号 | 原图问题 | 新图来源 |
|---|---|---|---|
| `boston-atlas.webp` | 波士顿动力 Atlas（电动版） | 实验室实拍，黄围栏 + 蓝光背景 | https://adoptarobot.com/wp-content/uploads/2026/06/robot-atlas-boston-dynamics-3.png（电动版 Atlas 全身，透明底，1500×1500，压成 1000×1000 webp，90KB） |
| `fourier-gr2.jpg` | 傅利叶 GR-2 | 深色背景 | https://softwareplanetgroup.co.uk/wp-content/uploads/2025/11/Fourier-Intelligence-–-GR-2.png（官方渲染图，白底全身，1024×1024，透明底压白存 JPG，62KB） |
| `agility-digit.jpg` | Agility Digit 4 | 仓库照片背景 | https://www.freethink.com/wp-content/uploads/2024/04/Agility-Robotics-Digit.png（白底全身正视图，900×1255，79KB） |
| `agility-digit5.jpg` | Agility Digit 5 | 照片背景 | https://techcrunch.com/wp-content/uploads/2026/11/Agility_Digit5_01.png（TechCrunch 官方新闻配图，三分之二正面全身；原图浅灰渐变底，用边缘梯度泛洪法洗成纯白，780×1300，104KB。注意：不要用 Digit 4 的图冒充 Digit 5，两代外观不同） |
| `xpeng-iron.jpg` | 小鹏 Iron | 活动现场照片背景 | https://cdn.roboatlas.ai/media/products/xpeng-iron/primary/79a5c9d43a25053453ad01f537a6f1fa69bc6860305a4656a8c5cb09670fcbfd.webp（官方渲染图，白底全身，840×840，38KB；手托下巴的官方造型） |
| `agibot-lingxi-x2.png` | 智元灵犀 X2 | 浅灰背景，且原文件 2.8MB | https://robodirectory.huskynarr.de/images/humanoid/agibot-lingxi-x2.webp（白底全身，黑头白身黄手/黄脚，451×654，165KB） |
| `figure-02.webp` | Figure 02 | 已是全身白底，但只有 379px 宽 | https://ynbhdahfkqziymbofjvo.supabase.co/storage/v1/object/public/robot-assets/figure-ai-figure-02/cleaned-1783999263952.png（同款全身白底高清版，1536×1024，压成 1024×683 webp，19KB） |
| `kuavo-5.png` | 乐聚 夸父五代 Kuavo-5 | 一张图并排两台机器人（双足版 + 轮式 5-W） | 未换图：原图裁剪，只留左边双足版（285×680，115KB） |

## 说明（第二批）

- 全部新图都是对应型号的真实产品照片/官方渲染图，没有 AI 生成图，也没有拿别型号冒充。换完后已逐张看过：每张都是对应型号、全身、白底。
- Digit 5 的浅灰底处理：先试了普通泛洪（把机器人银白部件也吃掉了，作废），后用 GrabCut（留了一大圈灰色光晕，作废），最后用“边缘梯度最小代价泛洪”（Sobel 梯度做路障，阈值 20）洗成纯白，机器人本体完整。
- 原图已备份在 `/tmp/robots-orig-backup/`（与第一批同一位置，不在网站目录内）。
- 没动 `kuavo-4pro.png`（已核对乐聚官方 4Pro 图库，那张就是真正的 4Pro）；`kuavo-3.png` 条目已下掉，文件未动。
