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
## 2026-12-21 第三批：机械臂白底统一

人形机器人 30 款统一白底后，用户指出机械臂 10 款里节卡 JAKA、艾利特 Elite、ABB 的图还是截图感、不是白底。逐张检查 10 款机械臂（见下表），换了 4 张；其余 6 张本身就是白底/透明底全身图，未动。

逐张判定（边角像素实测）：

| 文件 | 型号 | 原图判定 |
|---|---|---|
| `ur-ur5e.png` | UR5e | 白底全身（边角 252），未动 |
| `franka-fr3.jpg` | Franka FR3 | 白底全身（边角 254），未动 |
| `kuka-iiwa-14-r820.png` | KUKA LBR iiwa 14 R820 | 纯白底全身（边角 255），未动 |
| `abb-gofa-crb-15000.jpg` | ABB GoFa CRB 15000 | 原图边角 252 接近白底，但用户点名截图感，换成 ABB 官方新闻稿纯白大图 |
| `fanuc-crx-10ia.jpg` | FANUC CRX-10iA | 纯白底全身（边角 255），未动 |
| `aubo-i5.jpg` | AUBO i5 | 白底全身（边角 249），未动 |
| `jaka-zu7.webp` | JAKA Zu 7 | 浅灰底（边角 242），卡片上呈灰色方块，换 |
| `dobot-cr5.png` | Dobot CR5 | 透明底全身（边角透明度 0），白卡上显示为白底，未动 |
| `elite-ec66.webp` | Elite EC66（艾利特） | 深藏青底（边角 RGB 6,9,27），换 |
| `flexiv-rizon4.png` | Flexiv Rizon 4 | 透明底但只有 350×400 的扁平 CAD 渲染图，截图感，换成官方高清产品图 |

| 文件 | 型号 | 原图问题 | 新图来源 |
|---|---|---|---|
| `jaka-zu7.webp` | JAKA Zu 7 | 浅灰底（242） | https://robotindustries.com/web/image/product.image/69/image_1024/JAKA%20Zu%207%20cobot?unique=0c37b36（同款官方产品图，红银配色、JAKA 标志、“JUST ALWAYS KEEP AMAZING”，纯白底全身，900×800，转 webp，18KB） |
| `elite-ec66.webp` | Elite EC66（艾利特） | 深藏青底 | https://unchainedrobotics.de/cdn-cgi/image/width=1920,quality=80/https://uploads.unchainedrobotics.de/media/products/EC66_PB1_a7994599.png（EC66 白色机身、腕部绿灯、关节浮雕标志，纯白底全身，850×850，转 webp，9KB） |
| `abb-gofa-crb-15000.jpg` | ABB GoFa CRB 15000 | 边角 252 近白底，用户仍觉截图感 | https://resources.news.e.abb.com/images/2021/2/22/0/ABB_GoFa_CRB15000_01.jpg（ABB 官方新闻稿图，ABB 标志 + “CRB 15000 COLLABORATIVE”，纯白底全身，1280×1348，65KB） |
| `flexiv-rizon4.png` | Flexiv Rizon 4 | 350×400 扁平渲染图，截图感 | https://flexiv-web-us.flexiv.us/uploaded/en/ProductParameter/cover/2025/06/20/2z38af3dcoa.png（Flexiv 官网 Rizon 产品页封面原图，深灰机身 + 白色关节盖 + 青色环线，透明底；按透明通道紧裁后缩到 900 宽合白底，900×1288，432KB。注：带 OSS 处理参数的版本下载后有横向条纹损坏，改用无参数原图，干净） |

## 说明（第三批）

