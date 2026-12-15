import { AppstoreOutlined } from "@ant-design/icons";
import BoldOutlined from "@ant-design/icons/BoldOutlined";
import DatabaseOutlined from "@ant-design/icons/DatabaseOutlined";
import MailOutlined from "@ant-design/icons/MailOutlined";
import NumberOutlined from "@ant-design/icons/NumberOutlined";
import OrderedListOutlined from "@ant-design/icons/OrderedListOutlined";
import PlusCircleOutlined from "@ant-design/icons/PlusCircleOutlined";
import RiseOutlined from "@ant-design/icons/RiseOutlined";
import SettingOutlined from "@ant-design/icons/SettingOutlined";
import type { MenuProps } from "antd";
import {
  Avatar,
  Empty,
  Flex,
  Layout,
  Menu,
  Skeleton,
  Tooltip,
  Typography,
} from "antd";
import { Suspense, useEffect, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router";
import { useAtomValue, useSetAtom, 基本信息原子, 配置原子 } from "~/atoms";
import ConfigManager from "~/components/ConfigManager";
import { isDataReady, 预加载 } from "~/preload";
import { type Example, 加载示例配置, 示例名单 } from "~/templates";
import { getCurrentId } from "~/utils";

const items: MenuProps["items"] = [
  { label: "基本", key: "", icon: <MailOutlined /> },
  { label: "数据", key: "repertoire", icon: <DatabaseOutlined /> },
  { label: "元素", key: "element", icon: <SettingOutlined /> },
  { label: "拆分", key: "analysis", icon: <AppstoreOutlined /> },
  { label: "编码", key: "assembly", icon: <OrderedListOutlined /> },
  { label: "校对", key: "debug", icon: <BoldOutlined /> },
  { label: "指标", key: "metrics", icon: <NumberOutlined /> },
  { label: "统计", key: "statistics2", icon: <NumberOutlined /> },
  { label: "智能选根", key: "root-analyzer", icon: <PlusCircleOutlined /> },
  { label: "优化", key: "optimization", icon: <RiseOutlined /> },
];

const Header = ({ isCollapsed: _ }: { isCollapsed: boolean }) => {
  const info = useAtomValue(基本信息原子);
  return (
    <Layout.Header className={`h-12! place-content-center! px-8!`}>
      <Flex justify="space-between" align="center">
        <Typography.Title level={2} className="m-0! font-normal! text-xl!">
          {info?.name ?? "未命名"}
        </Typography.Title>
        <ConfigManager />
      </Flex>
    </Layout.Header>
  );
};

let _preloadPromise: Promise<void> | null = null;

export function PreloadGuard({ children }: { children: React.ReactNode }) {
  if (!isDataReady()) {
    _preloadPromise ??= 预加载();
    throw _preloadPromise;
  }
  return <>{children}</>;
}

export default function EditorLayout() {
  const id = getCurrentId();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const relativePath = pathname.split("/").slice(2).join("/");
  const [isCollapsed, setCollapsed] = useState(false);
  // 内置示例首访水合：storage 没有该 id 时异步拉单个 YAML chunk 再写入配置原子。
  // 占位期间显示骨架，避免把示例 YAML 拉进公共 chunk（见 templates.ts / atoms/config.ts）。
  const 设配置 = useSetAtom(配置原子);
  const 是示例 = 示例名单.includes(id as Example);
  const [水合完成, 设水合完成] = useState(() => id in localStorage || !是示例);
  useEffect(() => {
    if (水合完成) return;
    let 存活 = true;
    加载示例配置(id).then((cfg) => {
      if (存活 && cfg) {
        设配置(cfg);
        设水合完成(true);
      }
    });
    return () => {
      存活 = false;
    };
  }, [id, 水合完成, 设配置]);

  if (!(id in localStorage || 是示例)) {
    return <Empty description="无方案数据" />;
  }
  if (!水合完成) {
    return <Skeleton active className="p-8" />;
  }

  return (
    <Layout hasSider>
      <Layout.Sider
        className="深色侧边栏 overflow-auto h-screen fixed z-999 left-0 top-0 bottom-0"
        breakpoint="md"
        collapsible
        collapsedWidth={58}
        onCollapse={(v) => setCollapsed(v)}
        width={160}
      >
        {/* Sider 的收起 trigger 悬浮在底部（高 48px、不占内容空间），不垫这 48px 的话，
            菜单滚到底时最后一项「图示」会被它盖住——看似消失，点不到也看不见。 */}
        <Flex vertical className="pb-12!">
          <Tooltip
            title="返回首页"
            placement={isCollapsed ? "right" : "bottom"}
            color="rgb(196,144,84)"
          >
            <Link to="/" className={`flex flex-col items-center w-full py-4!`}>
              <Avatar
                shape="square"
                src={`${import.meta.env.BASE_URL}icon.webp`}
                className={`${isCollapsed ? "h-8! w-8!" : "h-12! w-12!"} shrink-0`}
              />
              {isCollapsed ? null : (
                <div className="mt-4 tracking-[1px] text-[#999]!">
                  汉字自动拆分系统
                </div>
              )}
            </Link>
          </Tooltip>
          <Menu
            theme="dark"
            mode="inline"
            items={items}
            selectedKeys={[relativePath]}
            defaultOpenKeys={["data", "element"]}
            onClick={(e) => navigate(e.key)}
          />
        </Flex>
      </Layout.Sider>
      <Layout className="h-screen">
        <Header isCollapsed={isCollapsed} />
        <Layout.Content className={`py-2.5 px-6 h-full overflow-y-auto`}>
          <Suspense fallback={<Skeleton active />}>
            <PreloadGuard>
              <Outlet />
            </PreloadGuard>
          </Suspense>
        </Layout.Content>
      </Layout>
    </Layout>
  );
}
