import { Suspense } from "react";
import { createRoot } from "react-dom/client";
import {
  createBrowserRouter,
  createHashRouter,
  RouterProvider,
} from "react-router";
import { ConfigProvider, Skeleton } from "antd";
import ErrorResult from "./components/Error";
import AutoRoute from "~react-pages";
import { useHashRouter } from "./utils";
import { 初始化用户设置, 重载用户设置 } from "./userSettings";
import { 当前方案id } from "./用户数据";
import { DevTools } from "jotai-devtools";
import 'jotai-devtools/styles.css';
import "./index.css";

const idpath = AutoRoute.find((v) => v.path === ":id");
idpath?.children?.forEach((v) => {
  v.errorElement = <ErrorResult />;
});

const createRouter = useHashRouter ? createHashRouter : createBrowserRouter;

const router = createRouter(AutoRoute);

// 进入编辑器路由时立刻在后台并行拉取字库，不必等页面组件渲染到 PreloadGuard 才开始。
// 动态 import 保持 preload 及其依赖留在异步 chunk，不拖慢首页。
const 是编辑器路由 = useHashRouter
  ? /^#\/[^/]+\/.+/.test(location.hash)
  : /^\/[^/]+\/.+/.test(location.pathname);
if (是编辑器路由) {
  void import("./preload")
    .then((m) => m.启动预加载())
    .catch(() => {});
}

// 用户习惯优先从「用户数据」目录里读：同一台机器上不同浏览器各记一份文件。
// 拿不到本地服务（纯静态托管）时静默跳过，继续用 localStorage。
try {
  await 初始化用户设置();
} catch {
  // 读不到就按现有的来
}

// 换方案时每个方案目录里各有自己的习惯，重新读一遍
let 上个方案 = 当前方案id();
window.addEventListener("hashchange", () => {
  const 新方案 = 当前方案id();
  if (!新方案 || 新方案 === 上个方案) return;
  上个方案 = 新方案;
  void 重载用户设置();
});

createRoot(document.getElementById("root")!).render(
  <>
    <ConfigProvider
      button={{ autoInsertSpace: false }}
      theme={{
        components: {
          Layout: {
            headerHeight: 32,
            headerBg: "#d9d9d9",
          },
        },
      }}
    >
      <Suspense fallback={<Skeleton active />}>
        {/* <DevTools /> */}
        <RouterProvider router={router} />
      </Suspense>
    </ConfigProvider>
  </>,
);
