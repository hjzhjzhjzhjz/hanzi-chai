import type { ColumnConfig, HeatmapConfig } from "@ant-design/charts";
import { blue } from "@ant-design/colors";
import { CaretDownOutlined } from "@ant-design/icons";
import {
  ProForm,
  ProFormCascader,
  ProFormGroup,
  ProFormSelect,
  ProFormSwitch,
} from "@ant-design/pro-components";
import {
  Button,
  Checkbox,
  Flex,
  Input,
  Radio,
  Select,
  Skeleton,
  Space,
  Table,
  Typography,
} from "antd";
import {
  字符,
  反序列化,
  type 元素,
  type 强类型元素位或编码,
  type 码表条目,
  type 部分目标类型,
} from "hanzi-chai";
import { useAtomValue } from "jotai";
import { range, sum } from "lodash-es";
import {
  Suspense,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { 联合条目 } from "~/atoms";
import {
  useAtomValueUnwrapped,
  全部合法元素原子,
  字母表原子,
  如笔顺映射原子,
  最大码长原子,
  联合结果原子,
  部分目标类型名称映射,
  默认当量原子,
  默认目标类型原子,
} from "~/atoms";
import "~/components/charts.css";
import type { ColumnsType } from "antd/es/table";
import { 全角无色空格 } from "~/components/组间分隔";
import { CodePositionDisplay } from "~/components/Utils";

import {
  统计重码,
  type 重码对,
  type 重码行,
  type 词长范围,
  词长范围选项,
} from "~/selection";
import { useChaifenTitle, 数字, 标准键盘, 颜色插值 } from "~/utils";
import {
  默认排序表,
  默认起始方向,
  用多重排序,
} from "~/components/多重排序";

const { Column, Heatmap } = await import("~/components/export/charts");

interface 带频码表条目 extends 码表条目 {
  频率: number;
}

const 按部分目标类型过滤 = (
  type: 部分目标类型 | undefined,
  combined: 联合条目[],
) => {
  const result: 带频码表条目[] = [];
  // 下拉被清空时类型是 undefined，此时没有可统计的对象
  if (!type) return result;
  for (const 条目 of combined) {
    if (type.includes("character") !== (条目.词.length === 1)) continue;
    const code = type.includes("full") ? 条目.全码 : 条目.简码;
    result.push({
      词: 条目.词.map((c) => c.获取名称()).join(""),
      编码: code,
      频率: 条目.频率,
    });
  }
  return result;
};

interface 分布统计范围 {
  类型: 部分目标类型;
  码位: number[];
  加权: boolean;
}

/** 一格命中的字词及其原始词频；tooltip 里按词频降序显示。 */
interface 分布条目 {
  词: string;
  频: number;
}

type 分布结果 = Map<string, { count: number; items: 分布条目[] }>;

const 构建分布 = (
  data: 带频码表条目[],
  alphabet: string,
  config: 分布统计范围,
  多重?: boolean,
) => {
  const result: 分布结果 = new Map();
  if (多重) {
    [...alphabet].forEach((x) => {
      result.set(x, { count: 0, items: [] });
    });
  } else {
    [...alphabet].forEach((x) => {
      [...alphabet].forEach((y) => {
        result.set(x + y, { count: 0, items: [] });
      });
    });
  }
  for (const item of data) {
    const keys = (config.码位 ?? []).map((i) => item.编码[i]);
    const value = config.加权 ? item.频率 : 1;
    if (多重) {
      keys.forEach((k) => {
        if (!k) return;
        const previous = result.get(k) ?? { count: 0, items: [] };
        previous.count += value;
        previous.items.push({ 词: item.词, 频: item.频率 });
        result.set(k, previous);
      });
    } else {
      if (!keys.every((k) => k !== undefined)) continue;
      const key = keys.join("");
      const previous = result.get(key) ?? { count: 0, items: [] };
      previous.count += value;
      previous.items.push({ 词: item.词, 频: item.频率 });
      result.set(key, previous);
    }
  }
  const total = sum([...result.values()].map((x) => x.count));
  if (config.加权) {
    for (const key of result.keys()) {
      result.get(key)!.count /= total;
    }
  }
  return result;
};

const countFingering = (
  data: 带频码表条目[],
  alphabet: string,
  config: 分布统计范围,
) => {
  const result: 分布结果 = new Map();
  [...alphabet].forEach((x) => {
    [...alphabet].forEach((y) => {
      result.set(x + y, { count: 0, items: [] });
    });
  });
  for (const item of data) {
    for (const i of config.码位 ?? []) {
      const string = item.编码.slice(i, i + 2);
      if (string.length < 2) continue;
      const value = config.加权 ? item.频率 : 1;
      const previous = result.get(string) ?? { count: 0, items: [] };
      previous.count += value;
      previous.items.push({ 词: item.词, 频: item.频率 });
      result.set(string, previous);
    }
  }
  const total = sum([...result.values()].map((x) => x.count));
  if (config.加权) {
    for (const key of result.keys()) {
      result.get(key)!.count /= total;
    }
  }
  return result;
};

const KeyboardItem = ({
  name,
  value,
  maximum,
  dynamic,
}: {
  name: string;
  value: number;
  maximum: number;
  dynamic: boolean;
}) => {
  const formatted = dynamic ? `${(value * 100).toFixed(2)}` : value.toFixed(0);
  const color = 颜色插值("#f5f5f5", blue[4]!, value / maximum);
  return (
    <Flex
      vertical
      className="w-12 h-12 rounded-sm py-1 px-2 justify-between items-center"
      style={{ backgroundColor: color }}
    >
      <span className="self-start">{name}</span>
      <span className="self-end">{formatted}</span>
    </Flex>
  );
};

const format = (value: number, dynamic: boolean) =>
  dynamic ? `${(value * 100).toFixed(2)}` : value.toFixed(0);

/** 对象列一行显示多少个字。 */
const 对象每行字 = 20;

/**
 * 数字是盖在格子上的独立文字图形。鼠标移到数字上时，G2 从事件目标往上找
 * element 图形会失败（数字的父节点是独立的 label 图层），于是收起 tooltip。
 * 把整棵 label 图形的 pointerEvents 关掉，命中检测就落到正下方的格子上，
 * 于是鼠标在方格内（含数字上方）时 tooltip 一直显示。
 *
 * G2 重建图形后旧节点会失效，所以首帧和数据更新后都要重新处理。
 */
const 数字不挡鼠标 = (plot: unknown) => {
  // @ant-design/plots 的 onReady 给它自己的 Plot 包装，真正的 G2 Chart 在 .chart 上
  const chart = (plot as { chart?: unknown })?.chart as
    | {
        getContext?: () => {
          canvas?: {
            document?: {
              getElementsByClassName: (c: string) => {
                attr?: (k: string, v: string) => void;
                childNodes?: {
                  attr?: (k: string, v: string) => void;
                }[];
              }[];
            };
          };
        };
        on?: (e: string, cb: () => void) => void;
      }
    | undefined;
  if (!chart || typeof chart.getContext !== "function") return;
  const 处理 = () => {
    const 文档 = chart.getContext?.()?.canvas?.document;
    if (!文档) return;
    // 这个版本的 G2 里，数字 label 组的外层类名是 "label"（不是 g2-label）
    for (const 图形 of 文档.getElementsByClassName("label")) {
      图形.attr?.("pointerEvents", "none");
      for (const 子 of 图形.childNodes ?? []) 子.attr?.("pointerEvents", "none");
    }
  };
  chart.on?.("afterrender", 处理);
  处理();
};

/**
 * tooltip「对象」：命中的字词按词频从高到低排，紧密拼接（词间不加分隔），
 * 每 20 个字换一行。G2 的 tooltip 用 innerHTML 渲染，换行用 <br>。
 */
const 格式化对象 = (items: 分布条目[]) => {
  if (!Array.isArray(items)) return "";
  const 文本 = [...items]
    .sort((a, b) => b.频 - a.频)
    .map((x) => x.词)
    .join("");
  const 行们: string[] = [];
  for (let i = 0; i < 文本.length; i += 对象每行字) {
    行们.push(文本.slice(i, i + 对象每行字));
  }
  return 行们.join("<br>");
};

const Keyboard = ({
  result,
  alphabet,
  dynamic,
}: {
  result: 分布结果;
  alphabet: string;
  dynamic: boolean;
}) => {
  const 实际使用的行 = 标准键盘.filter((row) =>
    row.some((key) => alphabet.includes(key)),
  );
  const maximum = Math.max(...[...result.values()].map((x) => x.count));

  return (
    <Flex vertical gap="small">
      {实际使用的行.map((row, index) => (
        <Flex key={index} gap="small" align="center">
          {row.map((key) => (
            <KeyboardItem
              key={key}
              name={key}
              value={result.get(key)?.count ?? 0}
              maximum={maximum}
              dynamic={dynamic}
            />
          ))}
          <div> </div>
          <div>
            行小计&nbsp;
            {format(
              sum(row.map((key) => result.get(key)?.count ?? 0)),
              dynamic,
            )}
          </div>
        </Flex>
      ))}
    </Flex>
  );
};

const DistributionForm = ({
  multiple,
  combination,
  config,
  setConfig,
}: {
  multiple?: boolean;
  combination?: boolean;
  config: 分布统计范围;
  setConfig: (s: 分布统计范围) => void;
}) => {
  const types = useAtomValue(默认目标类型原子);
  const maxLength = useAtomValue(最大码长原子);
  const options1d = range(maxLength).map((d) => ({
    label: `第${数字(d + 1)}码`,
    value: d,
  }));
  const options1dcomb = range(maxLength - 1).map((d) => ({
    label: `第${数字(d + 1)}／${数字(d + 2)}码`,
    value: d,
  }));
  const options = combination ? options1dcomb : options1d;
  const options2d = options1d.slice(0, maxLength - 1).map((x) => ({
    ...x,
    children: options1d.filter((y) => y.value > x.value),
  }));
  return (
    <ProForm<分布统计范围>
      layout="horizontal"
      submitter={false}
      initialValues={config}
      onValuesChange={(_, values) => setConfig(values)}
      autoFocusFirstInput={false}
    >
      <ProFormGroup>
        <ProFormSelect
          name="类型"
          label="类型"
          allowClear={false}
          options={types.map((x) => ({
            label: 部分目标类型名称映射[x],
            value: x,
          }))}
        />
        {multiple ? (
          <ProFormSelect
            name="码位"
            label="维度"
            mode="multiple"
            options={options}
            allowClear={false}
          />
        ) : (
          <ProFormCascader
            name="码位"
            label="维度"
            allowClear={false}
            fieldProps={{ options: options2d }}
          />
        )}
        <ProFormSwitch name="加权" label="加权" />
      </ProFormGroup>
    </ProForm>
  );
};

const UnaryDistribution = () => {
  const maxLength = useAtomValue(最大码长原子);
  const combined = useAtomValueUnwrapped(联合结果原子);
  const alphabet = useAtomValue(字母表原子);
  const types = useAtomValue(默认目标类型原子);
  const init: 分布统计范围 = {
    类型: types[0]!,
    码位: range(0, maxLength),
    加权: false,
  };
  const [config, setConfig] = useState(init);
  const data = 按部分目标类型过滤(config.类型, combined);
  const result = 构建分布(data, alphabet, config, true);

  return (
    <>
      <Flex align="baseline" gap="large">
        <Typography.Title level={3}>一元分布</Typography.Title>
        <DistributionForm config={config} setConfig={setConfig} multiple />
      </Flex>
      <Suspense fallback={<Skeleton active />}>
        <Keyboard result={result} dynamic={config.加权} alphabet={alphabet} />
      </Suspense>
    </>
  );
};

const MatrixHeatMap = ({
  result,
  dynamic,
  isFingering,
}: {
  result: 分布结果;
  dynamic: boolean;
  isFingering?: boolean;
}) => {
  const pairEquivalence = useAtomValue(默认当量原子);
  const sequence: string[] = [];
  for (const column of range(标准键盘[0]!.length)) {
    for (const row of 标准键盘) {
      sequence.push(row[column]!);
    }
  }
  const order = sequence.join("");
  const data = [...result]
    .sort(([a], [b]) => order.indexOf(a[0]!) - order.indexOf(b[0]!))
    .sort(([a], [b]) => order.indexOf(a[1]!) - order.indexOf(b[1]!))
    .map(([key, value]) => {
      const [x, y] = [...key];
      return {
        first: x!,
        second: y!,
        equivalence: pairEquivalence.get(key) ?? 0,
        ...value,
      };
    });
  const config: HeatmapConfig = {
    data,
    xField: "second",
    yField: "first",
    axis: {
      x: {
        title: "第二码",
      },
      y: {
        title: "第一码",
      },
    },
    mark: "cell",
    colorField: isFingering ? "equivalence" : "count",
    width: 800,
    height: 800,
    tooltip: {
      title: (d: any) => `${d.first}${d.second}`,
      items: [
        {
          field: "items",
          name: "对象",
          color: false,
          valueFormatter: (items: 分布条目[]) => 格式化对象(items),
        },
        {
          field: "count",
          name: dynamic ? "百分比" : "数量",
          color: false,
          valueFormatter: (value: number) =>
            dynamic ? (value * 100).toFixed(2) : value,
        },
        {
          field: "equivalence",
          name: "当量",
          color: false,
        },
      ],
    },
    label: {
      text: (d: any) => (dynamic ? (d.count * 100).toFixed(2) : d.count),
    },
    scale: {
      color: { range: ["#f5f5f5", blue[4]] },
    },
  };
  return <Heatmap {...config} onReady={数字不挡鼠标} />;
};

const BinaryDistribution = () => {
  const combined = useAtomValueUnwrapped(联合结果原子);
  const types = useAtomValue(默认目标类型原子);
  const alphabet = useAtomValue(字母表原子);
  const init: 分布统计范围 = {
    类型: types[0]!,
    码位: [0, 1],
    加权: false,
  };
  const [config, setConfig] = useState(init);
  const data = 按部分目标类型过滤(config.类型, combined);
  const result = 构建分布(data, alphabet, config);

  return (
    <>
      <Flex align="baseline" gap="large">
        <Typography.Title level={3}>二元分布</Typography.Title>
        <DistributionForm config={config} setConfig={setConfig} />
      </Flex>
      <Suspense fallback={<Skeleton active />}>
        <MatrixHeatMap result={result} dynamic={config.加权} />
      </Suspense>
    </>
  );
};

const EquivalenceColumns = ({
  result,
  dynamic,
}: {
  result: 分布结果;
  dynamic: boolean;
}) => {
  const pairEquivalence = useAtomValue(默认当量原子);
  const eqMap = new Map<number, number>();
  [...result].forEach(([key, { count }]) => {
    const equivalence = pairEquivalence.get(key) ?? 0;
    eqMap.set(equivalence, (eqMap.get(equivalence) ?? 0) + count);
  });
  const data = [...eqMap]
    .map(([key, value]) => ({
      equivalence: key,
      count: value,
    }))
    .sort((a, b) => a.equivalence - b.equivalence);
  const config: ColumnConfig = {
    data,
    title: "当量分布",
    xField: "equivalence",
    yField: "count",
    label: {
      style: {
        fill: "#f5f5f5",
      },
    },
    axis: {
      x: {
        title: "当量",
      },
      y: {
        title: dynamic ? "百分比" : "数量",
      },
    },
    meta: {
      count: {
        alias: dynamic ? "百分比" : "数量",
      },
    },
    tooltip: {
      title: "equivalence",
      items: [
        {
          field: "count",
          name: dynamic ? "百分比" : "数量",
          color: false,
          valueFormatter: (value: number) =>
            dynamic ? (value * 100).toFixed(2) : value,
        },
      ],
    },
    color: "#5B8FF9",
    width: 600,
  };
  return <Column {...config} />;
};

const FingeringDistribution = () => {
  const combined = useAtomValueUnwrapped(联合结果原子);
  const types = useAtomValue(默认目标类型原子);
  const maxLength = useAtomValue(最大码长原子);
  const init: 分布统计范围 = {
    类型: types[0]!,
    码位: range(0, maxLength - 1),
    加权: false,
  };
  const [config, setConfig] = useState(init);
  const alphabet = useAtomValue(字母表原子);
  const data = 按部分目标类型过滤(config.类型, combined);
  const result = countFingering(data, alphabet, config);
  return (
    <>
      <Flex align="baseline" gap="large">
        <Typography.Title level={3}>指法分布</Typography.Title>
        <DistributionForm
          config={config}
          setConfig={setConfig}
          multiple
          combination
        />
      </Flex>
      <Suspense fallback={<Skeleton active />}>
        <MatrixHeatMap result={result} dynamic={config.加权} isFingering />
        <EquivalenceColumns result={result} dynamic={config.加权} />
      </Suspense>
    </>
  );
};

/** 展开后一行可能很高，单元格一律顶对齐，免得「数量」和箭头跑到行中间。 */
const 顶对齐 = () => ({ style: { verticalAlign: "top" } });

/** 「键 / 根1 / 根2 / 选重词频 / 数量」五列的排序取值。 */
const 重码列值 = (行: 重码行, 列: string): string | number => {
  switch (列) {
    case "键":
      return 行.键;
    case "根1":
      return 行.字根1;
    case "根2":
      return 行.字根2;
    case "选重词频":
      return 行.选重词频;
    case "数量":
      return 行.count;
    default:
      return "";
  }
};

/** 字根候选：key 是序列化字根串（如「口.0」，笔画代码则是「1」），node 是渲染好的字根。 */
type 字根候选 = Map<string, { element: 强类型元素位或编码; node: ReactNode }>;

/** 把 key 里的一个字根串还原成 element，用系统统一的字根渲染方式显示。 */
const 渲染字根 = (串: string | undefined, 名称映射: Map<string, 元素>) => {
  if (!串) return null;
  const r = 反序列化(串, 名称映射);
  if (!r.ok || r.value === undefined) return 串;
  return <CodePositionDisplay element={r.value} />;
};

/** 根1、根2 两列共用的筛选条件：各存一组选中的序列化字根串，跨列可选与 / 或。 */
interface 字根筛选值 {
  字根1: string[];
  字根2: string[];
  关系: "与" | "或";
}

/**
 * 照抄编码页 EnumFilterDropdown 的「找字根」：搜索框 + 字根勾选列表。
 * 搜索时除了按字根名匹配，还用笔顺映射让 1/2/3 等笔画码命中首笔相同的字根。
 */
const 找字根列表 = ({
  标题,
  候选,
  选中,
  改选中,
}: {
  标题: string;
  候选: 字根候选;
  选中: string[];
  改选中: (keys: string[]) => void;
}) => {
  const 笔顺映射 = useAtomValueUnwrapped(如笔顺映射原子);
  const [搜索, set搜索] = useState("");
  const 命中项 = [...候选]
    .sort(([a], [b]) => a.localeCompare(b))
    .filter(([key, { element }]) => {
      const 匹配字根名 = key.includes(搜索);
      if (typeof element === "string") return 匹配字根名;
      const 元素 = element.element;
      const 匹配笔画 =
        元素 instanceof 字符 &&
        笔顺映射.get(元素)?.some((s) => s.startsWith(搜索));
      return 匹配笔画 || 匹配字根名;
    });
  return (
    <Flex vertical gap={4}>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        {标题}
      </Typography.Text>
      <Input
        size="small"
        placeholder="搜索字根…"
        value={搜索}
        onChange={(e) => set搜索(e.target.value)}
        allowClear
      />
      <Flex vertical className="overflow-y-auto max-h-40">
        {命中项.map(([key, { node }]) => (
          <div key={key} className="px-1 py-0.5 rounded hover:bg-gray-50">
            <Checkbox
              checked={选中.includes(key)}
              onChange={(e) =>
                改选中(
                  e.target.checked
                    ? [...选中, key]
                    : 选中.filter((k) => k !== key),
                )
              }
            >
              <span className="leading-tight">{node}</span>
            </Checkbox>
          </div>
        ))}
      </Flex>
    </Flex>
  );
};

/** 单列文本筛选面板：与编码页同款的输入框 + 重置 / 搜索。 */
const 文本筛选面板 = ({
  值,
  改,
  confirm,
  clearFilters,
}: {
  值: string;
  改: (v: string) => void;
  confirm?: () => void;
  clearFilters?: () => void;
}) => {
  const [草稿, set草稿] = useState(值);
  useEffect(() => set草稿(值), [值]);
  const 应用 = () => {
    改(草稿);
    confirm?.();
  };
  return (
    <Flex vertical align="flex-end" gap="middle" className="p-4">
      <Input
        value={草稿}
        onChange={(e) => set草稿(e.target.value)}
        onPressEnter={应用}
      />
      <Space>
        <Button
          onClick={() => {
            set草稿("");
            改("");
            clearFilters?.();
          }}
        >
          重置
        </Button>
        <Button type="primary" onClick={应用}>
          搜索
        </Button>
      </Space>
    </Flex>
  );
};

/** 根1、根2 两列共用的筛选面板：两个「找字根」列表 + 跨列「与 / 或」切换。 */
const 字根筛选面板 = ({
  值,
  改,
  根1候选,
  根2候选,
  confirm,
  clearFilters,
}: {
  值: 字根筛选值;
  改: (v: 字根筛选值) => void;
  根1候选: 字根候选;
  根2候选: 字根候选;
  confirm?: () => void;
  clearFilters?: () => void;
}) => {
  const [草稿, set草稿] = useState(值);
  useEffect(() => set草稿(值), [值]);
  const 应用 = () => {
    改(草稿);
    confirm?.();
  };
  const 重置 = () => {
    const 空: 字根筛选值 = { 字根1: [], 字根2: [], 关系: "与" };
    set草稿(空);
    改(空);
    clearFilters?.();
  };
  return (
    <Flex vertical gap="middle" className="p-4" style={{ width: 260 }}>
      <找字根列表
        标题="根1"
        候选={根1候选}
        选中={草稿.字根1}
        改选中={(keys) => set草稿({ ...草稿, 字根1: keys })}
      />
      <Radio.Group
        value={草稿.关系}
        onChange={(e) => set草稿({ ...草稿, 关系: e.target.value })}
      >
        <Radio.Button value="与">与</Radio.Button>
        <Radio.Button value="或">或</Radio.Button>
      </Radio.Group>
      <找字根列表
        标题="根2"
        候选={根2候选}
        选中={草稿.字根2}
        改选中={(keys) => set草稿({ ...草稿, 字根2: keys })}
      />
      <Space>
        <Button onClick={重置}>重置</Button>
        <Button type="primary" onClick={应用}>
          确认
        </Button>
      </Space>
    </Flex>
  );
};

/** 对象列固定显示的行数，高度恒定为这么多行，超出部分折叠起来。 */
const 对象最多行 = 2;
const 对象行高 = 22;

/** 对象单元格：收起时高度恒为两行（内容不足两行也占满），量出被截断就通知外层在「数量」下挂个展开箭头。 */
const 重码对象 = ({
  行键,
  对们,
  展开,
  报溢出,
}: {
  行键: string;
  对们: 重码对[];
  展开: boolean;
  报溢出: (行键: string, 溢出: boolean) => void;
}) => {
  const 框 = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (展开) return;
    const e = 框.current;
    if (!e) return;
    // scrollHeight 是内容全高，超过可视高度就说明还有藏着的内容
    const 量 = () => 报溢出(行键, e.scrollHeight > e.clientHeight + 1);
    量();
    // 缩小窗口会让表格列变窄、词对重新折行，原本两行放得下的内容变放不下。
    // 必须在尺寸变化时重新量，否则箭头不会冒出来。ResizeObserver 盯列宽变化，
    // window resize 兜住整页缩放（有些缩放路径不改变元素盒尺寸）。
    const 观察 = new ResizeObserver(量);
    观察.observe(e);
    window.addEventListener("resize", 量);
    return () => {
      观察.disconnect();
      window.removeEventListener("resize", 量);
    };
  }, [行键, 对们, 展开, 报溢出]);

  return (
    <div
      ref={框}
      style={{
        lineHeight: `${对象行高}px`,
        // min 与 max 相等＝收起时高度恒为两行；内容不足两行也撑满，不会塌成一行高
        minHeight: 展开 ? undefined : 对象行高 * 对象最多行,
        maxHeight: 展开 ? undefined : 对象行高 * 对象最多行,
        overflow: "hidden",
      }}
    >
      {对们.map((对, i) => (
        <span key={`${对.甲}/${对.乙}/${i}`}>
          {i > 0 && <全角无色空格 />}
          {/* 整对重码词（甲 / 乙）是一个不可拆的整体：行末放不下就整对换到下一行，
              绝不从词对中间断开；换行只发生在对与对之间的全角无色空格处。 */}
          <span style={{ whiteSpace: "nowrap" }}>
            {对.甲} / {对.乙}
          </span>
        </span>
      ))}
    </div>
  );
};

