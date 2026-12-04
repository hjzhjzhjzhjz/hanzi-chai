import { type ProColumns, ProTable } from "@ant-design/pro-components";
import { Button, Checkbox, Flex, Input, Radio, Space } from "antd";
import {
  字符,
  序列化,
  type 强类型元素位或编码,
  总序列化,
  识别符,
} from "hanzi-chai";
import { range } from "lodash-es";
import { type ReactNode, useMemo, useRef, useState } from "react";
import {
  useAtom,
  useAtomValue,
  useAtomValueUnwrapped,
  优先简码原子,
  优先简码映射原子,
  原始字库同步原子,
  如笔顺映射原子,
  最大码长原子,
  type 联合条目,
  联合结果原子,
} from "~/atoms";
import { 默认排序表, 默认起始方向, 用多重排序 } from "~/components/多重排序";
import { exportTSV } from "~/utils";
import { CodePositionDisplay, Select } from "./Utils";
import { 全角无色空格连接 } from "~/components/组间分隔";


export function 编码渲染({ code, rank }: { code: string; rank: number }) {
  return (
    <span className={rank > 0 ? "text-red-500" : ""}>
      {code}
      {rank > 0 ? `[${rank}]` : ""}
    </span>
  );
}

/** 编码页可排序列的取值：列标识见各列 title 的第一个参数。 */
const 编码列值 = (行: 联合条目 & { key?: string }, 列: string): string | number => {
  if (列 === "名称") return 行.词.map((c) => c.获取名称()).join("");
  if (列 === "频率") return 行.频率;
  if (列 === "拼音") return 行.拼音来源列表.map((x) => x.join(" ")).join(", ");
  if (列 === "全部元素") return 总序列化(行.元素序列.元素序列);
  if (列.startsWith("元素")) {
    const i = Number(列.slice(2)) - 1;
    return 序列化(行.元素序列.元素序列[i] ?? "");
  }
  if (列 === "全码") return 行.全码;
  if (列 === "简码") return 行.简码;
  return "";
};

const ExportCode = ({
  取当前行,
}: {
  取当前行: () => 联合条目[];
}) => {
  return (
    <Button
      onClick={() => {
        // 直接导出表格当前「筛选后、已排序」的行，内容与顺序都与所见一致。
        const tsv: string[][] = [];
        for (const x of 取当前行()) {
          tsv.push([
            x.词.map((c) => c.获取名称()).join(""),
            x.全码,
            Math.abs(x.全码排名).toString(),
            x.简码,
            Math.abs(x.简码排名).toString(),
          ]);
        }
        exportTSV(tsv, "code.txt");
      }}
    >
      导出码表
    </Button>
  );
};

const getColumnSearchProps = (
  dataIndex: "词" | "全码" | "简码",
): ProColumns<联合条目> => ({
  filterDropdown: ({
    setSelectedKeys,
    selectedKeys,
    confirm,
    clearFilters,
  }) => (
    <Flex vertical align="flex-end" gap="middle" className="p-4">
      <Input
        value={selectedKeys[0]}
        onChange={(e) =>
          setSelectedKeys(e.target.value ? [e.target.value] : [])
        }
      />
      <Space>
        <Button onClick={() => clearFilters?.()}>重置</Button>
        <Button type="primary" onClick={() => confirm()}>
          搜索
        </Button>
      </Space>
    </Flex>
  ),
  onFilter: (value, record) => {
    const regex = new RegExp(value as string, "u");
    const entry = record[dataIndex];
    const text = Array.isArray(entry)
      ? entry.map((x) => x.获取名称()).join("")
      : entry;
    return regex.test(text);
  },
});

type 重码排序列 = "全码" | "简码";

/**
 * 全码 / 简码列的筛选器：文本搜索 + 「仅重码」开关。
 * 「仅重码」勾选后由组件顶层对数据做「只保留重码字词 + 按编码聚组」，
 * 因此它的状态放在顶层 state（两列互斥），这里只负责呈现 checkbox；
 * 文本搜索仍走列筛选值（纯字符串），由本列的 onFilter 处理。
 */
