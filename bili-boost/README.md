# BiliBoost · B站原站精准加速与丝滑瀑布流（Chrome 插件）

保留 **100% Bilibili 原版界面与全部功能**，完全基于真实网络 HAR 抓包与线上 JS 源码逆向定向修复，把原版 B站治得像 YouTube 一样丝滑。

---

## 抓包 & 源码实锤：B站网页端到底干了哪些“坏事”？

以下全部来自真实国内直连环境 HAR 抓包与 B站首页线上源码（`laputa-home`）的实测记录：

1. **源码硬编码「强行假睡 500ms」**
   - B站首页下拉加载与刷新逻辑里直接写死了 `const gtn = 500; await Promise.allSettled([feedRcmd(), So(500)])`。
   - 哪怕你的网速再快、接口秒回，前端也会**强行 `setTimeout(500)` 睡够半秒**，让你盯着灰骨架屏干等。
2. **下拉加载触发线极晚 + 永远缺 3 个灰格子**
   - 源码里触发下一批的判定是 `loadMoreAnchor.getBoundingClientRect().bottom + 200 <= window.innerHeight`——意思是必须把灰方块**滚进屏幕往上 200px 以后**才开始发请求，绝不提前预加载。
   - 加上每次固定只返回 **12 个视频**，大屏一行 **5 列**（`12 = 5 + 5 + 2`），右下角永远强迫症一样留着 3 个大灰块。
3. **起假名字的「伪装 PCDN」**
   - 除了传统的慢速 `*.mcdn.bilivideo.cn`，抓包里还混入了第三方 PCDN 域名（如 `*.edge.mountaintoys.cn`），甚至出现了 **`upos-lcdn-cqgl01.solseed.cn`**——故意以 `upos-` 开头伪装成官方高速节点，骨子里仍是 `lcdn`（PCDN）。
4. **视频跑官方节点，后台照样悄悄连 P2P 白嫖上传带宽**
   - 视频主画面走官方 `upos-sz-estgoss.bilivideo.com` 实测能跑到 **85 Mbps（10.6 MB/s）**，但播放页后台同时默默挂着一条 **`wss://hw-edge-v2.solseed.cn:8444/webrtc`** 长连接，随时准备拿家宽上行给别人传视频分片。
5. **好好的 HTTP/2 不用，把 96% 的封面塞去远古 HTTP/1.1 排队**
   - 同一根宽带下，`i0.hdslb.com` 走 **`HTTP/2.0`（平均 5 ms）**；但 B站把首页 **104 张封面全塞给了只支持 `HTTP/1.1` 的 `i1.hdslb.com`**，Chrome 被死死限制在 6 个并发连接上排队（单张光排队 `blk` 就要白等 30–47 ms），封面只能挤牙膏一样一块一块蹦出来。
6. **刷一次首页，45% 的网络请求全在「打小报告」**
   - 裸跑一次首页共 332 个请求，其中光 `data.bilibili.com` 行为监控埋点就占了 **148 个（45%）**，外加 `cm.bilibili.com` 广告 14 个、直播推广与游戏推广接口若干。
7. **重度 DOM 堆积 + 鼠标扫过偷跑播放器**
   - 下滑仅 3 屏页面就会堆出 **3,575 个 DOM 节点**、**379 个内联 SVG**；鼠标顺路扫过卡片还会动态塞入完整 `<video>` 播放器去拉预览流和弹幕。

---

## BiliBoost v1.3.2 精准修复方案

- **丝滑瀑布流引擎**（[`src/feed_guard.js`](./src/feed_guard.js)）：
  1. **提前 1.5 屏主动铺卡**：修正 `.load-more-anchor` 判定偏移（`+1200px`）并在锚点距视口不足 1.5 屏时轻推加载，让 B站自身的 500ms 等待在屏幕下方提前悄悄跑完，灰骨架屏肉眼不可见（不覆写全局 `setTimeout`，避免误伤页面其他定时器）。
  2. **2 批串行预取队列 + `bvid` 去重 + `img.decode()` 预解码**：后台按序用 WBI 签名囤好 2 批推荐并自动过滤重复卡片，将精确匹配的 `.avif` 封面提前经 `i0.hdslb.com`（HTTP/2）解码进内存，下滑 0 ms 秒出。
  3. **极简调试日志**：DevTools Console 开启 Verbose 后可查看 `[BiliBoost]` 命中与拦截状态。
- **图床 HTTP/1.1 → HTTP/2 网络层直切**（[`rules_img_h2.json`](./rules_img_h2.json)）：通过 Chrome 原生 `declarativeNetRequest` 将 `i1/i2.hdslb.com` 重定向至 `i0.hdslb.com`，零 JS 开销、不破坏官方预热缓存。
- **网络层零开销拦截埋点、广告与 P2P 信令**（[`rules_junk.json`](./rules_junk.json)）：原生屏蔽 `data.bilibili.com/log/`、`cm.bilibili.com`、`impression.biligame.com`、首页直播推广以及 `solseed.cn` / `mountaintoys.cn` 的 WebRTC P2P WebSocket。
- **视频页精准去伪装 PCDN + 防 AV1 软解**（[`src/video_cdn.js`](./src/video_cdn.js)）：仅在视频播放页运行，自动过滤 `mcdn` / `lcdn` / `solseed.cn` / `mountaintoys.cn` / `szbdyd.com`，优先真官方 `upos-*.bilivideo.com`；当某清晰度（如 HEVC）所有候选全为 PCDN 时，`auto` 模式自动借用同页官方节点兜底改写（原 PCDN 保留作备选），并通过 `PerformanceObserver` 实时上报真实播放节点。
- **原生流畅滚动**（[`src/smooth.css`](./src/smooth.css)）：使用 `content-visibility: auto` 跳过屏幕外卡片布局与重绘。

---

## 安装与使用

1. 克隆总仓库到本地（若已克隆直接 `git pull`）：
   ```bash
   git clone https://github.com/ghmurin/chrome-extensions.git
   ```
2. Chrome 打开 `chrome://extensions/` → 开启右上角 **开发者模式** → **加载已解压的扩展程序** → 选择 `chrome-extensions/bili-boost` 目录。
3. 直接打开 `https://www.bilibili.com/` 正常使用，点击右上角 **BiliBoost ⚡** 图标可实时查看视频命中节点或调整开关。

## v1.3.3

升级保留悬停预览和预取偏好。面板实时更新视频节点，非 B 站页面禁用刷新按钮。
