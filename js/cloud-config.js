// 具身智能人形机器人知识平台 · 云端配置
// 填好下面四项，网站即接通 Supabase（账号/进度/评论/新闻）与 R2（视频）。
// 全部留空 = 游客模式：网站照常可用，进度与收藏只保存在本机浏览器。
// 注意：这里只放公开可读的 anon key（前端可见是正常的），绝不要放 service_role key。
window.CLOUD_CONFIG = {
  // Supabase 项目 URL，例如 https://abcdefghijklm.supabase.co
  // 位置：Supabase 控制台 → 左侧 Settings → API → Project URL
  // 项目 eihk-platform（新加坡，Free），2026-12-21 建好
  supabaseUrl: 'https://laxjntacvlsyjbjuuqnz.supabase.co',
  // Supabase anon public key（很长的一串，以 eyJ 开头）
  // 位置：Supabase 控制台 → 左侧 Settings → API → Project API keys → anon public
  supabaseAnonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxheGpudGFjdmxzeWpianV1cW56Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc4MjI3NjUsImV4cCI6MjExMzM5ODc2NX0.IxMtSbQ-6bdj2KNPWWkEd8yMFoTEDCuwmkkKdWDeDjI',
  // R2 视频公开域名，例如 https://pub-xxxxxxxxxxxxxxxx.r2.dev
  // 位置：Cloudflare 控制台 → R2 → 存储桶 → Settings → Public Development URL
  // 留空则视频走 Cloudflare Pages 本地文件（注意：超过 25 MiB 的两个视频必须走 R2）
  videoCdn: '',
  // Cloudflare Turnstile 站点密钥（选填，不填则注册/登录不做人机验证）
  // 位置：Cloudflare 控制台 → Turnstile → Add site → 复制 Site key
  // 注意：填了这里，还要在 Supabase 控制台 → Authentication → CAPTCHA 里启用并填 Secret key，验证才生效
  turnstileSiteKey: ''
};
