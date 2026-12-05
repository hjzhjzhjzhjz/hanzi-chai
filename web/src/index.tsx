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
import "jotai-devtools/styles.css";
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
