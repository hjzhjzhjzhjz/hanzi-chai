import { Button, Dropdown, Flex, notification } from "antd";
import { 生成, type 配置 } from "hanzi-chai";
import { REDO, UNDO } from "jotai-history";
import { useState } from "react";
import { useLocation } from "react-router";
import { load } from "js-yaml";
import { useAtom, 配置历史原子, 配置原子 } from "~/atoms";
import { type Example, examples } from "~/templates";
import { exportYAML, roundTestConfig, validateConfig } from "~/utils";
import MultipleRules from "./MultipleRules";
import SelectRules from "./SelectRules";
import ShortCodeRules from "./ShortCodeRules";
import SingleRules from "./SingleRules";
import { Uploader } from "./Utils";

export default function ConfigManager() {
  const [config, setConfig] = useAtom(配置原子);
  const [history, setHistory] = useAtom(配置历史原子);
  const { source } = config;
  const name = config.info?.name ?? "config";
  const author = config.info?.author ?? "unknown";
  const version = config.info?.version ?? "0.0.0";
  const filename = `${name}_${author}_${version}`;
  // 四个规则按钮在「元素」页也放一份副本，复用同一组件＝调用编码页那份逻辑
  // （都读写同一批配置原子）。用路径末段判断，避免误伤基本页的空路径。
  // 收进「规则」下拉，避免顶部一行按钮太多、缩窗时挤成两行遮挡下方内容。
  const { pathname } = useLocation();
  const 是元素页 = pathname.split("/").filter(Boolean).at(-1) === "element";
  const [规则菜单开, set规则菜单开] = useState(false);
  return (
    <Flex wrap="wrap" gap="small" justify="center">
      {是元素页 && (
        <Dropdown
          open={规则菜单开}
          onOpenChange={set规则菜单开}
          trigger={["click"]}
          dropdownRender={() => (
            // 点菜单项后收起下拉；Dropdown 默认不销毁隐藏内容，四个组件仍挂载，
            // 各自打开的弹窗状态不会丢。
            <Flex vertical gap="small" onClick={() => set规则菜单开(false)}>
              <SingleRules />
              <MultipleRules />
              <SelectRules />
              <ShortCodeRules />
            </Flex>
          )}
        >
          <Button>规则</Button>
        </Dropdown>
      )}
      <Button onClick={() => validateConfig(config)}>校验</Button>
      <Button onClick={() => roundTestConfig(config)}>环行</Button>
      <Uploader text="替换" action={(s) => setConfig(load(s) as 配置)} />
      <Button onClick={() => exportYAML(config, filename)}>导出</Button>
      <Button onClick={() => exportYAML(生成(config), filename)}>生成</Button>
      {source && (
        <Button onClick={() => setConfig(examples[source as Example])}>
          重置
        </Button>
      )}
      <Button
        disabled={!history.canUndo}
        onClick={() => {
          setHistory(UNDO);
          notification.success({ message: "已撤销" });
        }}
      >
        撤销
      </Button>
      <Button
        disabled={!history.canRedo}
        onClick={() => {
          setHistory(REDO);
          notification.success({ message: "已重做" });
        }}
      >
        重做
      </Button>
    </Flex>
  );
}