const getCodeSearchProps = (
  dataIndex: 重码排序列,
  仅重码列: 重码排序列 | null,
  切换仅重码: (列: 重码排序列) => void,
): ProColumns<联合条目> => ({
  filterDropdown: ({
    setSelectedKeys,
    selectedKeys,
    confirm,
    clearFilters,
  }) => (
    <Flex vertical align="flex-start" gap="middle" className="p-4">
      <Checkbox
        checked={仅重码列 === dataIndex}
        onChange={() => 切换仅重码(dataIndex)}
      >
        仅重码
      </Checkbox>
      <Input
        value={selectedKeys[0] as string | undefined}
        onChange={(e) =>
          setSelectedKeys(e.target.value ? [e.target.value] : [])
        }
      />
      <Space>
        <Button onClick={() => clearFilters?.()}>重置</Button>
        <Button type="primary" onClick={() => confirm()}>
          搜索
        </Button>
      </Space>
    </Flex>
  ),
  onFilter: (value, record) => {
    const 文本 = String(value ?? "");
    if (!文本) return true;
    try {
      return new RegExp(文本, "u").test(record[dataIndex]);
    } catch {
      return false;
    }
  },
});

const EnumFilterDropdown = ({
  allValues,
  setSelectedKeys,
  selectedKeys,
  confirm,
  clearFilters,
}: {
  allValues: Map<string, { element: 强类型元素位或编码; node: ReactNode }>;
  setSelectedKeys: (keys: React.Key[]) => void;
  selectedKeys: React.Key[];
  confirm: () => void;
  clearFilters?: () => void;
}) => {
  const 笔顺映射 = useAtomValueUnwrapped(如笔顺映射原子);
  const [search, setSearch] = useState("");
  const filteredKeys = [...allValues]
    .sort(([a], [b]) => a.localeCompare(b))
    .filter(([key, { element }]) => {
      const 匹配元素 = key.includes(search);
      if (typeof element === "string") return 匹配元素;
      const 元素 = element.element;
      const 匹配序列 =
        元素 instanceof 字符 &&
        笔顺映射.get(元素)?.some((s) => s.startsWith(search));
      return 匹配序列 || 匹配元素;
    });
  return (
    <div className="flex flex-col gap-2 p-3 w-48">
      <Input
        size="small"
        placeholder="搜索元素…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        allowClear
      />
      <div className="flex flex-col overflow-y-auto max-h-60">
        {filteredKeys.map(([key, { node }]) => (
          <div key={key} className="px-1 py-0.5 rounded hover:bg-gray-50">
            <Checkbox
              checked={selectedKeys.includes(key)}
              onChange={(e) =>
                setSelectedKeys(
                  e.target.checked
                    ? [...selectedKeys, key]
                    : selectedKeys.filter((k) => k !== key),
                )
              }
            >
              <span className="leading-tight">{node}</span>
            </Checkbox>
          </div>
        ))}
      </div>
      <div className="flex justify-end gap-2 pt-1 border-t border-gray-100">
        <Button size="small" onClick={() => clearFilters?.()}>
          重置
        </Button>
        <Button size="small" type="primary" onClick={() => confirm()}>
          确认
        </Button>
      </div>
    </div>
  );
};

const getColumnEnumFilterProps = (
  allValues: Map<string, { element: 强类型元素位或编码; node: ReactNode }>,
): Pick<ProColumns<联合条目>, "filterDropdown"> => ({
  filterDropdown: ({
    setSelectedKeys,
    selectedKeys,
    confirm,
    clearFilters,
  }) => (
    <EnumFilterDropdown
      allValues={allValues}
      setSelectedKeys={setSelectedKeys}
      selectedKeys={selectedKeys}
      confirm={confirm}
      clearFilters={clearFilters}
    />
  ),
});

interface PendingChange {
  level: number;
  word: 字符[];
  sources: string[][];
}

function CommitShortCodeButton({
  pendingChanges,
  onCommit,
}: {
  pendingChanges: Map<string, PendingChange>;
  onCommit: () => void;
}) {
  const [优先简码列表, set优先简码] = useAtom(优先简码原子);
  const 原始字库 = useAtomValue(原始字库同步原子);

  const getEntryHash = (entry: { word: string; sources: string[][] }) => {
    if (!原始字库) return null;
    const chars: 字符[] = [];
    for (const c of entry.word) {
      const ch = 原始字库.校验(c);
      if (!ch) return null;
      chars.push(ch.character);
    }
    return 识别符(chars, entry.sources);
  };

  const commit = () => {
    if (!原始字库 || pendingChanges.size === 0) return;
    let newList = [...优先简码列表];
    for (const [hash, { level, word, sources }] of pendingChanges) {
      if (level === -1) {
        newList = newList.filter((entry) => getEntryHash(entry) !== hash);
      } else {
        const idx = newList.findIndex((entry) => getEntryHash(entry) === hash);
        if (idx >= 0) {
          newList = newList.map((entry, i) =>
            i === idx ? { ...entry, level } : entry,
          );
        } else {
          newList.push({
            word: word.map((c) => c.获取名称()).join(""),
            sources,
            level,
          });
        }
      }
    }
    set优先简码(newList);
    onCommit();
  };

  const count = pendingChanges.size;
  return (
    <Space>
      <Button disabled={count === 0} onClick={onCommit}>
        重置 ({count})
      </Button>
      <Button type="primary" disabled={count === 0} onClick={commit}>
        确认 ({count})
      </Button>
    </Space>
  );
}

