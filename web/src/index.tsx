import { App, ConfigProvider, Skeleton } from "antd";
import { Suspense } from "react";
import { createRoot } from "react-dom/client";
import {
  createBrowserRouter,
  createHashRouter,
  RouterProvider,
} from "react-router";
import AutoRoute from "~react-pages";
import ErrorResult from "./components/Error";
import { useHashRouter } from "./utils";
import { 提示挂载 } from "./提示";
/* 原来这里 import 了 jotai-devtools/styles.css，但 <DevTools /> 早已注释掉；
   那个样式表把 Inter 四个字重、JetBrains Mono 三个字重 base64 内嵌进来，
   让 index.css 从 130KB 涨到 1MB，每页白下 0.9MB。真要开 DevTools 时再把这行加回来。 */
import "./index.css";

const idpath = AutoRoute.find((v) => v.path === ":id");
idpath?.children?.forEach((v) => {
  v.errorElement = <ErrorResult />;
});

const createRouter = useHashRouter ? createHashRouter : createBrowserRouter;

const router = createRouter(AutoRoute);

createRoot(document.getElementById("root")!).render(
  <ConfigProvider
    button={{ autoInsertSpace: false }}
    theme={{
      token: {
        // 全站走宋体：这是一款拆字、看字形的工具，界面文字用黑体反而和字根里的
        // 宋体笔形割裂。码位、键名也用同一套宋体，不再切等宽。
        fontFamily:
          '"上元宋体", "Yuniversus", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", "Noto Sans", Arial, sans-serif',
        // 字重分三层：正文 400（宋体）、表头与小标题 500（更纱黑体 UI Regular）、
        // 面板大标题 600（UI SemiBold，在 index.css 里对 h1–h3 单独压住）。
        // antd 默认的 fontWeightStrong 是 600，会把表头抬到和小标题同重，层级糊掉。
        fontWeightStrong: 500,
      },
      components: {
        Layout: {
          headerHeight: 32,
          headerBg: "#d9d9d9",
        },
      },
    }}
  >
    {/* App 只提供 message / notification 的上下文，不额外包一层 div */}
    <App component={false}>
      <提示挂载 />
      <Suspense fallback={<Skeleton active />}>
        {/* <DevTools /> */}
        <RouterProvider router={router} />
      </Suspense>
    </App>
  </ConfigProvider>,
);
