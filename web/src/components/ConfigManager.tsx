import { Button, Dropdown, Flex } from "antd";
import { 生成, type 配置 } from "hanzi-chai";
import { REDO, UNDO } from "jotai-history";
import { load } from "js-yaml";
import { useAtom, 配置历史原子, 配置原子 } from "~/atoms";
import { type Example, 加载示例配置 } from "~/templates";
import { exportYAML, roundTestConfig, validateConfig } from "~/utils";
import { 通知 } from "~/提示";
import { Uploader } from "./Utils";

export default function ConfigManager() {
  const [config, setConfig] = useAtom(配置原子);
  const [history, setHistory] = useAtom(配置历史原子);
  const { source } = config;
  const name = config.info?.name ?? "config";
  const author = config.info?.author ?? "unknown";
  const version = config.info?.version ?? "0.0.0";
  const filename = `${name}_${author}_${version}`;
  return (
    <Flex wrap="wrap" gap="small" justify="center">
      {/* 原来「校验」和「环行」是两个按钮：前者只问配置能不能用，后者在能用的前提下
          再比对 libchai 里的语义是否一致。后者是前者的超集，合成一个入口——先校验，
          通过了再环行，语义不一致时才额外导出 diff 配置。 */}
      <Button
        onClick={async () => {
          if (await validateConfig(config)) await roundTestConfig(config);
        }}
      >
        校验
      </Button>
      <Uploader text="替换" action={(s) => setConfig(load(s) as 配置)} />
      {/* 原来「导出」和「生成」并排两个按钮，产出同名文件、界面不解释区别：一个是当前
          配置原样存盘，一个是经 生成() 规范化后再存盘。收进一个下拉，把话说清楚。 */}
      <Dropdown
        menu={{
          items: [
            {
              key: "raw",
              label: "导出当前配置",
              onClick: () => exportYAML(config, filename),
            },
            {
              key: "normalized",
              label: "导出规范化配置（经 libchai 生成）",
              onClick: () => exportYAML(生成(config), filename),
            },
          ],
        }}
      >
        <Button>导出</Button>
      </Dropdown>
      {source && (
        <Button
          onClick={async () => {
            const c = await 加载示例配置(source as Example);
            if (c) setConfig(c);
          }}
        >
          重置
        </Button>
      )}
      <Button
        disabled={!history.canUndo}
        onClick={() => {
          setHistory(UNDO);
          通知.success({ title: "已撤销" });
        }}
      >
        撤销
      </Button>
      <Button
        disabled={!history.canRedo}
        onClick={() => {
          setHistory(REDO);
          通知.success({ title: "已重做" });
        }}
      >
        重做
      </Button>
      {/* 「清空历史」只做一件事：丢掉撤销栈、配置保持不动，属于 jotai-history 的
          内部操作，用户没有需要它的场合，撤销栈自己会按容量淘汰。按钮删掉。 */}
    </Flex>
  );
}
