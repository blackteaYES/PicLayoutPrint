<div align="center">

![PicLayoutPrint Cover Banner](docs/images/cover.jpg)

# PicLayoutPrint

**本地零上传 · 跨端图片目录智能排版与打印工作台**

支持读取指定图片或本地文件夹，在 A4 等标准/自定义纸张上按**网格拼版**、**几寸照片（1寸~8寸/证件照）**或**自定义列宽**自动测算布局，支持全屏纯净预览、高清图片导出、矢量 PDF 生成与直接打印。

**🚀 在线体验：[piclayoutprint.routerai.ggff.net](https://piclayoutprint.routerai.ggff.net/)**（无需安装，打开即用；图片仅在浏览器本地处理）

![React](https://img.shields.io/badge/React-19-20232A?style=flat-square&logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?style=flat-square&logo=typescript)
![TailwindCSS](https://img.shields.io/badge/TailwindCSS-v4-06B6D4?style=flat-square&logo=tailwindcss)
![Cloudflare Workers](https://img.shields.io/badge/Deploy-Cloudflare%20Workers-F38020?style=flat-square&logo=cloudflare)

</div>

---

## 核心亮点

* **纯前端本地处理（隐私零上传）**：所有图片均在浏览器内存内解码与排版，不上传云端服务器，适合身份证、发票报销单、合同、错题笔记与私人相册。
* **多种输入方式**：
  * 支持多选文件、**选择整个文件夹**（支持「含子目录」递归筛选、桌面端一键刷新目录、整文件夹直接拖入）。
  * 支持 **`Ctrl+V`** 粘贴复制的图片文件或截图，并内置 **6 张多比例演示图** 零素材快速体验。
  * 左侧素材卡片支持**直接上下拖拽调整顺序**，也支持直接拖入纸张替换/插入。
* **三大直观排版引擎（全量以毫米 `mm` 精确换算）**：
  1. **网格拼版**：`1×2`、`2×2`、`2×3`、`3×3` 或任意行列数，自动旋转图片横竖方向匹配格子。
  2. **几寸照片排布**：内置 1寸/小1寸/大1寸/2寸/小2寸/3寸/5寸/6寸/7寸/8寸/名片身份证及自定义宽高（`mm/cm/inch`），实时并行对比**全正向 / 全横放 / 横竖混合最密拼版**，空画布即可看出能放几张、怎么放；支持单张证件照铺满整页。
  3. **自定义列宽**：自由增减列（固定 `mm` / 弹性 `fr` / 百分比 `%`），支持在画布上方直接拖动蓝色分隔条调宽，适配错题/长截图瀑布流打印。
* **直觉交互与按页独立管理**：
  * 画布上**按住任意图片拖到另一张图上即可直接互换位置**，顶栏永久常驻 **`撤销`** / **`重做`**（`Ctrl+Z` / `Ctrl+Y`）。
  * 每一页独立保存自己的图片列表，新建空白页并加图后修改版式不会误删空白页；需要整体重排时可点击「全部素材重新自动分页」。
* **单图精修与省墨增强**：90° 旋转、镜像、可视化局部裁剪、低 DPI 模糊预警，以及**黑白灰度 / 文档去底灰增强 / 反色**滤镜，手机拍的灰底文档也能印出纯白锐黑效果。
* **全屏预览与多通道导出**：
  * **预览内容**：隐藏辅助虚线，支持单页精览、**全屏显示**、多页平铺总览。
  * **导出高清图片**：`150 / 200 / 300 DPI` PNG/JPG、多页打包 `.zip`，移动端支持成图长按保存相册及系统分享。
  * **导出矢量 PDF & 直打**：纯前端组装真矢量裁切线/边框/页码（中文兼容）与 `@media print` 浏览器直接打印。
* **全端适配与可选引导**：兼容 PC 桌面三栏、iPad 侧滑抽屉、手机底部半屏面板；首次访问可选择开启 5 步游戏式聚光灯新手引导（也可跳过）。

---

## 界面效果展示

### 1. 桌面端工作台（扁平三栏 · 毫米标尺 · 实时排版）
![PC Workspace](docs/images/desktop-workspace.png)

### 2. 预览内容（单页精览 & 全屏显示 / 多页总览）
| 单页精览（支持全屏与适应屏幕） | 多页平铺总览 |
| :---: | :---: |
| ![Single Preview](docs/images/preview-single.png) | ![Multi Page Overview](docs/images/preview-overview.png) |

### 3. 导出成品中心 & 移动端自适应界面
| 导出高清图片 / PDF / 直打 | 手机端自适应底部抽屉 |
| :---: | :---: |
| ![Export Center](docs/images/export-center.png) | ![Mobile UI](docs/images/mobile-ui.png) |

---

## 本地开发与测试

需要 Node.js `^20.19` 或 `>= 22.12`（推荐 22 LTS）：

```bash
# 安装依赖
npm install

# 启动本地开发服务器
npm run dev

# 运行单元与状态测试
npm test

# 类型检查并构建生产产物（输出到 dist/）
npm run build
```

---

## 提交到 GitHub 并通过 Cloudflare Workers 自动部署

仓库已内置 [`.gitignore`](.gitignore)（自动忽略 `node_modules/` 与 `dist/`）及 [`public/_headers`](public/_headers)（边缘静态资源缓存策略）。按以下两步即可实现**每次 `git push` 自动构建上线**：

### 第一步：提交代码到 GitHub

在仓库根目录打开终端执行：

```bash
git init
git add .
git commit -m "feat: initial release of PicLayoutPrint"
git branch -M main
```

接着在 [GitHub](https://github.com/new) 创建一个新仓库（例如命名为 `PicLayoutPrint`，**不要勾选**初始化 README/gitignore），复制仓库地址后关联并推送：

```bash
git remote add origin https://github.com/<你的用户名>/PicLayoutPrint.git
git push -u origin main
```

### 第二步：关联 Cloudflare 自动部署（Workers 静态资源）

Cloudflare 已将原 Pages 流程合并进 Workers，本项目通过根目录的 [`wrangler.jsonc`](wrangler.jsonc) 把 `dist/` 作为纯静态资源发布，不包含任何服务端逻辑，仍为零后端部署。

1. 登录 [Cloudflare Dashboard](https://dash.cloudflare.com/)。
2. 左侧菜单进入 **Workers & Pages** → 右上角 **Create**（创建应用）→ 选择 **GitHub** 导入仓库。
3. 授权并选中你的 GitHub 仓库 `PicLayoutPrint`。
4. 填写配置：

   | 字段 | 填写内容 |
   | :-- | :-- |
   | 项目名称 | `piclayoutprint`（必须与 `wrangler.jsonc` 中的 `name` 一致，否则构建会失败） |
   | 构建命令 | `npm run build` |
   | 部署命令 | `npx wrangler deploy` |
   | 预览命令 | `npx wrangler preview`（保持默认；如不发布预览分支可关闭「启用预览构建」） |
   | 使用 Cloudflare Access 保护 | 关闭 |

5. 点击 **部署**，约 1 分钟后即可获得免费 HTTPS 域名（`piclayoutprint.<你的子域>.workers.dev`）。该默认域名在部分国内网络无法直连，建议在 **Settings → Domains & Routes** 绑定自定义域名，本项目线上地址为 <https://piclayoutprint.routerai.ggff.net/>。
6. **后续维护**：以后只要修改代码执行 `git add . && git commit -m "..." && git push`，Cloudflare 会自动拉取最新代码并重新构建部署。

---

## 开源许可

本项目基于 [MIT License](LICENSE) 开源。
