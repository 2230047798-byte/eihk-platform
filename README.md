# 具身智能人形机器人知识平台 · 公开静态版（部署第 1 步）

纯静态网站前端，可直接部署到 Cloudflare Pages（或任何静态托管）。不含任何服务器代码。

## 目录结构

```
public-site/
├── index.html          入口（Hash 路由 SPA）
├── 404.html            非 SPA 托管下的回退页
├── _redirects          Cloudflare Pages SPA 回退：/* -> /index.html
├── css/style.css       全部样式（米白底 + 墨绿 + 深色三维舞台，手机优先）
├── js/
│   ├── data.js         全部内容数据（由 public-site-build/build_data.py 从本地素材生成）
│   ├── app.js          路由 + 全部页面渲染
│   └── viewer.js       三维课堂（Three.js GLB 查看器）
├── vendor/             本地 Three.js 0.160.0（three.module.js / GLTFLoader / OrbitControls / BufferGeometryUtils）
└── assets/
    ├── models/         8 个课程 GLB（关节、手、夹爪 v3、激光雷达、IMU、谐波、深度相机、驱动器）
    ├── videos/         9 条解说视频（见下方 R2 说明）
    ├── covers/         10 张课程封面
    ├── exploded/       8 张爆炸拆解图
    ├── robots/         31 张人形机器人图 + 10 张机械臂图
    ├── dc/             6 张数据采集示意图
    ├── muse-icon-app-1024.png / muse-icon-official.svg
```

## 路由

| 路由 | 页面 |
| --- | --- |
| `#/` | 首页（大标题、4 模块卡片、统计条、今日一题） |
| `#/courses` | 课程库（4 模块 + 9 门拆解课 + 减速器模块 + 数据采集三页） |
| `#/course/:id?tab=model\|principle\|video\|quiz` | 课程详情（三维课堂 / 运转原理 / 解说视频 / 课后练习） |
| `#/reducers?type=harmonic\|planetary\|rv` | 三大减速器统一模块（对比表 + 6 道测验） |
| `#/dc` `#/dc/article` `#/dc/video` `#/dc/quiz` | 数据采集三页 |
| `#/robots` `#/robots/:id` | 机器人档案（31 人形 + 10 机械臂，按公司分组、可搜索） |
| `#/ai` `#/ai/:id` `#/article/:id` | AI 大模型 25 卡 + 8 篇行业要点文章 |
| `#/news` `#/news/:id` | 科技新闻（静态快照，22 条） |
| `#/learning` | 我的学习（进度环、课程进度、收藏） |
| `#/settings` | 设置（界面语言、导出/清除本机数据、版本与路线图） |
| `#/account` | 我的账号（第 2 步占位说明，不做假登录） |
| `#/search?q=` | 全局搜索 |

## 本地运行

```bash
cd public-site
python3 -m http.server 8321
# 打开 http://localhost:8321/
```

## 部署（Cloudflare Pages）

1. 把 `public-site/` 推到 GitHub 仓库（或直接 `wrangler pages deploy`）。
2. Cloudflare Pages → Create → 选仓库 → Build command 留空、Output directory 填仓库里 `public-site` 的相对路径（或把仓库根目录设为 public-site）。
3. `_redirects` 已提供 SPA 回退，无需额外配置。

## 视频与 R2（部署时必读）

Cloudflare Pages 单文件上限 25 MiB，以下视频超过该上限，**部署时必须改走 R2**：

- `assets/videos/data-collection-lesson.mp4`（38.2 MB）
- `assets/videos/dexterous-hand-lesson-v2.mp4`（26.0 MB）

做法：把 `assets/videos/` 全部上传到 R2 公开桶（脚本见 `../deployment-plan/r2-upload.sh`，指南见 `../deployment-plan/CLOUDFLARE-SETUP.md` 第三至五节），然后在 `js/cloud-config.js` 里把 `videoCdn` 设为 R2 公开域名（例如 `https://pub-xxxxxxxxxxxxxxxx.r2.dev`），前端会自动把视频地址切换过去；封面与模型仍可留在 Pages。`js/data.js` 里的 `meta.videoCdn` 仍可作为备用钩子（优先读 `cloud-config.js`）。

