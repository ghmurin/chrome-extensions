# Chrome Extensions

个人轻量级 Chrome 浏览器插件合集，每个插件独立存放在各自的子目录中，互不干扰。

## 插件列表

| 目录 | 插件名称 | 简介 |
| :--- | :--- | :--- |
| [`liquid-glass-newtab/`](./liquid-glass-newtab) | **Liquid Glass 新标签页** | 极简纯色背景、iOS 液态玻璃风格的新标签页，支持分类文件夹二级菜单（支持外部直点直达）、仅输入网址自动匹配站点名与满铺图标、日历农历备忘与实时天气。 |
| [`bili-boost/`](./bili-boost) | **BiliBoost · B站原站精准加速** | 保留 100% B站原版界面，基于真实 HAR 抓包与线上源码逆向定向修复：HTTP/2 图床直切、瀑布流优化（提前触发加载 + 2 批预取 + AVIF 预解码）、屏蔽百余条埋点、视频页剔除伪装 PCDN 与后台 P2P WebSocket。 |
| [`douyin-boost/`](./douyin-boost) | **DouyinBoost · 抖音满血画质与实时超分** | 基于真实 HAR 抓包与 `xgplayer` 逆向：强制锁定服务器最高画质与最高码率（4K/2K 60fps + 128k 音轨）、WebGL2 双 Pass 实时 GPU 超分去块（支持 `Alt+S` 左右分屏对比）、屏蔽 PCDN 调度、剔除推荐流直播间与广告、激进预加载。 |
| [`lujing/`](./lujing) | **路镜 3 · 双向学习** | 根据大陆 IPv4 地址库、手动规则和本地学习记录，在直连和代理之间分流。 |
| [`flux/`](./flux) | **流汐 · Flux** | 管理 Chrome 下载，接收 DouyinBoost 的媒体任务，支持分片并行、流式写盘和备用地址。 |

## 优雅安装与日常更新

1. **首次克隆到本地**（挑一个固定不删除的目录，例如 `~/Projects`）：
   ```bash
   git clone https://github.com/ghmurin/chrome-extensions.git
   ```
2. **加载到 Chrome**：
   - 地址栏打开 `chrome://extensions/`
   - 开启右上角 **开发者模式**（Developer mode）
   - 点击 **加载已解压的扩展程序**（Load unpacked）
   - 选择对应插件的子目录（例如 `chrome-extensions/liquid-glass-newtab`）
3. **后续更新只需两步**：
   - 在本地仓库目录执行 `git pull`
   - 回到 `chrome://extensions/` 点击对应插件卡片上的刷新按钮 ↻（或直接刷新新标签页），原有书签、背景色和日历备忘都会完整保留。
