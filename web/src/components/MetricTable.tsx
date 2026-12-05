import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  CopyOutlined,
} from "@ant-design/icons";
import type { TableColumnsType } from "antd";
import {
  Button,
  Checkbox,
  Dropdown,
  Flex,
  Modal,
  message,
  Select,
  Table,
  Typography,
} from "antd";
import {
  type 层级指标,
  指法标签列表,
  type 部分指标,
  type 部分目标类型,
} from "hanzi-chai";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  useAtomValue,
  useAtomValueUnwrapped,
  如编码结果原子,
  方案序列号原子,
  用户原始词典原子,
  用户当量映射原子,
  用户键位分布目标原子,
  联合结果原子,
  部分目标类型名称映射,
  配置原子,
  默认当量原子,
} from "~/atoms";
import { type 原码条目, 码表范围, 统计原码指法 } from "~/encoding-insights";
import { 清除编码快照 } from "~/encoding-snapshot";
import {
  写对照隐藏,
  写指标表顺序,
  取配置摘要,
  type 指标快照,
  记录数值,
  读对照隐藏,
  读指标表顺序,
  读对照并排,
  写对照并排,
} from "~/metric-snapshots";
import { 创建详情查询, type 单元格详情, 构建共享投影 } from "./metricDetail";
import { use多重排序 } from "./table-sort";
import { 用列宽 } from "./列宽可调";

const 分组选项 = ["效率", "离散", "手感"] as const;
type 分组 = (typeof 分组选项)[number];
const 类型列 = Object.keys(部分目标类型名称映射) as 部分目标类型[];
const 排名格式 = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 3 });
const 比例格式 = new Intl.NumberFormat("zh-CN", {
  style: "percent",
  maximumFractionDigits: 3,
});

interface 指标行 {
  id: string;
  名称: string;
  指标: 层级指标 | 部分指标;
}
interface 指标列 {
  标签: string;
  /** 所属分组，弹详情时用来定位到对应的明细 */
  组: 分组;
  /** 分组内的子列名，与 metricDetail 的子列约定一致 */
  子列: string;
  值: (指标: 层级指标 | 部分指标) => number | null | undefined;
  匹配: (项: 原码条目) => boolean;
  比例?: boolean;
}

/** 主表、对照表、快照说明共用的数值格式；空值统一显示为「—」。 */
const 格式 = (值: number | null | undefined) =>
  值 == null || !Number.isFinite(值) ? "—" : 排名格式.format(值);

/** 表的行：各个层级加一行「加权」。 */
const 取行 = (指标: 层级指标 | 部分指标): 指标行[] => [
  ...("tiers" in 指标 ? (指标.tiers ?? []) : []).map((项, i) => ({
    id: `tier-${i}`,
    名称: 项.top == null ? "全部" : `前 ${项.top}`,
    指标: 项,
  })),
  { id: "weighted", 名称: "加权", 指标 },
];

/** 表的列：三张分组表各自的子列，主表与对照表共用。 */
const 取列 = (指标: 层级指标 | 部分指标): Record<分组, 指标列[]> => ({
  效率: (指标.levels ?? []).map(({ length }) => ({
    标签: `${length} 键`,
    组: "效率",
    子列: `${length} 键`,
    值: (项) => 项.levels?.find((level) => level.length === length)?.frequency,
    匹配: ({ 码 }) => [...码].length === length,
    比例: true,
  })),
  离散: [
    {
      标签: "重码",
      组: "离散",
      子列: "合计",
      值: (项) => 项.duplication,
      匹配: ({ 排名 }) => 排名 !== 0,
      比例: true,
    },
  ],
  手感: [
    {
      标签: "当量",
      组: "手感",
      子列: "当量",
      值: (项) => ("pair_equivalence" in 项 ? 项.pair_equivalence : undefined),
      匹配: ({ 码 }) => [...码].length > 1,
    },
    ...指法标签列表.slice(0, 6).flatMap((标签, i): 指标列[] =>
      指标.fingering?.[i] == null
        ? []
        : [
            {
              标签,
              组: "手感",
              子列: 标签,
              值: (项) => 项.fingering?.[i],
              匹配: ({ 码 }) => 统计原码指法(码)[i]! > 0,
              比例: true,
            },
          ],
    ),
  ],
});