export default function SequenceTable() {
  const 最大码长 = useAtomValue(最大码长原子);
  const 联合结果 = useAtomValueUnwrapped(联合结果原子);
  const 优先简码映射 = useAtomValue(优先简码映射原子);
  const [pendingChanges, setPendingChanges] = useState<
    Map<string, PendingChange>
  >(new Map());
  // 「仅重码」开关：null=不启用；两列互斥，后勾的生效，再点同一个取消。
  // 勾选后：只保留该编码列有重码的行，并按编码聚组展示（非重码行不显示）。
  const [仅重码列, set仅重码列] = useState<重码排序列 | null>(null);
  const 切换仅重码 = (列: 重码排序列) =>
    set仅重码列((旧) => (旧 === 列 ? null : 列));
  // 「字词 / 单字 / 词语」三选一：默认「字词」（全部），同时控制表格显示与导出内容。
  const [字词范围, set字词范围] = useState<"字词" | "单字" | "词语">("字词");
  // 各列当前筛选值（由表格 onChange 写入 ref，避免 setState 触发重渲染）。
  // 导出时按这些值重放各列 onFilter，得到与表格所见完全一致的筛选结果；
  // 排序与单字/词语过滤已在「可见行们」里实时生效，不必另算。
  const 列筛选值Ref = useRef<Record<string, (React.Key | boolean)[]>>({});

  const dataSource = useMemo(
    () =>
      联合结果.map((x, i) => ({
        ...x,
        key: 识别符(x.词, x.拼音来源列表),
        originalIndex: i,
      })),
    [联合结果],
  );

  // 重码编码集：把「编码字符串 -> 命中的词名集合」建索引，出现 ≥2 个不同词即为重码。
  // 用「词名去重」而不是按行数，避免同一个词的不同拼音来源被误当成重码；首选一样计入。
  const { 全码重码集, 简码重码集 } = useMemo(() => {
    const 建集 = (取码: (x: 联合条目) => string) => {
      const 编码到词 = new Map<string, Set<string>>();
      for (const x of 联合结果) {
        const 码 = 取码(x);
        if (!码) continue;
        const 词名 = x.词.map((c) => c.获取名称()).join("");
        let 词集 = 编码到词.get(码);
        if (!词集) 编码到词.set(码, (词集 = new Set()));
        词集.add(词名);
      }
      return new Set(
        [...编码到词].filter(([, 词集]) => 词集.size >= 2).map(([码]) => 码),
      );
    };
    return {
      全码重码集: 建集((x) => x.全码),
      简码重码集: 建集((x) => x.简码),
    };
  }, [联合结果]);

  // 与其他表共用同一套多重排序（默认按频率降序，即原来的初始顺序）。
  const { 表头, 行们排序后 } = 用多重排序({
    对象: "编码",
    默认: 默认排序表.编码,
    起始方向: 默认起始方向.编码,
    行们: dataSource,
    取值: 编码列值,
  });

  // 「仅重码」勾选后：只保留有重码的字词（非重码行不显示），并按选定列的编码聚组。
  // 组内按词频降序；组间按「除最高频字词外，其余字词词频之和」降序（按词名去重）。
  const 显示行们 = useMemo(() => {
    if (!仅重码列) return 行们排序后;
    type 行 = (typeof dataSource)[number];
    const 取码 = (行: 行) =>
      仅重码列 === "全码" ? 行.全码 : 行.简码;
    const 重码集 = 仅重码列 === "全码" ? 全码重码集 : 简码重码集;
    const 词名 = (行: 行) => 行.词.map((c) => c.获取名称()).join("");
    const 按频率降序 = (a: 行, b: 行) =>
      b.频率 - a.频率 || a.originalIndex - b.originalIndex;

    const 编码到行 = new Map<string, 行[]>();
    for (const 行 of dataSource) {
      const 码 = 取码(行);
      if (码 && 重码集.has(码)) {
        let arr = 编码到行.get(码);
        if (!arr) 编码到行.set(码, (arr = []));
        arr.push(行);
      }
    }

    const 组列表 = [...编码到行].map(([, arr]) => {
      arr.sort(按频率降序); // 组内：词频从高到低
      // 按词名去重（同一词的不同拼音来源只算一次），剔除最高频的词，其余词频求和作为组间权重
      const 词频 = new Map<string, number>();
      for (const 行 of arr) {
        const n = 词名(行);
        if (!词频.has(n)) 词频.set(n, 行.频率);
      }
      const 权重 = [...词频.values()]
        .sort((a, b) => b - a)
        .slice(1)
        .reduce((s, f) => s + f, 0);
      return { arr, 权重 };
    });
    组列表.sort((a, b) => b.权重 - a.权重); // 组间：权重从高到低

    // 只输出重码组，非重码行不进表
    return 组列表.flatMap((g) => g.arr);
  }, [仅重码列, dataSource, 全码重码集, 简码重码集, 行们排序后]);

  // 「字词 / 单字 / 词语」过滤：字数 1 为单字，≥2 为词语；与导出码表同一口径。
  const 可见行们 = useMemo(() => {
    if (字词范围 === "字词") return 显示行们;
    return 显示行们.filter((行) =>
      字词范围 === "单字" ? 行.词.length <= 1 : 行.词.length >= 2,
    );
  }, [显示行们, 字词范围]);

  const columns: ProColumns<联合条目>[] = [
    {
      title: 表头("名称", "名称", "按词的名字排序。点表头切换升/降，多列排序时按点击先后定优先级。"),
      dataIndex: "词",
      width: 96,
      ...getColumnSearchProps("词"),
      render: (_, record) => (
        <span>{record.词.map((c) => c.获取名称()).join("")}</span>
      ),
    },
    {
      title: 表头("频率", "频率", "按词频排序。点表头切换升/降，多列排序时按点击先后定优先级。"),
      dataIndex: "频率",
      width: 96,
    },
    {
      title: 表头("拼音", "拼音", "按拼音来源排序。点表头切换升/降，多列排序时按点击先后定优先级。"),
      dataIndex: "拼音来源列表",
      render: (_, record) => (
        <>{全角无色空格连接(record.拼音来源列表.map((x) => x.join(" ")))}</>
      ),
      width: 128,
    },
    {
      title: 表头("全部元素", "全部元素", "按整条元素序列排序。点表头切换升/降，多列排序时按点击先后定优先级。"),
      key: "all",
      render: (_, record) => {
        return (
          <Space>
            {record.元素序列.元素序列.map((element, index) => (
              <CodePositionDisplay key={index} element={element} />
            ))}
          </Space>
        );
      },
      width: 128,
      ellipsis: true,
    },
  ];

  for (const i of Array(最大码长).keys()) {
    const allValues: Map<
      string,
      { element: 强类型元素位或编码; node: ReactNode }
    > = new Map();
    for (const { 元素序列 } of dataSource) {
      const element = 元素序列.元素序列[i];
      if (element !== undefined) {
        const text = 序列化(element);
        allValues.set(text, {
          element,
          node: <CodePositionDisplay element={element} />,
        });
      }
    }
    columns.push({
      title: 表头(
        `元素${i + 1}`,
        `元素 ${i + 1}`,
        `按第 ${i + 1} 位元素排序。点表头切换升/降，多列排序时按点击先后定优先级。`,
      ),
      key: `元素${i + 1}`,
      render: (_, record) => {
        const element = record.元素序列.元素序列[i];
        return element ? <CodePositionDisplay element={element} /> : null;
      },
      width: 96,
      onFilter: (value, record) => {
        const element = record.元素序列.元素序列[i];
        if (element === undefined) {
          return false;
        }
        return 序列化(element) === value;
      },
      ...getColumnEnumFilterProps(allValues),
      ellipsis: true,
    });
  }

  columns.push(
    {
      title: "简码级数",
      key: "action",
      width: 128,
      render: (_, record) => {
        const hash = 识别符(record.词, record.拼音来源列表);
        const committedLevel = 优先简码映射.get(hash) ?? -1;
        const pending = pendingChanges.get(hash);
        const effectiveLevel =
          pending !== undefined ? pending.level : committedLevel;
        return (
          <Select
            size="small"
            value={effectiveLevel}
            className={
              pending !== undefined ? "outline outline-orange-400 rounded" : ""
            }
            options={[-1, ...Array(最大码长 + 1).keys()].map((x) => ({
              label: x === -1 ? "默认" : x.toString(),
              value: x,
            }))}
            onChange={(value) => {
              const newMap = new Map(pendingChanges);
              newMap.set(hash, {
                level: value,
                word: record.词,
                sources: record.拼音来源列表,
              });
              setPendingChanges(newMap);
            }}
          />
        );
      },
      filters: true,
      onFilter: (value, record) => {
        const hash = 识别符(record.词, record.拼音来源列表);
        const level = 优先简码映射.get(hash) ?? -1;
        return level.toString() === value;
      },
      valueEnum: Object.fromEntries(
        [...range(0, 最大码长 + 1), -1].map((x) => [
          x,
          x === -1 ? "默认" : `${x} 级简码`,
        ]),
      ),
    },
    {
      title: 表头("全码", "全码", "按全码排序。点表头切换升/降，多列排序时按点击先后定优先级。"),
      key: "全码",
      width: 96,
      render: (_, record) => (
        <编码渲染 code={record.全码} rank={Math.abs(record.全码排名)} />
      ),
      ...getCodeSearchProps("全码", 仅重码列, 切换仅重码),
    },
    {
      title: 表头("简码", "简码", "按简码排序。点表头切换升/降，多列排序时按点击先后定优先级。"),
      key: "简码",
      width: 96,
      render: (_, record) => (
        <编码渲染 code={record.简码} rank={Math.abs(record.简码排名)} />
      ),
      ...getCodeSearchProps("简码", 仅重码列, 切换仅重码),
    },
  );

  // 导出用的「当前行」：在已排序、已按单字/词语过滤的「可见行们」上，
  // 重放表格各列当前生效的筛选（同一列多值取 OR、不同列取 AND，与 antd 表格一致）。
  const 取当前行 = (): 联合条目[] => {
    const 筛选 = 列筛选值Ref.current;
    const 有筛选 = Object.values(筛选).some((v) => Array.isArray(v) && v.length > 0);
    if (!有筛选) return 可见行们;
    // key -> onFilter：dataIndex 优先（名称列），否则用显式 key
    type 过滤函数 = (value: React.Key | boolean, record: 联合条目) => boolean;
    const 列过滤器 = new Map<string, 过滤函数>();
    for (const col of columns) {
      const 键 = (col.dataIndex as string | undefined) ?? (col.key as string | undefined);
      if (键 && typeof col.onFilter === "function")
        列过滤器.set(键, col.onFilter as 过滤函数);
    }
    return 可见行们.filter((行) => {
      for (const [键, values] of Object.entries(筛选)) {
        if (!Array.isArray(values) || values.length === 0) continue;
        const onFilter = 列过滤器.get(键);
        if (!onFilter) continue; // 没有对应过滤器时不误伤（如排序键）
        if (!(values as (React.Key | boolean)[]).some((v) => onFilter(v, 行)))
          return false;
      }
      return true;
    });
  };

  return (
    <ProTable<联合条目>
      scroll={{ y: 1080 }}
      columns={columns}
      dataSource={可见行们}
      size="small"
      pagination={{ pageSize: 100 }}
      search={false}
      defaultSize="small"
      onChange={(_pagination, filters) => {
        列筛选值Ref.current = filters as Record<
          string,
          (React.Key | boolean)[]
        >;
      }}
      headerTitle={
        <Radio.Group
          value={字词范围}
          onChange={(e) => set字词范围(e.target.value)}
        >
          <Radio.Button value="字词">字词</Radio.Button>
          <Radio.Button value="单字">单字</Radio.Button>
          <Radio.Button value="词语">词语</Radio.Button>
        </Radio.Group>
      }
      toolBarRender={() => [
        <ExportCode key={3} 取当前行={取当前行} />,
        <CommitShortCodeButton
          key={4}
          pendingChanges={pendingChanges}
          onCommit={() => setPendingChanges(new Map())}
        />,
      ]}
    />
  );
}
