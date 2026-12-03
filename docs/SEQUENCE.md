# 调用时序图：H5 小程序的 JSSDK 全链路

本文按代码实际执行顺序，描述 **H5 小程序从扫码到首帧渲染**的完整调用链，并说明 JSSDK 层如何把 Web 侧的 `ma.*` 调用桥接到原生能力。

> **三个仓库的视角分工**
>
> | 视角 | 内容 | 仓库 |
> |---|---|---|
> | 宿主（iOS 原生） | 扫码 → 拉体验包 → 下载 → 启动 → 性能上报 | 宿主工程 `docs/SEQUENCE.md` |
> | 小程序（DSL 渲染） | App 注册 → i18n → 更新检查 → Tab 导航 | 小程序示例集 `docs/SEQUENCE.md` |
> | **H5 小程序（本文）** | 页面加载 → JSSDK 注入 → API 代理 → 原生桥接 → 回调回显 → 上报 | 本仓库 |
>
> 三者首尾相接：宿主「启动」结束后，控制权进入小程序运行时；若小程序是 H5 形态，则由 WebView 执行本文流程。

---

## 0. 全景图

```mermaid
sequenceDiagram
    autonumber
    actor User as 用户
    participant Host as 宿主 App
    participant SDK as 运行时 SDK
    participant Server as 后端服务
    participant WV as WebView
    participant Page as index.html
    participant JS as JS-SDK
    participant Native as 原生能力层

    User->>Host: 扫描小程序码
    Host->>Server: 查询体验包
    Server-->>Host: 包地址 + 版本
    Host->>Server: 下载 H5 包
    Server-->>Host: zip 包体
    Host->>SDK: 解压、校验、创建运行实例
    SDK->>WV: 创建 WebView 并注入 JS-SDK
    WV->>Page: 加载 index.html
    Page->>JS: 脚本依赖就绪，全局 ma 可用
    Page->>Page: jQuery 遍历 zekun-api-page 延迟加载子模块
    Page->>JS: 用户点击按钮 → ma.xxx()
    JS->>Native: 桥接调用（DSL / JSBridge / 回调）
    Native->>Native: 执行系统能力
    Native-->>JS: success / fail 回调
    JS-->>Page: 触发 success / fail
    Page->>Page: 结果卡片回显
    Page->>JS: ma.reportEvent / reportPerformance
    JS->>SDK: 事件上报
    SDK->>Server: POST 上报接口
```

---

## 1. 阶段一：宿主准备与 WebView 注入

**代码位置**：宿主侧（本仓库不包含），本仓库的对应契约见 `index.html` 第 34–41 行。

```mermaid
sequenceDiagram
    participant Host as 宿主 App
    participant SDK as 运行时 SDK
    participant WV as WebView
    participant Page as index.html

    Host->>SDK: 启动小程序（appId + 包路径）
    SDK->>SDK: 解压 H5 包到沙盒
    SDK->>WV: 创建 WKWebView
    SDK->>WV: 注入 JS-SDK（window.ma 全局对象）
    Note over SDK,WV: 注入发生在页面脚本执行之前
    SDK->>WV: loadFileURL(index.html)
    WV->>Page: DOMContentLoaded
    Page->>Page: 内联脚本执行
```

**关键契约**：`index.html` 里所有 `ma.*` 调用都依赖 **宿主在页面加载前已注入 `window.ma`**。若未注入，首次调用即抛 `ma is not defined`。

---

## 2. 阶段二：页面初始化与模块加载

**代码位置**：`index.html`

```mermaid
sequenceDiagram
    participant WV as WebView
    participant Page as index.html
    participant SLC as Shoelace CDN
    participant JQ as jQuery
    participant Sub as src/apis/*.html

    WV->>Page: 解析 <head>
    Page->>SLC: 加载 light.css + shoelace.js
    Page->>JQ: 加载 jquery.min.js
    Page->>Page: new VConsole()（移动端日志面板）
    Page->>Page: 加载 js-sdk.min.js（如需本地调试）
    Page->>Page: 加载 event-bus.js（包装 window.ma）
    Page->>Page: 加载 shoelace-helper.js
    Page->>Page: $(document).ready
    loop 每个 zekun-api-page
        Page->>Sub: $(this).load(data-src)
        Sub-->>Page: 模块 HTML 注入
    end
    Note over Page,Sub: 模块内的 <script> 随之执行，<br/>注册各自的 API Hook
```