const DuplicationDistribution = () => {
  const combined = useAtomValueUnwrapped(联合结果原子);
  const { 名称映射 } = useAtomValueUnwrapped(全部合法元素原子);
  const [词长范围, set词长范围] = useState<词长范围>("一字词");
  const [展开集, set展开集] = useState<ReadonlySet<string>>(() => new Set());
  const [溢出集, set溢出集] = useState<ReadonlySet<string>>(() => new Set());

  const { 行们: dataSource, 重码总数 } = useMemo(
    () => 统计重码(combined, 词长范围),
    [combined, 词长范围],
  );

  // 根1 / 根2 的勾选候选：从每行 key（「口.0 白.0」）拆出两个字根串，去重后还原成可渲染的字根。
  const { 根1候选, 根2候选 } = useMemo(() => {
    const 造 = (下标: 0 | 1): 字根候选 => {
      const 表: 字根候选 = new Map();
      for (const 行 of dataSource) {
        const 串 = 行.key.split(" ")[下标];
        if (!串 || 表.has(串)) continue;
        const r = 反序列化(串, 名称映射);
        if (!r.ok || r.value === undefined) continue;
        表.set(串, {
          element: r.value,
          node: <CodePositionDisplay element={r.value} />,
        });
      }
      return 表;
    };
    return { 根1候选: 造(0), 根2候选: 造(1) };
  }, [dataSource, 名称映射]);

  // 三列筛选条件：键为单列文本；根1 / 根2 共用一个下拉，含两个找字根列表与跨列与或。
  const [键筛选, set键筛选] = useState("");
  const [字根筛选, set字根筛选] = useState<字根筛选值>({
    字根1: [],
    字根2: [],
    关系: "与",
  });

  // 五列接入共用多重排序，默认按数量降序（与原表初始顺序一致）。
  const { 表头, 行们排序后 } = 用多重排序({
    对象: "统计二",
    默认: 默认排序表.统计二,
    起始方向: 默认起始方向.统计二,
    行们: dataSource,
    取值: 重码列值,
  });

  // 筛选在排好序的行上做：键按正则；根1 / 根2 按选中的序列化字根串匹配，跨列按所选关系组合。
  // 键的正则无效时该条件忽略，不让一次误输入把整张表清空。
  const 编译 = (文本: string): RegExp | null => {
    if (!文本.trim()) return null;
    try {
      return new RegExp(文本.trim(), "u");
    } catch {
      return null;
    }
  };
  const 可见行们 = useMemo(() => {
    const 键正则 = 编译(键筛选);
    const 根1集 = new Set(字根筛选.字根1);
    const 根2集 = new Set(字根筛选.字根2);
    return 行们排序后.filter((行) => {
      if (键正则 && !键正则.test(行.键)) return false;
      const [串1, 串2] = 行.key.split(" ");
      const 条件 = [
        根1集.size > 0 && 串1 !== undefined && 根1集.has(串1),
        根2集.size > 0 && 串2 !== undefined && 根2集.has(串2),
      ].filter((_, i) => (i === 0 ? 根1集.size > 0 : 根2集.size > 0));
      if (条件.length === 0) return true;
      return 字根筛选.关系 === "与" ? 条件.every(Boolean) : 条件.some(Boolean);
    });
  }, [行们排序后, 键筛选, 字根筛选]);

  const 报溢出 = useCallback((行键: string, 溢出: boolean) => {
    set溢出集((旧) => {
      if (旧.has(行键) === 溢出) return 旧;
      const 新 = new Set(旧);
      if (溢出) 新.add(行键);
      else 新.delete(行键);
      return 新;
    });
  }, []);

  // 换统计范围后行是另一批，之前的展开状态不再适用
  const 切换范围 = (值: 词长范围) => {
    set词长范围(值);
    set展开集(new Set());
  };

  const 切换展开 = (行键: string) => {
    set展开集((旧) => {
      const 新 = new Set(旧);
      if (新.has(行键)) 新.delete(行键);
      else 新.add(行键);
      return 新;
    });
  };

  (window as any).__全部行 = dataSource;

  const 字根列共有筛选 = (confirm?: () => void, clearFilters?: () => void) => (
    <字根筛选面板
      值={字根筛选}
      改={set字根筛选}
      根1候选={根1候选}
      根2候选={根2候选}
      confirm={confirm}
      clearFilters={clearFilters}
    />
  );
  const 有字根筛选 =
    字根筛选.字根1.length > 0 || 字根筛选.字根2.length > 0;

  const columns: ColumnsType<重码行> = [
    {
      title: 表头("键", "键", "按键排序。点表头切换升/降，多列排序时按点击先后定优先级。"),
      dataIndex: "键",
      key: "键",
      width: 64,
      onCell: 顶对齐,
      filtered: Boolean(键筛选.trim()),
      filterDropdown: ({ confirm, clearFilters }) => (
        <文本筛选面板
          值={键筛选}
          改={set键筛选}
          confirm={confirm}
          clearFilters={clearFilters}
        />
      ),
    },
    {
      title: 表头("根1", "根1", "按根1排序。点表头切换升/降，多列排序时按点击先后定优先级。"),
      dataIndex: "字根1",
      key: "根1",
      width: 80,
      onCell: 顶对齐,
      render: (_, record) => 渲染字根(record.key.split(" ")[0], 名称映射),
      filtered: 有字根筛选,
      filterDropdown: ({ confirm, clearFilters }) =>
        字根列共有筛选(confirm, clearFilters),
    },
    {
      title: 表头("根2", "根2", "按根2排序。点表头切换升/降，多列排序时按点击先后定优先级。"),
      dataIndex: "字根2",
      key: "根2",
      width: 80,
      onCell: 顶对齐,
      render: (_, record) => 渲染字根(record.key.split(" ")[1], 名称映射),
      filtered: 有字根筛选,
      filterDropdown: ({ confirm, clearFilters }) =>
        字根列共有筛选(confirm, clearFilters),
    },
    {
      title: 表头("选重词频", "选重词频", "按选重词频排序。点表头切换升/降，多列排序时按点击先后定优先级。"),
      dataIndex: "选重词频",
      key: "选重词频",
      width: 104,
      align: "right",
      onCell: 顶对齐,
    },
    {
      title: 表头("数量", "数量", "按数量排序。点表头切换升/降，多列排序时按点击先后定优先级。"),
      dataIndex: "count",
      key: "数量",
      width: 64,
      align: "center",
      onCell: 顶对齐,
      render: (count: number, record) => {
        const 有折叠 = 溢出集.has(record.key);
        return (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              lineHeight: 1.2,
            }}
          >
            <span>{count}</span>
            {有折叠 && (
              <CaretDownOutlined
                onClick={() => 切换展开(record.key)}
                style={{
                  fontSize: 10,
                  color: "#bfbfbf",
                  cursor: "pointer",
                  // 放大点击热区，负 margin 抵消占位，视觉大小与位置都不变
                  padding: "6px 10px",
                  margin: "-6px -10px",
                  transform: 展开集.has(record.key)
                    ? "rotate(180deg)"
                    : undefined,
                }}
              />
            )}
          </div>
        );
      },
    },
    {
      title: "对象",
      dataIndex: "items",
      key: "items",
      onCell: 顶对齐,
      render: (items: 重码对[], record) => (
        <重码对象
          行键={record.key}
          对们={items}
          展开={展开集.has(record.key)}
          报溢出={报溢出}
        />
      ),
    },
  ];
  return (
    <>
      <Flex align="center" gap="large">
        <Typography.Title level={3} className="mb-0!">
          重码分布
        </Typography.Title>
        <Select<词长范围>
          value={词长范围}
          onChange={切换范围}
          options={词长范围选项.map((项) => ({ ...项 }))}
          style={{ width: 120 }}
        />
      </Flex>
      <Typography.Paragraph>
        重码总数：{重码总数}
      </Typography.Paragraph>
      <Table dataSource={可见行们} columns={columns} size="small" />
    </>
  );
};

export default function Statistics() {
  useChaifenTitle("统计二");
  return (
    <Flex vertical gap="middle">
      <Suspense fallback={<Skeleton active />}>
        <UnaryDistribution />
        <BinaryDistribution />
        <FingeringDistribution />
        <DuplicationDistribution />
      </Suspense>
    </Flex>
  );
}