## 第 2 步对接（已完成，需填配置启用）

- **账号**：`#/account` 已接真实 Supabase Auth（邮箱注册 + 验证登录 + 忘记密码 + 个人资料修改 + 退出登录）。Supabase JS 客户端（v2.120.1 UMD）已下载到本地 `vendor/supabase.min.js`（与 Three.js 同样本地化：CDN 版在验证环境的 Chrome 里因 SSL 拦截加载失败，本地版零外部请求）。配置在 `js/cloud-config.js`（`supabaseUrl` 与 `supabaseAnonKey`）；未填配置时账号页显示诚实占位说明，不做假登录。建表 SQL 与开项目指南见 `../deployment-plan/supabase-schema.sql` 与 `../deployment-plan/SUPABASE-SETUP.md`。
- **进度/收藏同步**：本地键 `eihk-public-v1`（localStorage）：`{done, fav, scores, lang}`。登录后自动与 Supabase 的 progress / favorites / quiz_scores 表双向合并（云端与本机取并集，测验取最佳成绩）；未登录时仍可游客使用，只存本机。
- **评论同步**：课程详情页新增「讨论」页签，评论存在 Supabase comments 表，按课共享；所有人可读，发表需登录，本人或管理员可删除。未接通时不显示假评论。
- **新闻自动更新**：`js/data.js` 的 `news` 数组目前是 2026-12-21 的静态快照（22 条，见 `public-site-build/news-snapshot.json`）。接通后前端优先读 Supabase news 表（GitHub Actions 每小时抓取写入，见 `../deployment-plan/github-actions/`），失败或无数据时回退到静态快照。
- **RV 模型**：已上线。`assets/models/rv.glb`（30 个零件、5 组，绿色摆线轮）、`assets/videos/rv-lesson.mp4`（155.7 秒、10 章）、海报与爆炸图齐全；减速器统一模块的 RV 页签与第 9 门拆解课共用同一模型。摆线轮与针齿为齿顶对齿顶示意啮合，不宣称真实摆线共轭齿形（课程内已注明）。

## 已知缺口（诚实记录）

- 机器人档案：本地只有 31 款人形机器人 + 10 款机械臂；平台另有约 22 款暂缺（无本地图片与数据），未编造。
- 机器人多图画廊：本地每款只有一张主图，画廊待后续同步。
- AI 模型图标：除 Muse 使用官方图标外，其余 24 张用中性字母标识，不冒用官方 Logo。
- 6 步运转原理配图：各步专属示意图暂缺，现用爆炸拆解图作步骤配图（页面内已注明）。
- 夹爪课程：三维模型为 v3 版（按乐聚 Kuavo 4Pro 装配工艺重建），运转原理文案仍为通用结构版；v3 专属文案待从平台同步。课程内不出现 SOP 相关字样。
- 驱动器课程测验：原始内容包 10 道题答案全为 A，已按包内要求打散为 [0,0,1,2,0,1,3,0,2,1] 并同步调换选项顺序。
- RV 减速器：第 9 门拆解课已上线（模型、视频、海报、爆炸图、6 步原理、3 道测验齐全）；统一模块 RV 页签加载同一模型。

## 内容来源

`js/data.js` 由 `../public-site-build/build_data.py` 生成，来源：各课程 `*-course-content.md`、内部驱动器内容包、`joint-explorer-v5.html`（关节课）、`robot-profiles/robots.json` 与 `arms.json`、减速器对比图数据、新闻快照 `../public-site-build/news-snapshot.json`。AI 卡片简介与 8 篇行业文章为新写内容，只写公开、可核查的概括，不含未公开版本号与参数。