**延迟加载策略**：8 个 API 模块通过 jQuery `.load()` 异步注入，而不是一次性全部内联。这样 `index.html` 保持轻量，但每个模块的 `<script>` 会在注入后立即执行。

⚠️ **副作用**：`.load()` 注入的脚本无法保证执行顺序，若模块间共享全局变量会互相干扰——这正是模板里要求「变量名必须唯一」的原因。

---

## 3. 阶段三：API 代理层（本仓库的核心机制）

**代码位置**：`src/common/event-bus.js`

这是整个 Demo 最巧妙的设计：用 **Proxy** 拦截 `window.ma` 上的所有方法，在业务回调之外插入全局钩子。

```mermaid
sequenceDiagram
    participant Page as API 模块
    participant Proxy as ma Proxy
    participant SDK as JS-SDK
    participant Hook as apiSuccessHookMap
    participant Card as 结果卡片

    Note over Page: 模块加载时
    Page->>Hook: initApiHookModule('dsl-module')
    Note right of Hook: 为该模块创建<br/>success/fail 两个 EventBus

    Note over Page: 用户点击按钮
    Page->>Proxy: ma.getLocation({ success, fail })
    Proxy->>Proxy: 解构 params[0].success / .fail
    Proxy->>Proxy: 用包装版本替换两个回调
    Proxy->>SDK: 原始 API 调用
    SDK-->>Proxy: 触发 success(res)
    Proxy->>Hook: 遍历所有已注册模块，emit('getLocation', res)
    Hook->>Card: updateApiResultCard(apiName, res, true)
    Proxy->>Page: 调用业务自己的 success(res)
```

### 为什么用 Proxy 而不是逐个包装

| 方案 | 缺点 |
|---|---|
| 手动包装每个 API | 62 个 API 需要 62 段重复代码，新增 API 易漏 |
| 修改 JS-SDK 源码 | 无法跟进 SDK 版本 |
| **Proxy 拦截（本方案）** | 一处实现，自动覆盖全部 API 与未来新增 API |

### 实现要点

```js
window.ma = new Proxy(window.ma, {
  get(obj, prop) {
    if (!Object.prototype.hasOwnProperty.call(obj, prop)) return undefined;
    if (!(obj[prop] instanceof Function)) return obj[prop];
    return function (...params) {
      !params.length && (params = [{}]);          // 兼容无参 API
      const { success = () => {}, fail = () => {} } = params[0];
      params[0].success = (...results) => {
        for (const m in window.apiSuccessHookMap) {
          window.apiSuccessHookMap[m]?.emit(prop, ...results);
        }
        success(...results);
      };
      // fail 同理
      return obj[prop].apply(obj, params);
    };
  },
});
```

**三个设计细节**

1. **只处理第一个参数**：`params[0]` 即 API 的参数对象。若有 API 支持多参形式，此处会漏处理。
2. **钩子先于业务回调**：结果卡片先更新，业务回调后执行。
3. **遍历所有已注册模块**：任一 API 成功都会广播给全部模块的 EventBus，由各模块自己按 `apiName` 过滤。

⚠️ **风险**：`prop` 存在于原型链（而非自有属性）的方法会被 `hasOwnProperty` 直接跳过，返回 `undefined`。若 JS-SDK 把方法挂在原型上，代理会失效。

---

## 4. 阶段四：一次完整 API 调用

以「获取地理位置」为例（`src/apis/dsl.html`）：

```mermaid
sequenceDiagram
    participant User as 用户
    participant Btn as sl-button
    participant Fn as getLocation()
    participant Proxy as ma Proxy
    participant SDK as JS-SDK
    participant Native as 原生定位
    participant Hook as 模块 Hook
    participant Card as sl-card

    User->>Btn: 点击「getLocation」
    Btn->>Fn: onclick=getLocation()
    Fn->>Proxy: ma.getLocation({ success, fail })
    Proxy->>SDK: 转发调用
    SDK->>Native: 请求定位授权与坐标
    alt 用户已授权
        Native-->>SDK: { latitude, longitude, ... }
        SDK-->>Proxy: success(res)
        Proxy->>Hook: emit('getLocation', res)
        Hook->>Card: 标题「getLocation 执行成功」<br/>内容 JSON.stringify(res)
        Proxy->>Fn: 业务 success(res)
        Fn->>Fn: console.log(res)
    else 用户拒绝授权
        Native-->>SDK: errMsg: auth deny
        SDK-->>Proxy: fail(err)
        Proxy->>Hook: emit('getLocation', err)
        Hook->>Card: 标题「getLocation 执行失败」
    end
```

