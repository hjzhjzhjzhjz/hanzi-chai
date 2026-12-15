import { PrinterOutlined } from "@ant-design/icons";
import { Button, Flex, Space, Tag, Typography } from "antd";
import { type 区块配置, type 图示配置, 读取表格 } from "hanzi-chai";
import type { ReactNode } from "react";
import {
  useAtomValue,
  useAtomValueUnwrapped,
  图示配置原子,
  基本信息原子,
  强类型翻转决策原子,
} from "~/atoms";
import { AdjustableElementGroup } from "~/components/Mapping";
import { 标准键盘 } from "~/utils";

/**
 * 打印键位图。
 *
 * 原来是「图示」整页：左边一套排版编辑器（行/格样式、任意 CSS、拖动排序的
 * 布局与格内容），右边 A4 横版预览。12 个内置方案里只有 mswb 配了 diagram，
 * 其余打开就是空页——一个菜单项加 200 行编辑器，为极少数人维护排版。
 *
 * 现在只保留「印出来」这一件事：布局与格内容有配置就用配置，没有就用标准
 * 键盘 + 键名/元素兜底，A4 横版一页。方案里已有的 diagram 配置照旧生效，
 * 不想再用编辑器改它而已。
 */

const default_row_style = "display: flex; justify-content: center; gap: 2mm;";
const default_cell_style =
  "position: relative; width: 25mm; height: 30mm; border: 0.3mm #d3d3d3 solid; border-radius: 1mm;";

/** 没有 diagram 配置时的兜底：标准键盘三排字母数字 + 键名大写 + 该键上的元素。 */
const 兜底布局: 图示配置["layout"] = 标准键盘
  .slice(0, 4)
  .map((row) => ({ keys: row.filter((key) => key !== " ") }));

const 兜底内容: 区块配置[] = [{ type: "uppercase" }, { type: "element" }];

const 规范化内容 = (contents: 区块配置[]) =>
  contents.map((content) => {
    if (content.type === "element") {
      let match: RegExp | undefined;
      if (content.match) {
        try {
          match = new RegExp(content.match, "u");
        } catch {}
      }
      return { ...content, match };
    }
    if (content.type === "custom") {
      const customMap: Map<string, string> = new Map();
      const tsv = 读取表格(content.mapping ?? "");
      for (const [key, value] of tsv) {
        if (!key || !value) continue;
        customMap.set(key, value);
      }
      return { ...content, mapping: customMap };
    }
    return content;
  });

const 键位图 = ({ diagram }: { diagram: 图示配置 }) => {
  const { row_style, cell_style } = diagram;
  const layout = diagram.layout.length > 0 ? diagram.layout : 兜底布局;
  const contents = diagram.contents.length > 0 ? diagram.contents : 兜底内容;
  const reversedMapping = useAtomValueUnwrapped(强类型翻转决策原子);
  const processedContents = 规范化内容(contents);
  const 行样式 = parseStyle(row_style ?? default_row_style);
  const 格样式 = parseStyle(cell_style ?? default_cell_style);
  return (
    <div className="flex flex-col gap-[2mm]">
      <style>
        {processedContents
          .map((value, i) =>
            value.style ? `.键位图打印区 .box-${i} { ${value.style} }` : "",
          )
          .join("\n")}
      </style>
      {layout.map((row, i) => (
        <div className="row" style={行样式} key={i}>
          {row.keys.map((key, j) => (
            <div className="cell" style={格样式} key={j}>
              {processedContents.map((value, k) => {
                const { type } = value;
                const boxes: ReactNode[] = [];
                if (type === "key") {
                  boxes.push(key);
                } else if (type === "uppercase") {
                  boxes.push(key.toUpperCase());
                } else if (type === "element") {
                  const mapped = reversedMapping.get(key);
                  if (mapped) {
                    for (const { 元素, 安排 } of mapped) {
                      if (value.match && !value.match.test(元素.获取名称())) {
                        continue;
                      }
                      boxes.push(
                        <AdjustableElementGroup
                          element={元素}
                          value={安排}
                          displayMode
                        />,
                      );
                    }
                  }
                } else if (type === "custom") {
                  const mapped = value.mapping.get(key);
                  if (mapped) boxes.push(mapped);
                }
                if (boxes.length === 0) return null;
                return (
                  <div className={`box box-${k}`} key={key}>
                    {boxes}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
};

/** 把 `a: b; c: d;` 这种 CSS 文本转成 React style，解析不了的键直接忽略。 */
const parseStyle = (text?: string): Record<string, string> => {
  if (!text) return {};
  const out: Record<string, string> = {};
  for (const decl of text.split(";")) {
    const idx = decl.indexOf(":");
    if (idx < 0) continue;
    const key = decl.slice(0, idx).trim();
    const value = decl.slice(idx + 1).trim();
    if (!key || !value) continue;
    const camel = key.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
    out[camel] = value;
  }
  return out;
};

export default function 打印键位图() {
  const diagram = useAtomValue(图示配置原子);
  const { name, author, version, description } = useAtomValue(基本信息原子);
  return (
    <>
      <Button
        icon={<PrinterOutlined />}
        onClick={() => window.print()}
        title="按 A4 横版打印当前方案的键位图"
      >
        打印键位图
      </Button>
      {/* 屏幕上看不见，只在打印时出现；整页靠 index.css 里的 @media print
          把其余内容 visibility: hidden，只留这一块。 */}
      <div className="键位图打印区 hidden print:block">
        <style>
          {`.键位图打印区 .cell { display: flex; flex-direction: column; align-items: center; justify-content: flex-start; gap: 0.6mm; overflow: hidden; line-height: 1.05; }
             .键位图打印区 .cell .box { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; max-width: 100%; font-size: 80%; gap: 0.3mm; }
             .键位图打印区 .cell .box > * { max-width: 100%; }`}
        </style>
        <Flex justify="space-between" align="flex-end">
          <Space direction="vertical" size={0}>
            <Typography.Title className="m-0!" level={2}>
              {name ?? "字根码表"}
            </Typography.Title>
            <Typography.Text type="secondary">{description}</Typography.Text>
          </Space>
          <Space>
            <Tag color="blue">作者：{author ?? "未知"}</Tag>
            <Tag color="cyan">版本：{version ?? "0.0.0"}</Tag>
          </Space>
        </Flex>
        <div className="my-[6mm]">
          <键位图 diagram={diagram} />
        </div>
        <Typography.Text type="secondary" className="block text-center">
          © {new Date().getFullYear()} 汉字自动拆分系统
        </Typography.Text>
      </div>
    </>
  );
}