function 原码明细({
  类型,
  列,
  行,
}: {
  类型: 部分目标类型;
  列: 指标列;
  行: 指标行;
}) {
  const 条目 = useAtomValueUnwrapped(联合结果原子);
  const 范围 = useMemo(() => {
    const data = 码表范围(条目, 类型);
    const top = 行.指标.top;
    return (top == null ? data : data.slice(0, top)).filter(列.匹配);
  }, [条目, 类型, 列, 行]);
  return (
    <>
      <Typography.Paragraph type="secondary">
        共 {范围.length}{" "}
        条。明细按码表原码列出相关词条，汇总值由编码引擎按实际按键计算。
      </Typography.Paragraph>
      <Table
        rowKey="id"
        size="small"
        dataSource={范围}
        pagination={{ pageSize: 20 }}
        columns={[
          { title: "字词", dataIndex: "词" },
          { title: "原码", dataIndex: "码" },
          {
            title: "排名",
            dataIndex: "排名",
            render: (rank: number) => Math.abs(rank) + 1,
          },
          { title: "词频", dataIndex: "频率" },
        ]}
      />
    </>
  );
}

/** 单元格详情正文：灰色片段表示「该字词不在当前层级内」。 */
function 详情正文({ 详情 }: { 详情: 单元格详情 }) {
  const [复制状态, 设复制状态] = useState<"idle" | "ok" | "fail">("idle");
  const [说明展开, 设说明展开] = useState(false);
  const 计时 = useRef<number | undefined>(undefined);
  const 处理复制 = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(详情.复制());
      设复制状态("ok");
    } catch {
      设复制状态("fail");
    }
    clearTimeout(计时.current);
    计时.current = window.setTimeout(() => 设复制状态("idle"), 1600);
  }, [详情]);
  return (
    <Flex vertical gap="small">
      <Flex align="center" gap="small" wrap>
        <Button
          size="small"
          icon={<CopyOutlined />}
          aria-label="复制完整数据"
          onClick={处理复制}
        >
          {复制状态 === "ok"
            ? "已复制"
            : 复制状态 === "fail"
              ? "复制失败"
              : "复制"}
        </Button>
        <Typography.Text type="secondary">
          网页只显示前 200 行，点「复制」取得完整数据（可直接粘贴进 Excel）。
        </Typography.Text>
        <Button
          type="link"
          size="small"
          style={{ padding: 0 }}
          onClick={() => 设说明展开((v) => !v)}
        >
          {说明展开 ? "收起说明" : "说明"}
        </Button>
      </Flex>
      {说明展开 && (
        <div
          style={{
            padding: "2px 8px",
            border: "1px solid rgba(0,0,0,0.06)",
            borderRadius: 4,
            background: "rgba(0,0,0,0.02)",
            color: "#00000073",
          }}
        >
          {详情.副标题
            .split(" · ")
            .filter(Boolean)
            .map((条目, i) => (
              <div key={i}>· {条目}</div>
            ))}
        </div>
      )}
      <div
        style={{
          whiteSpace: "pre-wrap",
          // 编码列与字词之间的制表符按固定制表位对齐
          tabSize: 8,
          overflowWrap: "anywhere",
          lineHeight: 1.6,
          maxHeight: 320,
          overflowY: "auto",
        }}
      >
        {详情.行.map((行, i) => (
          <div key={i}>
            {行.map((片段, j) => (
              <span key={j} style={片段.灰色 ? { color: "#999" } : undefined}>
                {片段.文本}
              </span>
            ))}
          </div>
        ))}
      </div>
    </Flex>
  );
}

/** 表格的一格怎么读数：主表读当前指标，对照表读快照里变动前的数值。 */
type 读数 = (行: 指标行, 列: 指标列) => number | null | undefined;

/** 快照里一格的键：`层级|分组|子列`，直接可读，说明文字里也用它。 */
const 格键 = (行: 指标行, 列: 指标列) => `${行.名称}|${列.组}|${列.子列}`;