- 全部新图都是对应型号的真实产品照片/官方渲染图，没有 AI 生成图，也没有拿别型号冒充。换完后已逐张看过：每张都是对应型号、全身、白底（边角实测 254–255）。
- 原图已备份在 `/tmp/arms-orig-backup/`（不在网站目录内；仓库历史也有旧版）。
- 未动的 6 张：UR5e、Franka FR3、KUKA iiwa、FANUC CRX-10iA、AUBO i5、Dobot CR5（透明底）。ABB 原图已是近白底，是应用户点名才换的更干净的官方大图。
- Flexiv 一点说明：Rizon 产品页是系列页（Rizon 4 / 4s / 10 / 10s 共 4 款），封面图为 Rizon 系列官方主图，深灰配色即 Rizon 4 的官方产品外观；另有一张 Flexiv 官网主视觉图（product.png）是带控制箱的场景图，有环境，不适合卡片，未采用。

## 2026-12-21 第四批：夸父 4Pro 图片纠错（用户两次指出旧图不对）

用户两次指出 4Pro 卡片的图不是 4Pro。逐张验看后确认：旧图确实不是 4Pro。

旧图判定（已换掉，备份在 /tmp/kuavo-verify/old-kuavo-4pro-backup.png，仓库历史也有旧版）：
旧 `kuavo-4pro.png` 是银黑配色、封闭头盔（黑色面罩 + 圆形耳盘）、胸口写 KUAVO、银色大腿、侧面行走姿态。
对照乐聚自己的招股书产品总表（2026-05 深交所创业板 IPO 招股书“主要产品图”，新浪转载图 2）：
- Kuavo4pro（1.66m / 55kg / 40 自由度）配图是镂空环形头 + 白色打孔胸甲 + 黑腿；
- Kuavo4（1.52m / 51kg / 40 自由度）配图是封闭头盔 + 银胸 + 银大腿——与旧图是同一款设计；
- Kuavo3（1.48m / 48kg / 38 自由度）配图是另一款更粗壮、全白、黑色盖子头的设计，与旧图也不一样。
结论：旧图是夸父 4（Kuavo4，非 Pro），不是 4Pro；用户说的“是三代的图”方向对（确实不是 4Pro），但精确型号是 4 代而不是 3 代。

新图判定：4Pro 的正确外观是镂空环形头 + 白色打孔胸甲 + 黑腿，三个独立来源一致——
1. 乐聚官网产品页（标题即“KUAVO 4Pro Humanoid Robot”，https://www.lejurobot.com/en/products/kuavo-my）：4 张主视觉图全是环形头设计，02 号主视觉图和 03 号参数图都直接标注 KUAVO 4Pro，参数 1.66m / 55kg / 22-40 自由度；
2. 乐聚官方使用手册站（kuavo.lejurobot.com）的 4Pro 官方渲染图（Showroom 版，带灵巧手）；
3. 乐聚招股书产品总表 Kuavo4pro 一行配图。

| 文件 | 型号 | 原图问题 | 新图来源 |
|---|---|---|---|
| `kuavo-4pro.png` | 乐聚 夸父 KUAVO 4Pro | 旧图是夸父 4（Kuavo4）的封闭头盔设计，不是 4Pro | 乐聚官方手册站 4Pro 渲染图，经 SkyTeam Labs 转载页注明“official render from Leju's manual site”：https://skyteamlabs.com/robots/images/leju-kuavo-4-pro.webp（800×534 白底正面全身）；已按机器人外框紧裁成 275×522 PNG，76KB。同一设计已在乐聚官网产品页与招股书总表交叉验证，均标注 KUAVO 4Pro |

## 说明（第四批）

- 更正第二批的一条旧结论：之前写“没动 kuavo-4pro.png（已核对乐聚官方 4Pro 图库，那张就是真正的 4Pro）”是错的——当时对照的 originofbots 4Pro 图库那两张图根本没打开看过。现已逐张看过 originofbots 图库 4 张（全是封闭头盔设计，与招股书 Kuavo4 一致），不再采信该站的型号标注；以乐聚官网、招股书、手册站三处官方来源为准。
- 新图是对应型号的官方渲染图，没有 AI 生成图，也没有拿别型号冒充。换完后已逐张看过：环形头、打孔胸甲、黑腿、灵巧手，全身、白底，与官网 4Pro 一致。
