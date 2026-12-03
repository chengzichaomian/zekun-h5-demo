# Zekun H5 Demo

一个 **H5 小程序 JSSDK 接口示例**：在 WebView 中演示如何通过 `ma.*` 调用宿主原生能力（定位、蓝牙、媒体、存储、路由等），并用代理层统一回显调用结果。

> **定位说明**
>
> 本仓库是**接口示例 / 接入参考**，用于展示 JSSDK 的能力边界与工程组织方式。
> 代码基于一套既有的 JSSDK 示例工程整理而成，已移除品牌标识与内网地址，并补充了调用时序图。
> 仓库不声称示例调用逻辑的原始设计为原创。

---

## 目录

- [它解决什么问题](#它解决什么问题)
- [功能覆盖](#功能覆盖)
- [工程结构](#工程结构)
- [核心机制：API 代理](#核心机制api-代理)
- [文档](#文档)
- [如何运行](#如何运行)
- [已做的整理](#已做的整理)
- [已知限制](#已知限制)
- [License](#license)

---

## 它解决什么问题

H5 页面跑在 WebView 里，本身访问不到定位、蓝牙、相册这些原生能力。JSSDK 的作用是：

```
H5 页面 (ma.getLocation)
      ↓  调用
  JS-SDK ──桥接──► 运行时 SDK ──► 原生能力
      ↑                              │
      └──── success / fail 回调 ◄─────┘
```

本工程演示这条链路上**每一种 API 该怎么调、返回什么、失败是什么样**。

---

## 功能覆盖

8 个模块，62 个 API：

| Tab | 模块文件 | API 数 | 覆盖内容 |
|---|---|---|---|
| DSL / Native | `dsl.html` | 8 | Web↔原生互调、路由、剪贴板、Base64 转换 |
| 路由 | `route.html` | 6 | `getEnv`、文档打开、本地存储增删改查 |
| 网络 | `network.html` | 12 | 请求、下载、WebSocket、网络类型 |
| UI | `UI.html` | 9 | 胶囊样式、联系人、授权码、浏览器跳转、保存图片 |
| 蓝牙 | `bluetooth.html` | 11 | 搜索、连接、服务/特征发现、读写、断开 |
| 媒体 | `media.html` | 3 | 选图、选视频、预览图片 |
| 无回调 API | `no-callback-api.html` | 9 | 同步 API、无回调 API |
| 其他 API | `others.html` | 7 | 取消授权、退出、键盘监听、事件上报 |

---

## 工程结构

```
ZekunH5Demo/
├── index.html                 页面骨架：Tab 容器 + 模块延迟加载
├── project.config.json        工程配置
├── app-config.json            小程序配置（导航栏、胶囊主题）
├── .zekun.config.json         构建配置
├── package.json
├── src/
│   ├── apis/                  8 个 API 模块 + 1 个模板
│   │   ├── api-template.html  ★ 新增模块从这里复制
│   │   ├── dsl.html
│   │   ├── route.html
│   │   ├── network.html
│   │   ├── UI.html
│   │   ├── bluetooth.html
│   │   ├── media.html
│   │   ├── no-callback-api.html
│   │   └── others.html
│   ├── common/
│   │   └── event-bus.js       ★ API 代理：Proxy 包裹 window.ma
│   ├── css/
│   │   ├── base.css
│   │   └── global.css
│   └── utils/
│       └── shoelace-helper.js 表单序列化、选项追加
└── docs/
    └── SEQUENCE.md            完整调用时序图
```

---

## 核心机制：API 代理

`src/common/event-bus.js` 用 **Proxy** 拦截 `window.ma` 上的所有方法，在业务回调之外插入全局钩子：

```js
window.ma = new Proxy(window.ma, {
  get(obj, prop) {
    // ...
    return function (...params) {
      const { success = () => {}, fail = () => {} } = params[0];
      params[0].success = (...results) => {
        // 先广播给所有模块的 Hook（自动更新结果卡片）
        for (const m in window.apiSuccessHookMap) {
          window.apiSuccessHookMap[m]?.emit(prop, ...results);
        }
        success(...results);   // 再执行业务自己的回调
      };
      return obj[prop].apply(obj, params);
    };
  },
});
```

**收益**：

- 62 个 API 一个都不用逐个包装，**新增 API 自动被覆盖**
- 调用方**无需写 `success`/`fail`**，结果自动显示在页面的 `sl-card` 上
- 每个模块通过 `initApiHookModule(name)` 独立订阅，互不干扰

详见 [docs/SEQUENCE.md](docs/SEQUENCE.md) 第 3 节。

---

## 文档

| 文档 | 内容 |
|---|---|
| [docs/SEQUENCE.md](docs/SEQUENCE.md) | 扫码 → 注入 → 模块加载 → API 代理 → 原生桥接 → 回显 → 上报，6 张 Mermaid 时序图 |

---

## 如何运行

**前提**：需要一个实现了 JSSDK 注入的 H5 小程序运行时（宿主 App + 运行时 SDK）。

```bash
# 本地静态预览（无原生能力，仅看 UI 与布局）
python3 -m http.server 8080
# 浏览器打开 http://localhost:8080/index.html
```

在无运行时环境下：

- 页面能正常渲染（Shoelace 组件、Tab 切换、表单）
- 点击任意 API 按钮会因 `ma is not defined` 而失败

**接入方需要替换的地址**（`index.html`）：

| 位置 | 当前值 | 替换为 |
|---|---|---|
| JSSDK 脚本 | `https://cdn.example.com/jssdk/dist/js-sdk.min.js` | 实际 JSSDK 地址 |

Shoelace 与 jQuery 已改用公共 CDN（jsDelivr），无需自建。

---

## 已做的整理

| 项目 | 处理 |
|---|---|
| 品牌标识符 | `macle` → `zekun`（`macle-api-page` → `zekun-api-page` 等） |
| 品牌文案 | 全部替换，README 重写 |
| 内网 IP（10 处） | 公共 CDN 与占位地址 |
| 内网 Artifactory | 删除 `bat/` 拉包脚本（公开环境不可用且泄露内网结构） |
| 无用的 `var.css`（0 字节且未引用） | 删除 |
| 重复的 `serializeForm` 实现 | 合并为 `serializeFormElement` |
| `package.json` 的 `web-types` 死链接 | 移除，补充 `serve` 脚本 |
| **3 个空 Tab**（`navigate-api`、`no-params-api`） | 删除 |
| **`media-api` 错误的 aria-label**（写成「蓝牙API」） | 修正 |
| **2 个多余的 `</script>`**（`dsl.html`、`route.html`） | 删除 |
| **自闭合的 `<script ... />`**（HTML 中无效，会吞掉后续脚本） | 改为成对标签 |
| 构建配置里的 Windows 绝对路径 | 改为相对路径 `./dist` |

---

## 已知限制

- **无法独立运行**：需要 JSSDK 与 H5 小程序运行时
- `UI.html` 含两段内联 base64 测试图（约 175 KB），用于 `saveImage` / `saveBase64Image` 测试，属必要素材
- 代理层依赖 `hasOwnProperty`，若 JSSDK 把方法挂在原型链上会失效（见时序图第 7 节）
- 模块通过 jQuery `.load()` 注入，脚本执行顺序不保证，新增模块需保证全局变量名唯一

---

## License

MIT —— 见 [LICENSE](LICENSE)。示例调用逻辑的使用请遵循原工程授权。