/** 页面内容在 `.ant-layout-content` 里滚动，表头吸顶要跟着这个容器走。 */
const 取滚动容器 = (): HTMLElement =>
  document.querySelector<HTMLElement>(".ant-layout-content") ?? document.body;

/** 一张指标表的全部格子数值（三个分组都算，隐藏某组不会造成「数值变了」的假象）。 */
const 算数值 = (
  指标: 层级指标 | 部分指标,
): Record<string, number | null> => {
  const 结果: Record<string, number | null> = {};
  for (const 行 of 取行(指标))
    for (const 列 of Object.values(取列(指标)).flat())
      结果[格键(行, 列)] = 列.值(行.指标) ?? null;
  return 结果;
};

/** 对照表里与当前数值不同的格子：浅橙底，悬停显示当前值。 */
const 对照格 = ({
  旧,
  当前,
}: {
  旧: number | null | undefined;
  当前: number | null | undefined;
}) => {
  const 变了 = 当前 !== 旧;
  return (
    <span
      style={变了 ? { background: "#fff1b8", padding: "0 4px" } : undefined}
      title={变了 ? `当前值：${格式(当前)}` : undefined}
    >
      {格式(旧)}
    </span>
  );
};

/** 一张编码范围的指标表：主表 + 它自己的对照表。多张叠在一起就是分区视图。 */
function 指标分区({
  类型,
  指标,
  投影,
  当量映射,
  配置摘要,
  方案,
  分组,
  数值,
  历史,
  记历史,
  页码,
  对照隐藏,
  设对照隐藏,
  全部类型,
  冻结首组,
  只看变动,
  设只看变动,
  并排,
  序号,
  上移,
  下移,
}: {
  类型: 部分目标类型;
  指标: 层级指标 | 部分指标;
  投影: ReturnType<typeof 构建共享投影>;
  当量映射: Parameters<typeof 创建详情查询>[0]["当量映射"];
  配置摘要: Parameters<typeof 记录数值>[3];
  方案: string;
  分组: 分组[];
  数值: Record<string, number | null>;
  历史: 指标快照[];
  记历史: (类型: 部分目标类型, 历史: 指标快照[]) => void;
  页码: number;
  对照隐藏: string[];
  设对照隐藏: (值: string[]) => void;
  全部类型: 部分目标类型[];
  冻结首组: boolean;
  只看变动: boolean;
  设只看变动: (值: boolean) => void;
  并排: boolean;
  序号: number;
  上移: () => void;
  下移: () => void;
}) {
  const 名称 = 部分目标类型名称映射[类型];
  const [明细, 设明细] = useState<{ 行: 指标行; 列: 指标列 }>();
  const { 列排序, onChange } = use多重排序<指标行>("指标");
  const { 宽, 可调 } = 用列宽("指标", { 层级: 100 });
  const 行 = 取行(指标);
  const 内容 = 取列(指标);
  useEffect(() => {
    记历史(类型, 记录数值(方案, 类型, 数值, 配置摘要, 格式));
  }, [方案, 类型, 数值, 配置摘要, 记历史]);
  /** 明细查询按需构建：没点开单元格就不必扫一遍全部条目。 */
  const 查询 = useMemo(
    () =>
      明细 === undefined
        ? undefined
        : 创建详情查询({
            type: 类型,
            tiers: "tiers" in 指标 ? (指标.tiers ?? []) : [],
            lengths: (指标.levels ?? []).map(({ length }) => length),
            投影,
            当量映射,
          }),
    [明细, 类型, 指标, 投影, 当量映射],
  );
  /** 主表与对照表共用同一份表头 / 字段配置，保证两表结构完全一致。 */
  const 建列 = (读: 读数, 交互: boolean): TableColumnsType<指标行> => [
    {
      title: 可调("层级", "层级"),
      dataIndex: "名称",
      fixed: "left",
      width: 宽("层级"),
    },
    ...分组选项
      .filter((组) => 分组.includes(组) && 内容[组].length > 0)
      .map((组, 组序) => {
        const 列键 = `组-${组}`;
        return {
          title: 可调(列键, 组),
          width: 宽(列键) || undefined,
          fixed: 冻结首组 && 组序 === 0 ? ("left" as const) : undefined,
          children: 内容[组].map((项, i) => {
            const k = `${组}-${i}`;
            const 排序 = 交互
              ? 列排序(
                  k,
                  项.标签,
                  (a, b) =>
                    (项.值(a.指标) ?? -Infinity) - (项.值(b.指标) ?? -Infinity),
                )
              : { key: k, title: 项.标签 };
            return {
              ...排序,
              width: 宽(k) || 115,
              title: 可调(k, 排序.title),
              render: (_: unknown, record: 指标行) => {
                const value = 读(record, 项);
                if (!交互)
                  return (
                    <对照格 旧={value} 当前={数值[格键(record, 项)] ?? null} />
                  );
                if (value == null || !Number.isFinite(value)) return "—";
                const 显示值 =
                  record.id === "weighted" && 项.比例
                    ? 比例格式.format(value)
                    : 排名格式.format(value);
                return (
                  <Button
                    type="link"
                    size="small"
                    onClick={() => 设明细({ 行: record, 列: 项 })}
                  >
                    {显示值}
                  </Button>
                );
              },
            };
          }),
        };
      }),
  ];
  const 详情 =
    明细 && 查询 ? 查询.取(明细.行.名称, 明细.列.组, 明细.列.子列) : undefined;

  // ---- 对照表的翻页与显隐 ----
  const 总数 = 历史.length;
  const 页 = Math.min(页码, Math.max(总数 - 1, 0));
  const 当前页 = 历史[页];
  const 已隐藏 = 对照隐藏.includes(类型);
  /** 只看变动：任一格与对照不同的层级行。 */
  const 变动行 = useMemo(() => {
    if (当前页 === undefined) return 行;
    return 行.filter((记录) =>
      Object.values(内容)
        .flat()
        .some(
          (列) =>
            (数值[格键(记录, 列)] ?? null) !==
            (当前页.数值[格键(记录, 列)] ?? null),
        ),
    );
  }, [行, 内容, 数值, 当前页]);
  // 对照收起后「只看变动」的勾选框也不在了，过滤必须一起失效，
  // 否则表会悄悄少行、而用户找不到原因。
  const 表行 = 只看变动 && 当前页 !== undefined && !已隐藏 ? 变动行 : 行;
  const 切换隐藏 = () => {
    const 下一步 = 已隐藏
      ? 对照隐藏.filter((x) => x !== 类型)
      : [...对照隐藏, 类型];
    设对照隐藏(下一步);
    写对照隐藏(下一步);
  };
  const 联合隐藏 = () => {
    const 下一步 = [...new Set([...对照隐藏, ...全部类型])];
    设对照隐藏(下一步);
    写对照隐藏(下一步);
  };

  return (
    <Flex vertical gap="small">
      <Flex align="center" gap="small" wrap>
        <Typography.Text strong>{名称}</Typography.Text>
        <Button
          type="text"
          size="small"
          icon={<ArrowUpOutlined />}
          aria-label={`上移${名称}`}
          title="上移"
          disabled={序号 <= 0}
          onClick={上移}
        />
        <Button
          type="text"
          size="small"
          icon={<ArrowDownOutlined />}
          aria-label={`下移${名称}`}
          title="下移"
          disabled={序号 >= 全部类型.length - 1}
          onClick={下移}
        />
        {总数 > 0 && 当前页 && !已隐藏 && (
          <>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              对照（上 {页 + 1} 次变动）
            </Typography.Text>
            <Typography.Text
              type="secondary"
              ellipsis
              style={{ maxWidth: 460, fontSize: 12 }}
              title={当前页.改动.join("；")}
            >
              {当前页.改动.join("；")}
            </Typography.Text>
            <Checkbox
              checked={只看变动}
              onChange={(e) => 设只看变动(e.target.checked)}
            >
              只看变动层级（{变动行.length}）
            </Checkbox>
            <Button
              size="small"
              type="link"
              aria-label="联合隐藏三张对照表"
              onClick={联合隐藏}
            >
              联合隐藏
            </Button>
          </>
        )}
        {总数 > 0 && (
          <Button size="small" type="link" onClick={切换隐藏}>
            {已隐藏 ? "显示对照表" : "隐藏对照表"}
          </Button>
        )}
      </Flex>
      {(() => {
        const 主表 = (
          <Table
            rowKey="id"
            size="small"
            columns={建列((r, c) => c.值(r.指标), true)}
            dataSource={表行}
            onChange={onChange}
            scroll={{ x: "max-content" }}
            sticky={{ getContainer: 取滚动容器 }}
            pagination={false}
          />
        );
        const 对照表 =
          总数 > 0 && !已隐藏 && 当前页 ? (
            <Table
              rowKey="id"
              size="small"
              columns={建列(
                (r, c) => 当前页.数值[格键(r, c)] ?? null,
                false,
              )}
              dataSource={表行}
              pagination={false}
              scroll={{ x: "max-content" }}
              sticky={{ getContainer: 取滚动容器 }}
            />
          ) : null;
        if (对照表 === null) return 主表;
        // 左右并排：两张表各占一半宽，行数相同所以逐行对得齐
        if (并排)
          return (
            <Flex gap="small" align="flex-start">
              <div style={{ flex: 1, minWidth: 0 }}>{主表}</div>
              <div style={{ flex: 1, minWidth: 0 }}>{对照表}</div>
            </Flex>
          );
        return (
          <>
            {主表}
            {对照表}
          </>
        );
      })()}
      <Modal
        open={明细 !== undefined}
        title={明细 && `${名称} · ${明细.行.名称} · ${明细.列.标签}明细`}
        onCancel={() => 设明细(undefined)}
        footer={null}
        width={720}
      >
        {明细 && (
          <Flex vertical gap="middle">
            {详情 && <详情正文 详情={详情} />}
            <原码明细 类型={类型} 列={明细.列} 行={明细.行} />
          </Flex>
        )}
      </Modal>
    </Flex>
  );
}

