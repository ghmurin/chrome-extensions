# Chrome Extensions

个人轻量级 Chrome 浏览器插件合集，每个插件独立存放在各自的子目录中，互不干扰。

## 插件列表

| 目录 | 插件名称 | 简介 |
| :--- | :--- | :--- |
| [`liquid-glass-newtab/`](./liquid-glass-newtab) | **Liquid Glass 新标签页** | 极简纯色背景、iOS 液态玻璃风格的新标签页，支持分类文件夹二级菜单（支持外部直点直达）、仅输入网址自动匹配站点名与满铺图标、日历农历备忘与实时天气。 |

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
