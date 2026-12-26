# DouyinBoost · 抖音满血画质 + 实时 GPU 超分 + 去 PCDN（Chrome 插件）

基于真实抖音网页端 HAR 抓包与 `xgplayer` 运行时逆向定向打造：

## 核心能力
1. **强制拉取服务器最高画质 & 最高码率 & 128k 音轨**（[`src/stream_boost.js`](./src/stream_boost.js)）
   - 拦截 `/aweme/v1/web/` 视频接口（`fetch` + `XHR`），按分辨率档位（4K > 2K > 1080p > 720p）、高帧率（60fps）与有效码率自动评分，**剔除低码率糊档**，锁死每条视频的真最高画质；
   - 解封 `bitrateSelector` 白名单与 1 Mbps 初始估速限制（拉满到 25 Mbps）；
   - 劫持 `bit_rate_audio`，强制锁定 **128k AAC-LC** 音轨，告别 42 kbps 糊音质。
2. **WebGL2 实时多阶 GPU 超分 + 去压缩伪影管线**（[`src/gpu_sr.js`](./src/gpu_sr.js)）
   - **Pass 1**：边缘保留双边去噪 + 去低码率色块（Deblock）；
   - **Pass 2**：立方锐化上采样到 Retina 2x 物理像素 + AMD FidelityFX RCAS 自适应锐化 + 防白边（Anti-Ringing）+ 局部微对比度；
   - 支持 **极锐通透 / 自然超清 / 动漫游戏 / 关闭** 四档预设，按 **`Alt + S`** 可一键开启**左右分屏滑块实时对比**。
3. **彻底屏蔽 PCDN 调度 & 激进预加载**（[`rules_pcdn.json`](./rules_pcdn.json)）
   - 网络层拦截 `vc-gate-edge.ndcpp.com`，运行时写死 `openPCDN: false` / `openPreloadPCDN: false`；
   - 将预加载时长从 5s 提至 **20s**、缓冲上限提至 **60s**，匹配高速宽带。
4. **推荐流净化 & 埋点瘦身**（[`rules_junk.json`](./rules_junk.json)）
   - 接口层自动剔除推荐流中的直播间（`cell_room`）和广告卡片（`is_ads`），省去划过直播偷跑的 24 MB FLV 流量；
   - 屏蔽 `mcs.zijieapi.com` / `mon.zijieapi.com` 等纯埋点监控与小游戏预载，**严格放行风控安全域名，不触发验证码**。

## 安装方式
1. Chrome 打开 `chrome://extensions/` → 开启右上角 **开发者模式** → **加载已解压的扩展程序**；
2. 选择本目录：`/Users/murin/Documents/chrome-extensions/douyin-boost`；
3. 刷新 `https://www.douyin.com/`，点击插件图标即可查看实时码率/音轨/超分状态，按 **`Alt + S`** 可随时拖动红线对比原画与 GPU 超分效果。

## v1.1.1

超分优先跟随视频帧刷新，避免两条渲染循环同时运行。强度滑块支持 0.01 步进，调节画质时不再重复更新网络规则。