export default function MetricTable() {
  const 方案 = useAtomValue(方案序列号原子);
  const [, 评估] = useAtomValueUnwrapped(如编码结果原子);
  const 条目: Parameters<typeof 构建共享投影>[0] =
    useAtomValueUnwrapped(联合结果原子);
  const 用户当量 = useAtomValue(用户当量映射原子);
  const 默认当量 = useAtomValue(默认当量原子);
  const 当量映射 = 用户当量 ?? 默认当量;
  const 配置 = useAtomValue(配置原子);
  const 用户词典 = useAtomValue(用户原始词典原子);
  const 分布目标 = useAtomValue(用户键位分布目标原子);
  const 可用类型 = useMemo(
    () => 类型列.filter((x) => 评估[x] != null),
    [评估],
  );

  // ---- 哪几张表、什么顺序：上移/下移调整，记在浏览器里 ----
  const [顺序, 设顺序] = useState<部分目标类型[]>(() => {
    const 存 = 读指标表顺序() ?? 类型列;
    const 保 = 存.filter((x): x is 部分目标类型 =>
      类型列.includes(x as 部分目标类型),
    );
    const 补 = 可用类型.filter((x) => !保.includes(x));
    return [...保.filter((x) => 可用类型.includes(x)), ...补];
  });
  useEffect(() => {
    设顺序((旧) => {
      const 留 = 旧.filter((x) => 可用类型.includes(x));
      const 补 = 可用类型.filter((x) => !留.includes(x));
      const 新 = [...留, ...补];
      return 新.length === 旧.length && 新.every((x, i) => x === 旧[i])
        ? 旧
        : 新;
    });
  }, [可用类型]);
  /** 显示哪几张表与顺序是同一件事：多选框增删表，标题旁箭头调顺序。 */
  const 设显示 = (值: 部分目标类型[]) => {
    const 保 = 顺序.filter((x) => 值.includes(x));
    const 新 = [...保, ...值.filter((x) => !保.includes(x))];
    设顺序(新);
    写指标表顺序(新);
  };
  const 移动 = (i: number, 步: -1 | 1) => {
    const 新 = [...顺序];
    const 目标 = i + 步;
    if (目标 < 0 || 目标 >= 新.length) return;
    [新[i], 新[目标]] = [新[目标]!, 新[i]!];
    设顺序(新);
    写指标表顺序(新);
  };

  const [分组, 设分组] = useState<分组[]>([...分组选项]);
  const [冻结首组, 设冻结首组] = useState(false);
  const [只看变动, 设只看变动] = useState(false);
  const [并排, 设并排] = useState(读对照并排);
  const [页码, 设页码] = useState(0);
  const [对照表, 设对照表] = useState<
    Partial<Record<部分目标类型, 指标快照[]>>
  >({});
  const [对照隐藏, 设对照隐藏] = useState<string[]>(读对照隐藏);
  const 记历史 = useCallback(
    (类型: 部分目标类型, 历史: 指标快照[]) =>
      设对照表((旧) => ({ ...旧, [类型]: 历史 })),
    [],
  );
  const 配置摘要 = useMemo(
    () =>
      取配置摘要(配置, {
        词典: 用户词典,
        当量: 用户当量,
        分布目标,
      }),
    [配置, 用户词典, 用户当量, 分布目标],
  );
  /** full / short 各只建一次投影，所有表共用。 */
  const 取投影 = useMemo(() => {
    const 缓存 = new Map<boolean, ReturnType<typeof 构建共享投影>>();
    return (全码: boolean) => {
      let 值 = 缓存.get(全码);
      if (值 === undefined) {
        值 = 构建共享投影(条目, 全码);
        缓存.set(全码, 值);
      }
      return 值;
    };
  }, [条目]);

  /** 每张表的全部格子数值：记录快照与导出的 CSV 都用这一份。 */
  const 数值表 = useMemo(() => {
    const 结果: Partial<Record<部分目标类型, Record<string, number | null>>> =
      {};
    for (const 类型 of 顺序) {
      const 指标 = 评估[类型];
      if (指标 != null) 结果[类型] = 算数值(指标);
    }
    return 结果;
  }, [顺序, 评估]);

  /** 所有对照表里最长的那份历史，决定「较早」最多翻到哪一页。 */
  const 最大页 = Math.max(
    0,
    ...Object.values(对照表).map((历史) => (历史?.length ?? 0) - 1),
  );

  /** 把当前显示的所有表（每类一张 + 当前页对照）合成一个 CSV，Excel 直接打开。 */
  const 导出全部 = (含全部历史: boolean) => {
    const 列集: { 组: 分组; 列: 指标列 }[] = [];
    const 见过 = new Set<string>();
    for (const 类型 of 顺序) {
      const 指标 = 评估[类型];
      if (指标 == null) continue;
      const 内容 = 取列(指标);
      for (const 组 of 分组选项) {
        if (!分组.includes(组)) continue;
        for (const 列 of 内容[组] ?? []) {
          const 键 = `${组}|${列.子列}`;
          if (见过.has(键)) continue;
          见过.add(键);
          列集.push({ 组, 列 });
        }
      }
    }
    const 表头 = [
      "表",
      "数据",
      "层级",
      ...列集.map(({ 组, 列 }) => `${组}·${列.子列}`),
    ];
    const 行们: (string | number)[][] = [];
    for (const 类型 of 顺序) {
      const 指标 = 评估[类型];
      const 数值 = 数值表[类型];
      if (指标 == null || 数值 == null) continue;
      const 数据组: [string, Record<string, number | null>][] = [
        ["当前", 数值],
      ];
      const 历史 = 对照表[类型] ?? [];
      if (含全部历史) {
        历史.forEach((项, i) =>
          数据组.push([`对照（上 ${i + 1} 次变动）`, 项.数值]),
        );
      } else {
        const 页 = Math.min(页码, Math.max(历史.length - 1, 0));
        const 当 = 历史[页];
        if (当 !== undefined)
          数据组.push([`对照（上 ${页 + 1} 次变动）`, 当.数值]);
      }
      for (const [标签, 值] of 数据组)
        for (const 行 of 取行(指标))
          行们.push([
            部分目标类型名称映射[类型],
            标签,
            行.名称,
            ...列集.map(
              ({ 组, 列 }) =>
                值[`${行.名称}|${组}|${列.子列}`] ?? "",
            ),
          ]);
    }
    const 转义 = (值: string | number) => {
      const 文本 = String(值);
      return /[",\r\n]/.test(文本) ? `"${文本.replace(/"/g, '""')}"` : 文本;
    };
    const 内容 = [表头, ...行们]
      .map((行) => 行.map(转义).join(","))
      .join("\r\n");
    const 链接 = document.createElement("a");
    链接.href = URL.createObjectURL(
      new Blob([`\uFEFF${内容}`], { type: "text/csv;charset=utf-8" }),
    );
    // 用本地日期，别用 UTC：晚上 8 点后 toISOString 会退回前一天
    const 今 = new Date();
    const 日期 = `${今.getFullYear()}-${String(今.getMonth() + 1).padStart(2, "0")}-${String(今.getDate()).padStart(2, "0")}`;
    链接.download = `指标表-${日期}.csv`;
    链接.click();
    setTimeout(() => URL.revokeObjectURL(链接.href), 4000);
  };

  if (可用类型.length === 0)
    return <Typography.Text>暂无编码指标</Typography.Text>;

  return (
    <Flex vertical gap="middle">
      <Flex gap="small" wrap align="center">
        <Select
          mode="multiple"
          aria-label="显示编码范围"
          value={顺序}
          onChange={(值) => 设显示(值)}
          options={可用类型.map((value) => ({
            value,
            label: 部分目标类型名称映射[value],
          }))}
          style={{ minWidth: 260 }}
        />
        <Select
          mode="multiple"
          aria-label="显示指标"
          value={分组}
          onChange={设分组}
          options={分组选项.map((value) => ({ value, label: value }))}
          style={{ minWidth: 200 }}
        />
        <Checkbox
          checked={冻结首组}
          onChange={(e) => 设冻结首组(e.target.checked)}
        >
          冻结首个指标组
        </Checkbox>
        <Checkbox
          checked={并排}
          onChange={(e) => {
            设并排(e.target.checked);
            写对照并排(e.target.checked);
          }}
        >
          对照并排
        </Checkbox>
        <Button
          size="small"
          disabled={页码 <= 0}
          aria-label="联合翻页较新一次"
          title="所有对照表一起往后翻"
          onClick={() => 设页码((p) => Math.max(p - 1, 0))}
        >
          ‹ 较新
        </Button>
        <Button
          size="small"
          disabled={页码 >= 最大页}
          aria-label="联合翻页较早一次"
          title="所有对照表一起往前翻"
          onClick={() => 设页码((p) => p + 1)}
        >
          较早 ›
        </Button>
        <Dropdown
          menu={{
            items: [
              { key: "页", label: "导出当前页对照" },
              { key: "全", label: "导出全部对照历史" },
            ],
            onClick: ({ key }) => 导出全部(key === "全"),
          }}
        >
          <Button>导出全部表</Button>
        </Dropdown>
        <Button
          onClick={() => {
            void 清除编码快照(方案).then(
              () => message.success("已清除该方案的浏览器编码快照"),
              () => message.error("无法清除浏览器编码快照"),
            );
          }}
        >
          清除编码快照
        </Button>
      </Flex>
      {顺序.map((类型, i) => {
        const 指标 = 评估[类型];
        if (指标 == null) return null;
        return (
          <指标分区
            key={类型}
            类型={类型}
            指标={指标}
            投影={取投影(类型.endsWith("_full"))}
            当量映射={当量映射}
            配置摘要={配置摘要}
            方案={方案}
            分组={分组}
            数值={数值表[类型] ?? {}}
            历史={对照表[类型] ?? []}
            记历史={记历史}
            页码={页码}
            对照隐藏={对照隐藏}
            设对照隐藏={设对照隐藏}
            全部类型={顺序}
            冻结首组={冻结首组}
            只看变动={只看变动}
            设只看变动={设只看变动}
            并排={并排}
            序号={i}
            上移={() => 移动(i, -1)}
            下移={() => 移动(i, 1)}
          />
        );
      })}
    </Flex>
  );
}
