import { CopyOutlined } from "@ant-design/icons";
import type { TableColumnsType } from "antd";
import { Button, Flex, Modal, message, Select, Table, Typography } from "antd";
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
  取配置摘要,
  type 指标快照,
  记录数值,
  读对照隐藏,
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
  const 可用类型 = 类型列.filter((x) => 评估[x] != null);
  const [类型选择, 设类型] = useState<部分目标类型>();
  const [分组, 设分组] = useState<分组[]>([...分组选项]);
  const [明细, 设明细] = useState<{
    行: 指标行;
    列: 指标列;
    类型: 部分目标类型;
  }>();
  const { 列排序, onChange } = use多重排序<指标行>("指标");
  const { 宽, 可调 } = 用列宽("指标", { 层级: 100 });
  const 类型 = 类型选择 && 可用类型.includes(类型选择) ? 类型选择 : 可用类型[0];
  const 指标 = 类型 === undefined ? undefined : 评估[类型]!;
  /** 三张分组表共用同一份投影，点开哪个单元格都只做一次遍历。 */
  const 查询 = useMemo(
    () =>
      指标 === undefined || 类型 === undefined
        ? undefined
        : 创建详情查询({
            type: 类型,
            tiers: 指标.tiers ?? [],
            lengths: (指标.levels ?? []).map(({ length }) => length),
            投影: 构建共享投影(条目, 类型.endsWith("_full")),
            当量映射,
          }),
    [指标, 类型, 条目, 当量映射],
  );

  // ---- 对照：记下每次改动前的数值 ----
  const 配置摘要 = useMemo(
    () =>
      取配置摘要(配置, {
        词典: 用户词典,
        当量: 用户当量,
        分布目标,
      }),
    [配置, 用户词典, 用户当量, 分布目标],
  );
  /** 当前表的全部数值（三张分组表都算，隐藏某组不会造成「数值变了」的假象）。 */
  const 数值 = useMemo(() => {
    const 结果: Record<string, number | null> = {};
    if (指标 === undefined) return 结果;
    for (const 行 of 取行(指标))
      for (const 列 of Object.values(取列(指标)).flat())
        结果[格键(行, 列)] = 列.值(行.指标) ?? null;
    return 结果;
  }, [指标]);
  const [对照表, 设对照表] = useState<指标快照[]>([]);
  const [对照页码, 设对照页码] = useState(0);
  const [对照隐藏, 设对照隐藏] = useState(读对照隐藏);
  useEffect(() => {
    if (类型 === undefined) return;
    设对照表(记录数值(方案, 类型, 数值, 配置摘要, 格式));
  }, [方案, 类型, 数值, 配置摘要]);
  useEffect(() => {
    设对照页码(0);
  }, [类型]);

  if (类型 === undefined || 指标 === undefined)
    return <Typography.Text>暂无编码指标</Typography.Text>;
  const 行 = 取行(指标);
  const 内容 = 取列(指标);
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
      .map((组) => {
        const 列键 = `组-${组}`;
        return {
          title: 可调(列键, 组),
          width: 宽(列键) || undefined,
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
                    onClick={() => 设明细({ 行: record, 列: 项, 类型 })}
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
  const 总数 = 对照表.length;
  const 页 = Math.min(对照页码, Math.max(总数 - 1, 0));
  const 当前页 = 对照表[页];
  const 已隐藏 = 对照隐藏.includes(类型);
  const 切换隐藏 = () => {
    const 下一步 = 已隐藏
      ? 对照隐藏.filter((x) => x !== 类型)
      : [...对照隐藏, 类型];
    设对照隐藏(下一步);
    写对照隐藏(下一步);
  };

  return (
    <Flex vertical gap="small">
      <Flex gap="small" wrap>
        <Select
          aria-label="编码范围"
          value={类型}
          onChange={设类型}
          options={可用类型.map((value) => ({
            value,
            label: 部分目标类型名称映射[value],
          }))}
        />
        <Select
          mode="multiple"
          aria-label="显示指标"
          value={分组}
          onChange={设分组}
          options={分组选项.map((value) => ({ value, label: value }))}
          style={{ minWidth: 200 }}
        />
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
      <Table
        rowKey="id"
        size="small"
        columns={建列((r, c) => c.值(r.指标), true)}
        dataSource={行}
        onChange={onChange}
        scroll={{ x: "max-content" }}
        pagination={false}
      />
      {总数 > 0 && (
        <Flex vertical gap="small">
          <Flex align="center" gap="small" wrap>
            <Typography.Text strong>
              对照：第 {页 + 1} / {总数} 次改动前
            </Typography.Text>
            <Typography.Text
              type="secondary"
              ellipsis
              style={{ maxWidth: 560 }}
              title={当前页?.改动.join("；")}
            >
              {当前页?.改动.join("；")}
            </Typography.Text>
            <Button
              size="small"
              disabled={页 >= 总数 - 1}
              onClick={() => 设对照页码(页 + 1)}
            >
              ‹ 更早
            </Button>
            <Button
              size="small"
              disabled={页 <= 0}
              onClick={() => 设对照页码(页 - 1)}
            >
              更近 ›
            </Button>
            <Button size="small" type="link" onClick={切换隐藏}>
              {已隐藏 ? "显示对照表" : "隐藏对照表"}
            </Button>
          </Flex>
          {!已隐藏 && 当前页 && (
            <Table
              rowKey="id"
              size="small"
              columns={建列((r, c) => 当前页.数值[格键(r, c)] ?? null, false)}
              dataSource={行}
              pagination={false}
              scroll={{ x: "max-content" }}
            />
          )}
        </Flex>
      )}
      <Modal
        open={明细 !== undefined}
        title={明细 && `${明细.行.名称} · ${明细.列.标签}明细`}
        onCancel={() => 设明细(undefined)}
        footer={null}
        width={720}
      >
        {明细 && (
          <Flex vertical gap="middle">
            {详情 && <详情正文 详情={详情} />}
            <原码明细 {...明细} />
          </Flex>
        )}
      </Modal>
    </Flex>
  );
}