### 模块内三件套

每个 API 模块都由固定结构组成：

| 组成 | 作用 |
|---|---|
| `initApiHookModule(moduleName)` | 注册本模块的 Hook 容器 |
| `apiList` + 循环 `on()` | 声明本页关心哪些 API，绑定回显逻辑 |
| `updateApiResultCard()` | 把回调数据写入 `sl-card` |

**约定**：调用 `ma.*` 时**不需要传 `success`/`fail`**——Hook 会自动捕获并回显。这是模板注释里强调的开发规范。

---

## 5. 阶段五：DSL 与 Native 互调

`dsl.html` 演示了 Web 与原生双向通信：

```mermaid
sequenceDiagram
    participant Web as H5 页面
    participant SDK as JS-SDK
    participant Native as 原生页面

    rect rgb(245,248,255)
    Note over Web,Native: 方向一：Web 调用原生
    Web->>SDK: ma.callNativeAPI({ params })
    SDK->>Native: 跳转/调用原生页面
    Native-->>SDK: 返回结果
    SDK-->>Web: success(res)
    end

    rect rgb(245,255,248)
    Note over Web,Native: 方向二：原生页面内嵌 Web
    Native->>SDK: 创建 WebView 承载 H5
    Web->>SDK: ma.miniProgram.navigateTo({ url })
    SDK->>Native: 切换到小程序原生页面
    end

    rect rgb(255,250,245)
    Note over Web,Native: 方向三：路由
    Web->>SDK: ma.miniProgram.getEnv()
    SDK-->>Web: { miniprogram: true }
    end
```

**`ma.miniProgram.*` 与 `ma.*` 的区别**

| 命名空间 | 作用域 |
|---|---|
| `ma.*` | 直接调用宿主原生能力（定位、蓝牙、存储…） |
| `ma.miniProgram.*` | 小程序容器自身的路由与生命周期（navigateTo / getEnv） |

---

## 6. 阶段六：事件上报

小程序通过 JSSDK 上报埋点，与宿主侧的性能链路汇合：

```mermaid
sequenceDiagram
    participant Page as H5 页面
    participant Proxy as ma Proxy
    participant SDK as JS-SDK
    participant Host as 宿主 EventReporter
    participant Server as 上报服务

    Page->>Proxy: ma.reportEvent({ eventName, ... })
    Proxy->>SDK: 转发（并触发 Hook）
    SDK->>Host: 桥接上报
    Host->>Host: 缓存阶段事件
    Note over Host: 首页首帧完成时结算 5 项指标
    Host->>Server: POST eventReportUrl
```

对应模块：`src/apis/others.html`（`reportEvent`）、`src/apis/network.html`（性能相关）。

---

## 7. 错误路径

| 场景 | 表现 | 触发点 |
|---|---|---|
| 宿主未注入 `window.ma` | `ma is not defined`，页面脚本中断 | 首次 `ma.*` 调用 |
| JSSDK 地址不可达 | `ma` 未定义，全部 API 失效 | `index.html` 脚本加载 |
| 用户拒绝授权（定位/蓝牙等） | 结果卡片显示「执行失败」+ errMsg | 各 API 模块 |
| 模块 `moduleName` 重复 | 结果卡片被其他模块覆盖 | `initApiHookModule` |
| 代理遇到原型链方法 | 该方法返回 `undefined` | `event-bus.js` `hasOwnProperty` |
| 无参 API | 兼容处理，注入 `{}` 作为参数 | `!params.length && (params = [{}])` |

---

## 8. 文件索引

| 阶段 | 文件 |
|---|---|
| 页面骨架与依赖 | `index.html` |
| API 代理核心 | `src/common/event-bus.js` |
| 表单与选项工具 | `src/utils/shoelace-helper.js` |
| 各能力模块 | `src/apis/*.html`（8 个） |
| 新增模块模板 | `src/apis/api-template.html` |
| 工程配置 | `project.config.json`、`app-config.json`、`.zekun.config.json` |
