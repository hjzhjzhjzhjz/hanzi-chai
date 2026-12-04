import "@antv/s2-react/dist/s2-react.min.css";
import {
  ArrowDownOutlined,
  ArrowLeftOutlined,
  ArrowRightOutlined,
  ArrowUpOutlined,
  CloseOutlined,
  CopyOutlined,
  DoubleLeftOutlined,
  DoubleRightOutlined,
} from "@ant-design/icons";
import {
  S2Event,
  type CellScrollPosition,
  type Node,
  type S2DataConfig,
  type SpreadSheet,
  type TargetCellInfo,
  type ThemeCfg,
  type ViewMeta,
} from "@antv/s2";
import type { SheetComponentOptions } from "@antv/s2-react";
import { Button, Flex, Modal, Skeleton, Typography } from "antd";
import { 指法标签列表, type 部分目标类型, type 图形盒子 } from "hanzi-chai";
import { atom, useAtomValue } from "jotai";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  useAtomValueUnwrapped,
  如编码结果原子,
  如私用区图形原子,
  type 联合条目,
  联合结果原子,
  当量映射原子,
  部分目标类型名称映射,
  默认目标类型原子,
  配置原子,
  用户原始词典原子,
  用户当量映射原子,
  用户键位分布目标原子,
} from "~/atoms";
import { StrokesView } from "~/components/GlyphView";
import { 读对照隐藏, 读指标表顺序, 写对照隐藏, 写指标表顺序 } from "~/userSettings";
import { getCurrentId } from "~/utils";
import {
  type 共享投影,
  创建详情查询,
  type 单元格详情,
  构建共享投影,
  生成详情键列表,
  type 详情分组,
  type 详情参数,
  type 详情查询,
} from "./metricDetail";

interface LevelMetric {
  length: number;
  frequency: number;
}

interface TierMetric {
  top?: number;
  duplication?: number;
  levels?: LevelMetric[];
  fingering?: (number | undefined)[];
}

export interface PartialMetric {
  tiers?: TierMetric[];
  duplication?: number;
  key_distribution?: number;
  pair_equivalence?: number;
  fingering?: (number | undefined)[];
  levels?: LevelMetric[];
}

export interface Metric {
  characters_full?: PartialMetric;
  characters_short?: PartialMetric;
  words_full?: PartialMetric;
  words_short?: PartialMetric;
}

const { SheetComponent } = await import("~/components/export/s2react");

// 默认 adaptive 会给每列约 96px 固定宽度，列一多就要横向滚动。
// compact 按「列头文字 / 数值」的实测文本宽度取最小列宽，
// 数值变长时列宽自动跟着变宽，无需手工指定。
// 提为常量，避免每次组件刷新都触发 S2 重新计算布局。
const 表格选项: SheetComponentOptions = {
  hierarchyType: "grid",
  frozen: {
    // 横向滚动时行头（层级列）保持可见
    rowHeader: true,
  },
  style: {
    layoutWidthType: "compact",
    // 主表与对照表左右并排后每张只有半屏宽，最小列宽再收一点
    compactMinWidth: 24,
  },
};

/**
 * 左右并排时两张表要逐列对得上，因此共用同一套主题：
 * 把单元格左右内边距从默认的 8px 收到 5px，列宽整体再窄 6px，文字仍不会被裁。
 */
const 表格主题 = {
  theme: {
    colCell: { cell: { padding: { left: 5, right: 5 } } },
    rowCell: { cell: { padding: { left: 5, right: 5 } } },
    dataCell: { cell: { padding: { left: 5, right: 5 } } },
  },
} as unknown as ThemeCfg;

// S2 默认字号是 12px，详情弹窗沿用同一字号
const 表格字号 = 12;
const 最大列宽字数 = 40;
const 最大显示行数 = 20;
// 说明面板固定 4 行高，内联展开；正文可视区同时缩小同样高度，
// 内容满 200 行时弹窗总高度与位置保持不变，正文也不会被遮住。
const 说明面板高度 = 4 * 表格字号 * 1.6 + 2;
// 定位弹窗时按「正文可视区 + 标题 / 说明按钮 / 内边距」估算整体高度，
// 这个上限对说明收起与展开两种状态都够用，底部单元格也不会越界。
const 估计弹窗高度 = 最大显示行数 * 表格字号 * 1.6 + 140;

/** 每张表固定保留最近 30 次改动前的快照（与程序自身的撤销深度无关）。 */
const 最多快照数 = 30;

/** 网页顶端「说明」按钮展开后的逐条内容，每条单独占一行。 */
const 说明条目 = [
  "离散：按实际编码长度把重码拆到 1 键、2 键、3 键…，「合计」即总体重码；判定口径与引擎的选重标记一致。",
  "「加权」行按字频加权后为各码长的选重率，只作对照；它的明细与「全部」行完全重复，因此不提供弹窗。",
  "「当量」逐层计算：该层级内按字频加权的「每个相邻键对」平均当量；「全部」与「加权」口径相同，数值一致。",
  "「当量」单元格的明细每行四列：字词、编码（该行的两个键）、词频、当量，例如「的、ka、92123018、1.6」。",
  "「手感」里同手 / 大跨 / 小跨 / 干扰 / 错手 / 三连的明细每行三列：字词、编码、词频，例如「的、ka、92123018」；「整列」仍是「键对 + 字词」。",
  `数据变动后，每张表右侧会显示「对照」表，内容是变动前的那张表，最多保留最近 ${最多快照数} 次；用表下方的 ‹ › 翻页，默认是最近一次，表头右侧写着这一次改了什么。对照表只读，点「隐藏」可收起，浏览器会记住。快照按方案存在本机，刷新或关掉浏览器后再打开仍在；只有清除浏览器数据才会清空，打开页面之前做的改动没法追回。`,
  "改动说明会写出具体改了哪个元素，例如「巴（W→J）」「一（新增 A）」；不在汉字集内的字根照「元素」页画成笔画图。带元素位或归并关系的改动只写「有改动」。",
  "左键单击任意数值格、列头，或左侧的层级行头（全部 / 前 300 / 前 500…）都可查看明细；明细在表格显示后于后台准备，点击即弹出。",
  "点「类型」列的行头看到的是该层级包含的全部字词，按字频从高到低排列，每行是「字词 + 制表符 + 字频」。",
  "各指标表从上到下平铺（默认 一字全码 → 多字全码 → 一字简码）；点标题旁的 ↑ / ↓ 可调整顺序，浏览器会记住你的排列。",
  "整列数值全为 0 的列会自动隐藏。",
  "离散明细按「组内选重字词的字频之和」从高到低排列，首选只列出、不计入排序。",
  "不在当前层级（或不同词长）的字词显示为灰色，只供查看；每行最前面是编码列，与字词用制表符分开。",
  "弹窗出现在所点单元格的右侧，网页只显示前 200 行。",
  "点弹窗右上角「复制」可取得完整数据：效率每个字词占一行；「类型」行头为「字词 + 制表符 + 字频」；离散含编码列，各字段用制表符分列；手感各指法标签与「三连」为「字词 + 编码 + 词频」，「当量」再多一列当量，「整列」为「键对 + 字词」；可直接粘贴进 Excel。",
  "复制时不在该层级范围内的字词（网页里显示为灰色的）不会被复制，组内剩下的字词仍用制表符隔开。",
  "网页顶端与弹窗顶端的「说明」按钮，点开后才会展开这些说明。",
];

interface 弹窗位置 {
  left: number;
  top: number;
}

/** 浏览器空闲时才跑后台任务；不支持 requestIdleCallback 时退回宏任务。 */
const 空闲调度 = (回调: () => void): (() => void) => {
  const 全局 = globalThis as typeof globalThis & {
    requestIdleCallback?: (
      cb: () => void,
      opts?: { timeout: number },
    ) => number;
    cancelIdleCallback?: (id: number) => void;
  };
  if (typeof 全局.requestIdleCallback === "function") {
    const id = 全局.requestIdleCallback(回调, { timeout: 1000 });
    return () => 全局.cancelIdleCallback?.(id);
  }
  const id = setTimeout(回调, 0);
  return () => clearTimeout(id);
};

/** 估算正文最长一行占多少个「汉字宽」，ASCII 字符按 0.6 个汉字宽计。 */
const 估算文本宽度 = (文本: string) => {
  let 最长 = 0;
  let 当前 = 0;
  for (const 字符 of 文本) {
    if (字符 === "\n") {
      最长 = Math.max(最长, 当前);
      当前 = 0;
    } else if (字符 === "\t") {
      // 制表符在 pre-wrap 下约占 2.4 个汉字宽，避免宽度估算偏小
      当前 += 2.4;
    } else {
      当前 += 字符.charCodeAt(0) < 128 ? 0.6 : 1;
    }
  }
  return Math.max(最长, 当前);
};

const 计算模态宽度 = (详情: 单元格详情 | null) => {
  if (!详情) return undefined;
  const 字数 = Math.max(12, Math.min(估算文本宽度(详情.正文), 最大列宽字数));
  return Math.max(280, 字数 * 表格字号 + 56);
};

// 默认平铺顺序；方案未配置的类型会自动跳过，新增的类型追加在末尾
const 默认顺序: 部分目标类型[] = [
  "characters_full",
  "words_full",
  "characters_short",
  "words_short",
];
const 读取保存顺序 = (): 部分目标类型[] => {
  const saved = 读指标表顺序();
  return saved.filter(
    (x): x is 部分目标类型 =>
      typeof x === "string" && 默认顺序.some((t) => t === x),
  );
};

interface 分键统计项 {
  count: number;
  weight: number;
}

interface 分键重码结果 {
  tiers: Map<string, Map<number, 分键统计项>>;
  weighted: Map<number, number>;
  lengths: number[];
}

/**
 * 引擎只给出每个层级的「选重」合计，不按码长拆分。
 * 这里用码表的「全码排名 / 简码排名」（正是引擎统计选重用的原始编码候选位置）
 * 判定选重，再按实际编码长度拆到 1 键、2 键、3 键……。
 * 直接复用共享投影，三张表不再各自 map/sort 一遍全表。
 */
const 计算分键重码 = (
  投影: 共享投影,
  type: 部分目标类型,
  tiers: TierMetric[],
  levelLengths: number[],
): 分键重码结果 => {
  const 是单字 = type.includes("character");
  // 投影已按频率降序，过滤后仍保持该顺序（引擎「前 N」的口径）
  const 条目 = 投影.全部条目.filter((x) => x.单字 === 是单字);
  const 总频率 = 条目.reduce((sum, x) => sum + x.频率, 0) || 1;
  const 长度集合 = new Set(levelLengths.filter((x) => x > 0));
  for (const x of 条目) 长度集合.add(x.长);
  const lengths = [...长度集合].sort((a, b) => a - b);

  const 统计 = (切片: (typeof 条目)[number][]) => {
    const result = new Map<number, 分键统计项>();
    for (const item of 切片) {
      if (item.排名 <= 0) continue;
      const 当前 = result.get(item.长) ?? { count: 0, weight: 0 };
      当前.count += 1;
      当前.weight += item.频率;
      result.set(item.长, 当前);
    }
    return result;
  };

  const weighted = new Map<number, number>();
  for (const [length, value] of 统计(条目)) {
    weighted.set(length, value.weight / 总频率);
  }

  const tiersResult = new Map<string, Map<number, 分键统计项>>();
  for (const tier of tiers) {
    const key = tier.top === undefined ? "全部" : `前 ${tier.top}`;
    const 切片 = tier.top === undefined ? 条目 : 条目.slice(0, tier.top);
    tiersResult.set(key, 统计(切片));
  }

  return { tiers: tiersResult, weighted, lengths };
};

/**
 * 各层级的「当量」。引擎只在全局给出一项 pair_equivalence，层级指标里没有，
 * 所以这里按引擎的口径自己算：
 *   当量 = Σ(字频 × 该词各相邻键对的当量) / Σ(字频 × 键对数)
 * 即频率加权的「每个键对」平均当量（不是每个词的总和）。
 * 先用前缀和把全表累加一遍，各层级直接取前缀，避免每个层级重扫。
 */
const 计算分层当量 = (
  投影: 共享投影,
  type: 部分目标类型,
  tiers: TierMetric[],
  当量映射: Map<string, number>,
): Map<string, number> => {
  const 是单字 = type.includes("character");
  const 条目 = 投影.全部条目.filter((x) => x.单字 === 是单字);
  const 累计当量 = new Float64Array(条目.length + 1);
  const 累计键对 = new Float64Array(条目.length + 1);
  for (let i = 0; i < 条目.length; i++) {
    const x = 条目[i]!;
    let 当量 = 0;
    for (let j = 0; j + 1 < x.码.length; j++) {
      当量 += 当量映射.get(x.码.slice(j, j + 2)) ?? 0;
    }
    const 键对 = Math.max(0, x.码.length - 1);
    累计当量[i + 1] = 累计当量[i]! + 当量 * x.频率;
    累计键对[i + 1] = 累计键对[i]! + 键对 * x.频率;
  }
  const 结果 = new Map<string, number>();
  for (const tier of tiers) {
    const key = tier.top === undefined ? "全部" : `前 ${tier.top}`;
    const 到 = Math.min(tier.top ?? 条目.length, 条目.length);
    const 分母 = 累计键对[到]!;
    结果.set(key, 分母 > 0 ? 累计当量[到]! / 分母 : 0);
  }
  return 结果;
};

const 列分隔符 = "\u0001";

interface 列行 {
  type: string;
  subtype: string;
  value?: number;
}

/** 送进 S2 的一格数值：层级（行）× 分组 × 子列（列）。 */
type 单元格行 = {
  tier: string;
  type: string;
  subtype: string;
  value?: number;
};

const 单元格键 = (row: 单元格行) =>
  `${row.tier}${列分隔符}${row.type}${列分隔符}${row.subtype}`;

/** 轻量字符串哈希（FNV-1a）：只用来判断配置有没有变，不需要抗碰撞。 */
const 哈希 = (文本: string) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < 文本.length; i++) {
    h ^= 文本.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
};

/** 一项配置的摘要：标量给出可读值，结构体给指纹（能逐条比的另外留着原结构）。 */
interface 配置项 {
  标签: string;
  值?: string;
  指纹: string;
  /** 结构项原样留着，用于说出「具体改了哪个元素」 */
  结构?: unknown;
  /** 能不能按「键 → 值」逐条比对（元件映射可以，规则之类不行） */
  逐条比?: boolean;
}

/** 只挑和统计结果直接相关的几项，避免把整份配置塞进快照。 */
interface 摘要用配置 {
  encoder?: {
    assembler?: string;
    max_length?: number;
    auto_select_length?: number;
    auto_select_pattern?: string;
    select_keys?: string[];
    rules?: unknown[];
    short_code?: unknown[];
    sources?: unknown;
    conditions?: unknown;
    short_code_list?: unknown[];
  };
  form?: {
    alphabet?: string;
    mapping_type?: number;
    mapping?: unknown;
    mapping_space?: unknown;
    mapping_variables?: unknown;
    mapping_generators?: unknown;
  };
  algebra?: unknown;
  analysis?: unknown;
  data?: unknown;
}

/** 配置之外的资源：首页上传的词典 / 当量 / 键位分布目标，同样会改变统计数值。 */
interface 摘要用资源 {
  词典?: unknown;
  当量?: unknown;
  分布目标?: unknown;
}

const 标量项 = (标签: string, 值: string): 配置项 => ({
  标签,
  值: 值 === "" ? "（空）" : 值,
  指纹: 值,
});

const 结构项 = (标签: string, 结构: unknown, 逐条比 = false): 配置项 => ({
  标签,
  指纹: 哈希(JSON.stringify(结构 ?? null)),
  结构,
  逐条比,
});

/** 「键 → 值」表；只有普通对象才行，数组（拆分规则的选择器之类）不能逐条比。 */
const 是映射表 = (结构: unknown): 结构 is Record<string, unknown> =>
  !!结构 && typeof 结构 === "object" && !Array.isArray(结构);

/**
 * 把一个安排写成「EZ」「W」这样的键位串。
 * 带元素位 / 归并的对象形式认不出具体键位，返回 undefined 由调用方笼统处理。
 */
const 取键串 = (值: unknown): string | undefined => {
  if (值 === null) return "（空）";
  if (typeof 值 === "string") return 值.toUpperCase() || "（空）";
  if (Array.isArray(值) && 值.every((x) => typeof x === "string")) {
    return 值.join("").toUpperCase() || "（空）";
  }
  return undefined;
};

/** 「这次改了什么」里的一段：普通文字，或需要照元素页画出来的字根。 */
type 改动片段 = { 文字: string } | { 字根: string };

/**
 * 逐条比对两份映射，说出具体改了哪一项，例如「巴（W→J）」。
 * 只认得「键位串」形式的安排；带元素位 / 归并的只能笼统说这一项有改动。
 * 太多时只列前几项，免得标题栏挤成一团。
 */
const 描述记录 = (旧: unknown, 新: unknown, 最多 = 5): 改动片段[][] => {
  const 旧表 = (旧 ?? {}) as Record<string, unknown>;
  const 新表 = (新 ?? {}) as Record<string, unknown>;
  const 条: 改动片段[][] = [];
  for (const 键 of new Set([...Object.keys(旧表), ...Object.keys(新表)])) {
    const 前有 = 键 in 旧表;
    const 后有 = 键 in 新表;
    const 前值 = 旧表[键];
    const 后值 = 新表[键];
    // 没变：两边都在且写出来一模一样
    if (前有 && 后有 && JSON.stringify(前值) === JSON.stringify(后值)) continue;
    const 前串 = 前有 ? 取键串(前值) : undefined;
    const 后串 = 后有 ? 取键串(后值) : undefined;
    if (!前有) {
      const 说明 = 后串 ? `（新增 ${后串}）` : "（新增）";
      条.push([{ 字根: 键 }, { 文字: 说明 }]);
    } else if (!后有) {
      const 说明 = 前串 ? `（删除，原 ${前串}）` : "（删除）";
      条.push([{ 字根: 键 }, { 文字: 说明 }]);
    } else if (前串 && 后串) {
      条.push([{ 字根: 键 }, { 文字: `（${前串}→${后串}）` }]);
    } else {
      条.push([{ 字根: 键 }, { 文字: "（有改动）" }]);
    }
  }
  if (条.length > 最多) {
    const 总数 = 条.length;
    return [...条.slice(0, 最多), [{ 文字: `等 ${总数} 项` }]];
  }
  return 条;
};

/** 把配置压成十几项摘要，供快照记录与「这次改了什么」对比。 */
const 取配置摘要 = (配置: 摘要用配置, 资源: 摘要用资源 = {}): 配置项[] => {
  const 编码 = 配置.encoder ?? {};
  const 键盘 = 配置.form ?? {};
  return [
    标量项("组装器", 编码.assembler ?? "默认"),
    标量项("最大码长", String(编码.max_length ?? "-")),
    标量项("顶屏码长", String(编码.auto_select_length ?? "-")),
    标量项("顶屏模式", 编码.auto_select_pattern ?? ""),
    标量项("选择键", (编码.select_keys ?? []).join(" ")),
    结构项("多字词规则", 编码.rules),
    结构项("简码规则", 编码.short_code),
    结构项("优先简码", 编码.short_code_list),
    结构项("取码来源", 编码.sources),
    结构项("取码条件", 编码.conditions),
    标量项("字母表", 键盘.alphabet ?? ""),
    标量项("映射类型", String(键盘.mapping_type ?? "-")),
    结构项("元素映射", 键盘.mapping, true),
    结构项("映射变量", 键盘.mapping_variables),
    结构项("映射生成器", 键盘.mapping_generators),
    结构项("拆分规则", 配置.analysis),
    结构项("拼写运算", 配置.algebra),
    结构项("字库数据", 配置.data),
    结构项("上传词典", 资源.词典),
    结构项("上传当量", 资源.当量),
    结构项("键位分布目标", 资源.分布目标),
  ];
};

/** 对比两份配置摘要，说出这次改了什么；返回若干「条」，条与条之间用「；」连。 */
const 描述改动 = (旧: 配置项[], 新: 配置项[]): 改动片段[][] => {
  const 新表 = new Map(新.map((项) => [项.标签, 项]));
  const 条: 改动片段[][] = [];
  for (const 前 of 旧) {
    const 后 = 新表.get(前.标签);
    if (!后 || 前.指纹 === 后.指纹) continue;
    if (前.值 !== undefined && 后.值 !== undefined) {
      条.push([{ 文字: `${前.标签} ${前.值} → ${后.值}` }]);
      continue;
    }
    // 能逐条比的（元素映射）直接说具体改了哪个元素，否则只说这一项有改动
    const 明细 =
      前.逐条比 && 后.逐条比 && 是映射表(前.结构) && 是映射表(后.结构)
        ? 描述记录(前.结构, 后.结构)
        : [];
    if (明细.length) 条.push(...明细);
    else 条.push([{ 文字: `${前.标签}有改动` }]);
  }
  return 条;
};

/** 纯文本版（用于悬停提示），字根直接写名字。 */
const 段落文本 = (段落: 改动片段[][]) =>
  段落
    .map((条) => 条.map((段) => ("文字" in 段 ? 段.文字 : 段.字根)).join(""))
    .join("；");

/** 当前配置的摘要；只有配置真的变了才重算，作为快照的比对依据。 */
const 配置摘要原子 = atom((get) =>
  取配置摘要(get(配置原子) as unknown as 摘要用配置, {
    词典: get(用户原始词典原子),
    当量: get(用户当量映射原子),
    分布目标: get(用户键位分布目标原子),
  }),
);

/**
 * 配置摘要比不出改动时，直接拿新旧数值说清「哪几格从多少变成了多少」。
 * 这样即使改动的来源没进摘要（例如引擎内部规则），也不会只写「暂无说明」。
 */
const 描述数据差异 = (旧: 单元格行[], 新: 单元格行[], 最多 = 4): 改动片段[][] => {
  const 旧值 = new Map(旧.map((行) => [单元格键(行), 行.value]));
  const 差异: { 幅度: number; 说明: string }[] = [];
  for (const 行 of 新) {
    const 前 = 旧值.get(单元格键(行));
    if (前 === 行.value) continue;
    const 幅度 =
      typeof 前 === "number" && typeof 行.value === "number"
        ? Math.abs(行.value - 前)
        : 1;
    差异.push({
      幅度,
      说明: `${行.tier}·${行.type}·${行.subtype} ${格式化数值(前)}→${格式化数值(行.value)}`,
    });
  }
  差异.sort((a, b) => b.幅度 - a.幅度);
  const 条: 改动片段[][] = 差异.slice(0, 最多).map((x) => [{ 文字: x.说明 }]);
  if (差异.length > 最多) 条.push([{ 文字: `等 ${差异.length} 处` }]);
  return 条;
};

/** 两份表格数值是否完全相同（层级、列、数值都要一致）。 */
const 数据相同 = (a: 单元格行[], b: 单元格行[]) => {
  if (a.length !== b.length) return false;
  const 值 = new Map(a.map((row) => [单元格键(row), row.value]));
  for (const row of b) {
    const key = 单元格键(row);
    if (!值.has(key) || 值.get(key) !== row.value) return false;
  }
  return true;
};

/**
 * 每张表保留最近若干次改动前的数值，以及「它是被哪次改动淘汰的」。
 *
 * 放模块作用域而不是组件状态：改动元素 / 数据 / 拆分页，或调整取码、多字词、
 * 选择、简码规则后，编码结果会重算，三张表的数值跟着变；此时统计页通常是
 * 重新挂载的（用户在别的页面改配置），只在组件内保存的话对照就丢了。
 * 另外每次变动都会写进 localStorage，刷新或关掉浏览器后再打开仍然能看到。
 */
interface 快照项 {
  行: 单元格行[];
  /** 这条快照被哪次改动淘汰；记下时就比好，恢复后照样能显示「改了什么」 */
  改动: 改动片段[][];
}

interface 表格快照 {
  当前: { 行: 单元格行[]; 配置: 配置项[] };
  历史: 快照项[];
}

/** 最多保留最近 30 次改动的快照。 */
const 快照表 = new Map<部分目标类型, 表格快照>();

/** 存盘格式版本：结构变了就加一，旧数据直接丢掉，免得读进半份。 */
const 快照存盘版本 = 1;
const 快照存盘键前缀 = "chai:metricSnapshots:";
/** localStorage 通常只有 5MB；超过这个字符数就往前砍历史，宁可少几页也别写不进去。 */
const 存盘字符上限 = 3_000_000;

/** 存盘里的一格：[层级, 分组, 子列, 数值]。用数组不用对象，三十份快照能省下一半体积。 */
type 存盘格 = [string, string, string, number | undefined];

interface 存盘项 {
  行: 存盘格[];
  改: 改动片段[][];
}

interface 存盘配置项 {
  标签: string;
  值?: string;
  指纹: string;
  逐条比?: boolean;
  结构?: unknown;
}

interface 存盘表 {
  行: 存盘格[];
  配: 存盘配置项[];
  历: 存盘项[];
}

const 压数值 = (行: 单元格行[]): 存盘格[] =>
  行.map(({ tier, type, subtype, value }) => [tier, type, subtype, value]);

const 解数值 = (格: 存盘格[]): 单元格行[] =>
  格.map(([tier, type, subtype, value]) => ({ tier, type, subtype, value }));

/** 只有能逐条比的项才值得留原结构（元素映射），其余只留指纹，省体积。 */
const 压配置 = (配置: 配置项[]): 存盘配置项[] =>
  配置.map((项) => ({
    标签: 项.标签,
    值: 项.值,
    指纹: 项.指纹,
    逐条比: 项.逐条比,
    结构: 项.逐条比 ? 项.结构 : undefined,
  }));

const 解配置 = (项: 存盘配置项[]): 配置项[] =>
  项.map((x) => ({
    标签: x.标签,
    值: x.值,
    指纹: x.指纹,
    逐条比: x.逐条比,
    结构: x.结构,
  }));

/** 快照按方案分开存：不同方案的表结构不一样，混在一起对照就没意义了。 */
const 快照存盘键 = (方案: string) => `${快照存盘键前缀}${方案}`;

const 序列化快照 = (类型: 部分目标类型[], 保留: number) => {
  const 表: Record<string, 存盘表> = {};
  for (const type of 类型) {
    const 记录 = 快照表.get(type);
    if (!记录) continue;
    表[type] = {
      行: 压数值(记录.当前.行),
      配: 压配置(记录.当前.配置),
      历: 记录.历史
        .slice(0, 保留)
        .map((项) => ({ 行: 压数值(项.行), 改: 项.改动 })),
    };
  }
  return 表;
};

/** 写进 localStorage；配额不够就逐步砍掉更早的历史再试。 */
const 写入存盘 = (方案: string) => {
  try {
    const 类型 = [...快照表.keys()];
    const 键 = 快照存盘键(方案);
    if (!类型.length) {
      localStorage.removeItem(键);
      return;
    }
    for (const 保留 of [最多快照数, 15, 8, 3, 0]) {
      const 内容 = JSON.stringify({
        v: 快照存盘版本,
        表: 序列化快照(类型, 保留),
      });
      if (内容.length > 存盘字符上限 && 保留 > 0) continue;
      try {
        localStorage.setItem(键, 内容);
        return;
      } catch {
        // 配额不够，换更小的一份再试
      }
    }
    localStorage.removeItem(键);
  } catch {
    // 隐私模式 / 禁用存储：本次会话内仍能对照，只是关掉页面就没了
  }
};

/** 已经恢复过哪个方案的快照；换方案时清空重读，避免两个方案的数值混在一起。 */
let 已恢复方案: string | null = null;

const 确保已恢复 = (方案: string) => {
  if (已恢复方案 === 方案) return;
  已恢复方案 = 方案;
  快照表.clear();
  try {
    const 原始 = JSON.parse(
      localStorage.getItem(快照存盘键(方案)) ?? "null",
    ) as { v?: number; 表?: Record<string, 存盘表> } | null;
    if (原始?.v !== 快照存盘版本 || !原始.表) return;
    for (const [type, 存] of Object.entries(原始.表)) {
      if (!Array.isArray(存?.行) || !Array.isArray(存?.历)) continue;
      const 当前行 = 解数值(存.行);
      // 历史按「新→旧」排，第 i 项变动后的数值就是第 i-1 项（最旧那份之后是当前）
      const 历史 = 存.历
        .filter((项) => Array.isArray(项?.行) && Array.isArray(项?.改))
        .map((项) => ({ 行: 解数值(项.行), 改动: 项.改 }));
      历史.forEach((项, i) => {
        if (段落文本(项.改动) !== "暂无说明") return;
        const 变动后 = i === 0 ? 当前行 : 历史[i - 1]!.行;
        项.改动 = 描述数据差异(项.行, 变动后);
      });
      快照表.set(type as 部分目标类型, {
        当前: { 行: 当前行, 配置: 解配置(存.配 ?? []) },
        历史,
      });
    }
  } catch {
    // 存盘损坏就当没有，不影响本次会话继续记
  }
};

/**
 * 记下本次数值并返回历史快照（[0] 是最近一次改动前的那份）。
 * 数值与上次一致时保留原历史，避免只在页面间来回切换就把对照弄丢。
 */
const 记录数值 = (
  type: 部分目标类型,
  行: 单元格行[],
  配置: 配置项[],
  方案: string,
): 快照项[] => {
  确保已恢复(方案);
  const 记录 = 快照表.get(type);
  if (!记录) {
    快照表.set(type, { 当前: { 行, 配置 }, 历史: [] });
    写入存盘(方案);
    return [];
  }
  if (记录.当前.行 === 行) return 记录.历史;
  if (数据相同(记录.当前.行, 行)) {
    // 数值没变但配置动了：记下新配置，下次变动的说明才对得上
    const 配置变了 = 记录.当前.配置 !== 配置;
    记录.当前 = { 行, 配置 };
    if (配置变了) 写入存盘(方案);
    return 记录.历史;
  }
  const 改动说明 = 描述改动(记录.当前.配置, 配置);
  记录.历史 = [
    {
      行: 记录.当前.行,
      // 配置摘要比不出就落到数值差异，绝不留下「暂无说明」
      改动: 改动说明.length ? 改动说明 : 描述数据差异(记录.当前.行, 行),
    },
    ...记录.历史,
  ].slice(0, 最多快照数);
  记录.当前 = { 行, 配置 };
  写入存盘(方案);
  return 记录.历史;
};

/** 对照表的显隐状态按目标类型记住，下次打开页面沿用。 */
const 读取对照隐藏 = (): string[] => 读对照隐藏();

/** 主表与对照表共用的数值格式。 */
const 格式化数值 = (value: unknown) => {
  if (typeof value === "number") {
    if (value === 0) return "0";
    if (value < 1) return `${(value * 100).toFixed(2)}%`;
    return Number.isInteger(value) ? value.toString() : value.toFixed(3);
  }
  // 对照表里没有的列（旧数据没有这一项）留空
  return "-";
};

/** 主表与对照表共用同一份表头 / 字段配置，保证两表结构完全一致。 */
const 构建数据配置 = (数据: 单元格行[]): S2DataConfig => ({
  data: 数据,
  fields: {
    rows: ["tier"],
    columns: ["type", "subtype"],
    values: ["value"],
  },
  meta: [
    { field: "value", name: "值", formatter: 格式化数值 },
    { field: "tier", name: "层级" },
    { field: "type", name: "类型" },
    { field: "subtype", name: "子类型" },
  ],
});

/** 整列数值全为 0 时隐藏该列，避免空列白白占宽度。 */
const 过滤全零列 = <T extends 列行>(data: T[]): T[] => {
  const 有非零 = new Set<string>();
  for (const row of data) {
    if (row.value !== 0) 有非零.add(`${row.type}${列分隔符}${row.subtype}`);
  }
  return data.filter((row) =>
    有非零.has(`${row.type}${列分隔符}${row.subtype}`),
  );
};

const preprocess = (
  partialMetric: PartialMetric,
  分键: 分键重码结果,
  分层当量: Map<string, number>,
) => {
  const result: 单元格行[] = [];
  const 加入分键列 = (
    tier: string,
    统计: Map<number, 分键统计项> | Map<number, number>,
    加权: boolean,
  ) => {
    let 合计 = 0;
    // 「合计」放在离散组的最左边，先算完再和其它列一起推入
    const 列: 单元格行[] = [];
    for (const length of 分键.lengths) {
      const 项 = 统计.get(length);
      const value = 加权
        ? ((项 as number | undefined) ?? 0)
        : ((项 as 分键统计项 | undefined)?.count ?? 0);
      合计 += value;
      列.push({ tier, type: "离散", subtype: `${length} 键`, value });
    }
    result.push({ tier, type: "离散", subtype: "合计", value: 合计 }, ...列);
  };

  for (const { top, levels, fingering } of partialMetric.tiers!) {
    const tier = top === undefined ? "全部" : `前 ${top}`;
    for (const { length, frequency: value } of levels!) {
      result.push({ tier, type: "效率", subtype: `${length} 键`, value });
    }
    加入分键列(tier, 分键.tiers.get(tier) ?? new Map(), false);
    // 引擎的层级指标不含当量，这里用同一口径的分层计算结果
    result.push({
      tier,
      type: "手感",
      subtype: "当量",
      value: 分层当量.get(tier),
    });

    if (fingering === undefined) continue;
    for (const [index, value] of fingering!.entries()) {
      if (value === undefined) continue;
      result.push({
        tier,
        type: "手感",
        subtype: 指法标签列表[index]!,
        value,
      });
    }
  }
  for (const { length, frequency: value } of partialMetric.levels!) {
    result.push({ tier: "加权", type: "效率", subtype: `${length} 键`, value });
  }
  const { pair_equivalence } = partialMetric;
  加入分键列("加权", 分键.weighted, true);
  result.push({
    tier: "加权",
    type: "手感",
    subtype: "当量",
    value: pair_equivalence,
  });
  if (partialMetric.fingering === undefined) return result;
  for (const [index, value] of partialMetric.fingering!.entries()) {
    if (value === undefined) continue;
    result.push({
      tier: "加权",
      type: "手感",
      subtype: 指法标签列表[index]!,
      value,
    });
  }
  return result;
};

/** 元素名 → 笔画图，用来把不在汉字集内的字根照「元素」页的样子画出来。 */
type 字根索引 = Map<string, 图形盒子>;

/** 「（上 1 次变动）巴（W→J）」这一串；字根按元素页的样子画出来。 */
function 改动行({
  段落,
  文本,
  字根表,
}: {
  段落: 改动片段[][];
  文本: string;
  字根表: 字根索引;
}) {
  return (
    <div
      title={文本}
      style={{
        flex: 1,
        minWidth: 0,
        overflow: "hidden",
        whiteSpace: "nowrap",
        fontSize: 12,
        lineHeight: 1.6,
        color: "rgba(0, 0, 0, 0.45)",
      }}
    >
      {段落.map((条, i) => (
        <span key={i}>
          {i > 0 ? "；" : null}
          {条.map((段, j) => {
            if ("文字" in 段) return <span key={j}>{段.文字}</span>;
            const 图形 = 字根表.get(段.字根);
            // 笔画、拼音元素、自定义元素本就能当文字显示；只有私用区字根需要画
            if (!图形) return <span key={j}>{段.字根}</span>;
            return (
              <span
                key={j}
                style={{
                  display: "inline-flex",
                  width: "1em",
                  height: "1em",
                  verticalAlign: "-0.16em",
                  margin: "0 0.06em",
                }}
              >
                <StrokesView glyph={图形} />
              </span>
            );
          })}
        </span>
      ))}
    </div>
  );
}

function SingleMetricTable({
  type,
  partialMetric,
  投影,
  对照行,
  页码,
  快照数,
  on翻页,
  on联合隐藏,
  on联合翻页,
  上报数据,
}: {
  type: 部分目标类型;
  partialMetric: PartialMetric;
  投影: 共享投影;
  /** 当前翻到的那份历史数值；没有历史时为 null */
  对照行: 单元格行[] | null;
  /** 当前页码（0 = 最近一次改动）与总页数 */
  页码: number;
  快照数: number;
  on翻页: (方向: -1 | 1) => void;
  on联合隐藏: () => void;
  on联合翻页: (方向: -1 | 1) => void;
  上报数据: (type: 部分目标类型, 行: 单元格行[]) => void;
}) {
  const 分键 = useMemo(
    () =>
      计算分键重码(
        投影,
        type,
        partialMetric.tiers ?? [],
        (partialMetric.levels ?? []).map((x) => x.length),
      ),
    [投影, type, partialMetric],
  );
  const 当量映射 = useAtomValue(当量映射原子) as Map<string, number>;
  const 分层当量 = useMemo(
    () => 计算分层当量(投影, type, partialMetric.tiers ?? [], 当量映射),
    [投影, type, partialMetric, 当量映射],
  );
  const data = useMemo(
    () => preprocess(partialMetric, 分键, 分层当量),
    [partialMetric, 分键, 分层当量],
  );
  // 整列全为 0 的列不送进 S2，也不参与后台详情预计算
  const 可见数据 = useMemo(() => 过滤全零列(data), [data]);
  const 可见子列 = useMemo<Record<详情分组, string[]>>(() => {
    const 分组: Record<详情分组, string[]> = { 效率: [], 离散: [], 手感: [] };
    const 已见 = new Set<string>();
    for (const row of 可见数据) {
      const group = row.type as 详情分组;
      if (!(group in 分组)) continue;
      const key = `${group}${列分隔符}${row.subtype}`;
      if (已见.has(key)) continue;
      已见.add(key);
      分组[group].push(row.subtype);
    }
    for (const group of Object.keys(分组) as 详情分组[]) {
      分组[group].push("整组");
    }
    return 分组;
  }, [可见数据]);
  const dataCfg = useMemo(() => 构建数据配置(可见数据), [可见数据]);
  const options = useMemo<SheetComponentOptions>(
    () => ({
      ...表格选项,
      // 数据行数 + 三层列头，每格约 30px，留一点余量
      height: ((partialMetric.tiers?.length ?? 0) + 1 + 3) * 30 + 20,
    }),
    [partialMetric],
  );

  // 把本次数值交给父层：父层据此判断「数据有没有变」，并把变化前的那份留作对照。
  // 用 layout effect 在首帧绘制前上报，避免先按整屏宽度画一遍再缩成两栏
  useLayoutEffect(() => {
    上报数据(type, 可见数据);
  }, [type, 可见数据, 上报数据]);

  /**
   * 对照表以当前表的行 / 列为骨架，只把数值换成旧的那一份，
   * 这样两张表逐行逐列对齐；旧数据里没有的格子显示「-」。
   */
  const 对照配置 = useMemo(() => {
    if (!对照行) return null;
    const 旧值 = new Map(对照行.map((row) => [单元格键(row), row.value]));
    return 构建数据配置(
      可见数据.map((row) => ({ ...row, value: 旧值.get(单元格键(row)) })),
    );
  }, [对照行, 可见数据]);

  // 详情数据与表格渲染解耦：表格先画出来，索引与正文都在空闲时后台备好
  const 详情参数 = useMemo<详情参数>(
    () => ({
      type,
      tiers: partialMetric.tiers ?? [],
      lengths: 分键.lengths,
      投影,
      可见子列,
      当量映射,
    }),
    [type, partialMetric, 分键, 投影, 可见子列, 当量映射],
  );
  const 查询缓存 = useRef<详情查询 | null>(null);
  const 表格实例 = useRef<SpreadSheet | undefined>(undefined);
  // 两张表的实例都要用 state 持有：S2 是异步 render 完才拿到实例的，
  // 而 @antv/s2-react 的 ref 只做 `ref.current = instance`（callback ref 不会被调用），
  // 也不会触发重渲染。只有走 onMounted 写 state，联动 effect 才会在两表都就绪后重跑。
  const [主表实例, set主表实例] = useState<SpreadSheet | undefined>(undefined);
  const [对照表实例, set对照表实例] = useState<SpreadSheet | undefined>(
    undefined,
  );
  const 代数 = useRef(0);
  const [详情, set详情] = useState<单元格详情 | null>(null);
  const [弹窗位置, set弹窗位置] = useState<弹窗位置>({ left: 0, top: 0 });
  const [复制状态, set复制状态] = useState<"idle" | "ok" | "fail">("idle");
  // 弹窗顶端的说明默认收起，只有点「说明」按钮才展开
  const [说明展开, set说明展开] = useState(false);
  const 复制计时 = useRef<number | undefined>(undefined);

  /** 弹窗左上角贴着被点击单元格的右边界；右边放不下时退到左边或贴边。 */
  const 计算弹窗位置 = useCallback(
    (info: TargetCellInfo, 用面板坐标: boolean, 宽度: number): 弹窗位置 => {
      const 事件 = info.event as unknown as
        | { clientX?: number; clientY?: number }
        | undefined;
      let 单元格左 = 事件?.clientX ?? 0;
      let 单元格右 = 单元格左 + 16;
      let 单元格上 = 事件?.clientY ?? 0;
      const s2 = 表格实例.current;
      const rect = s2?.getCanvasElement().getBoundingClientRect();
      const panel = s2?.facet.panelBBox;
      if (用面板坐标 && rect && panel) {
        const m = info.viewMeta as ViewMeta;
        if (Number.isFinite(m?.x) && Number.isFinite(m?.width)) {
          单元格左 = rect.left + panel.x + m.x;
          单元格右 = 单元格左 + m.width;
          单元格上 = rect.top + panel.y + m.y;
        }
      }
      const 间隙 = 8;
      let left = 单元格右 + 间隙;
      if (left + 宽度 + 间隙 > window.innerWidth) {
        const 备选 = 单元格左 - 宽度 - 间隙;
        left =
          备选 >= 间隙 ? 备选 : Math.max(间隙, window.innerWidth - 宽度 - 间隙);
      }
      const top = Math.max(
        间隙,
        Math.min(单元格上, window.innerHeight - 估计弹窗高度 - 间隙),
      );
      return { left, top };
    },
    [],
  );

  /**
   * 主表与对照表结构一致，横向列多时各自出滚动条；把两边的横向位置绑在一起，
   * 滚一张另一张跟着走，纵向各自独立。skipScrollEvent 防止来回触发成环。
   */
  useEffect(() => {
    const 主 = 主表实例;
    const 附 = 对照表实例;
    if (!主 || !附 || !对照配置) return;
    let 同步中 = false;
    const 绑定 = (来源: SpreadSheet, 目标: SpreadSheet) => (位置: CellScrollPosition) => {
      if (同步中) return;
      同步中 = true;
      目标.interaction.scrollTo({
        offsetX: { value: 位置.scrollX },
        rowHeaderOffsetX: { value: 位置.rowHeaderScrollX },
        skipScrollEvent: true,
      });
      同步中 = false;
    };
    const 主到附 = 绑定(主, 附);
    const 附到主 = 绑定(附, 主);
    主.on(S2Event.GLOBAL_SCROLL, 主到附);
    附.on(S2Event.GLOBAL_SCROLL, 附到主);
    return () => {
      主.off(S2Event.GLOBAL_SCROLL, 主到附);
      附.off(S2Event.GLOBAL_SCROLL, 附到主);
    };
  }, [主表实例, 对照表实例, 对照配置]);

  const 取得查询 = useCallback(() => {
    if (!查询缓存.current) 查询缓存.current = 创建详情查询(详情参数);
    return 查询缓存.current;
  }, [详情参数]);

  useEffect(() => {
    const 本次代数 = ++代数.current;
    查询缓存.current = null;
    let 已取消 = false;
    let 取消空闲: (() => void) | null = null;
    const 未过期 = () => !已取消 && 本次代数 === 代数.current;
    const 排空闲 = (任务: () => void) => {
      取消空闲 = 空闲调度(() => {
        if (未过期()) 任务();
      });
    };
    // 先让表格绘制出来，再开始准备详情数据
    排空闲(() => {
      const 查询 = 创建详情查询(详情参数);
      查询缓存.current = 查询;
      const 键列表 = 生成详情键列表(详情参数);
      let 位置 = 0;
      const 分片 = () => {
        if (!未过期()) return;
        // 每片最多占用 5ms；同一「层级 × 分组」只算一次，其余键直接命中缓存
        const 截止 = performance.now() + 5;
        while (位置 < 键列表.length && performance.now() < 截止) {
          查询.取键(键列表[位置]!);
          位置 += 1;
        }
        if (位置 < 键列表.length) 排空闲(分片);
      };
      排空闲(分片);
    });
    return () => {
      已取消 = true;
      取消空闲?.();
    };
  }, [详情参数]);

  const 打开详情 = useCallback(
    (
      tier: string,
      group: string,
      subtype: string,
      info?: TargetCellInfo,
      用面板坐标 = true,
    ) => {
      表格实例.current?.hideTooltip();
      const d = 取得查询().取(tier, group, subtype);
      if (info) {
        set弹窗位置(计算弹窗位置(info, 用面板坐标, 计算模态宽度(d) ?? 520));
      }
      set详情(d);
      set复制状态("idle");
      // 换单元格时收起说明，避免上一个格子的说明残留
      set说明展开(false);
    },
    [取得查询, 计算弹窗位置],
  );

  const 处理数据格点击 = useCallback(
    (info: TargetCellInfo) => {
      const meta = info.viewMeta as ViewMeta;
      const query = meta?.query;
      if (!query) return;
      const tier = query.tier as string | undefined;
      const group = query.type as string | undefined;
      const subtype = query.subtype as string | undefined;
      if (!tier || !group || !subtype) return;
      // 「加权」行的明细就是全表数据，与「全部」行完全重复，不再弹窗
      if (tier === "加权") return;
      打开详情(tier, group, subtype, info, true);
    },
    [打开详情],
  );

  const 处理列头点击 = useCallback(
    (info: TargetCellInfo) => {
      const node = info.viewMeta as Node;
      const query = node?.query;
      if (!query) return;
      const group = query.type as string | undefined;
      if (!group) return;
      const subtype = (query.subtype as string | undefined) ?? "整组";
      打开详情("全部", group, subtype, info, false);
    },
    [打开详情],
  );

  /**
   * 「类型」列的行头就是「全部 / 前 300 / 前 500 / 加权」这些层级。
   * 点它展开该层级包含的全部字词，每行「字词 + 制表符 + 字频」；
   * 这份数据只服务行头，与「效率」列的明细互不影响。
   */
  const 处理行头点击 = useCallback(
    (info: TargetCellInfo) => {
      const node = info.viewMeta as Node;
      const tier = node?.query?.tier as string | undefined;
      if (!tier) return;
      // 「加权」行与「全部」行的字词列表相同，不重复提供弹窗
      if (tier === "加权") return;
      打开详情(tier, "类型", "字频", info, true);
    },
    [打开详情],
  );

  const 关闭详情 = useCallback(() => set详情(null), []);
  /** 复制完整数据；只有用户主动点击时才生成，不占用表格加载与后台预计算。 */
  const 处理复制 = useCallback(async () => {
    const 文本 = 详情?.复制() ?? "";
    try {
      await navigator.clipboard.writeText(文本);
      set复制状态("ok");
    } catch {
      set复制状态("fail");
    }
    clearTimeout(复制计时.current);
    复制计时.current = window.setTimeout(() => set复制状态("idle"), 1600);
  }, [详情]);
  // 关闭瞬间详情被置空，若直接用 null 计算宽度会先撑回默认 520px 再消失。
  // 保留最后一次详情，配合无动画配置，弹窗「直接关闭」且尺寸不跳变。
  const 上次详情 = useRef<单元格详情 | null>(null);
  if (详情) 上次详情.current = 详情;
  const 显示详情 = 详情 ?? 上次详情.current;
  const 模态宽度 = 计算模态宽度(显示详情);

  return (
    <>
      <Flex gap={12} align="flex-start">
        <div style={{ flex: 1, minWidth: 0 }}>
          <SheetComponent
            ref={表格实例}
            adaptive
            dataCfg={dataCfg}
            options={options}
            themeCfg={表格主题}
            onMounted={(s) => {
              表格实例.current = s;
              set主表实例(s);
            }}
            onDataCellClick={处理数据格点击}
            onColCellClick={处理列头点击}
            onRowCellClick={处理行头点击}
          />
        </div>
        {/* 对照表只读：不带任何点击回调，不弹明细 */}
        {对照配置 && (
          <div style={{ flex: 1, minWidth: 0 }}>
            <SheetComponent
              adaptive
              dataCfg={对照配置}
              options={options}
              themeCfg={表格主题}
              onMounted={set对照表实例}
            />
            {/* 页码 0 是最近一次改动，越往后越早 */}
            {快照数 > 1 && (
              <Flex align="center" justify="flex-end" gap={2}>
                {/* 双箭头＝三张表一起翻；单箭头＝只翻这一张 */}
                <Typography.Text
                  type="secondary"
                  style={{ fontSize: 12, marginRight: 4 }}
                >
                  联合翻页
                </Typography.Text>
                <Button
                  type="text"
                  size="small"
                  icon={<DoubleLeftOutlined />}
                  title="联合翻页：较新一次"
                  aria-label="联合翻页较新一次"
                  onClick={() => on联合翻页(-1)}
                />
                <Button
                  type="text"
                  size="small"
                  icon={<DoubleRightOutlined />}
                  title="联合翻页：较早一次"
                  aria-label="联合翻页较早一次"
                  onClick={() => on联合翻页(1)}
                />
                <span style={{ width: 8 }} />
                <Button
                  type="text"
                  size="small"
                  icon={<ArrowLeftOutlined />}
                  title="较新一次"
                  aria-label="较新一次"
                  disabled={页码 === 0}
                  onClick={() => on翻页(-1)}
                />
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  第 {页码 + 1} / {快照数} 次
                </Typography.Text>
                <Button
                  type="text"
                  size="small"
                  icon={<ArrowRightOutlined />}
                  title="较早一次"
                  aria-label="较早一次"
                  disabled={页码 >= 快照数 - 1}
                  onClick={() => on翻页(1)}
                />
              </Flex>
            )}
          </div>
        )}
      </Flex>
      <Modal
        open={详情 !== null}
        onCancel={关闭详情}
        footer={null}
        closable={false}
        maskClosable
        // 空动画名让 rc-motion 直接跳过 enter / leave，关闭时不再缩放淡出
        transitionName=""
        maskTransitionName=""
        destroyOnHidden
        width={模态宽度}
        // 不用默认居中，改为 fixed 到被点击单元格的右边
        style={{
          position: "fixed",
          left: 弹窗位置.left,
          top: 弹窗位置.top,
          margin: 0,
          fontSize: 表格字号,
        }}
        title={
          <Flex align="center" justify="space-between" gap={12}>
            <span
              style={{
                flex: 1,
                minWidth: 0,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                fontSize: 表格字号,
                fontWeight: 600,
              }}
            >
              {显示详情?.标题}
            </span>
            <Flex align="center" gap={4} style={{ flexShrink: 0 }}>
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
              <Button
                type="text"
                size="small"
                icon={<CloseOutlined />}
                aria-label="关闭详情"
                onClick={关闭详情}
              />
            </Flex>
          </Flex>
        }
        styles={{ body: { paddingTop: 8, fontSize: 表格字号 } }}
      >
        <div style={{ marginBottom: 2 }}>
          <Button
            type="link"
            size="small"
            aria-label="说明"
            aria-expanded={说明展开}
            onClick={() => set说明展开((v) => !v)}
            style={{
              padding: 0,
              height: "auto",
              fontSize: 表格字号,
              lineHeight: 1.6,
            }}
          >
            说明
          </Button>
          {说明展开 && (
            // 固定 4 行高的内联面板；正文可视区同时缩小，弹窗总高度不变
            <div
              style={{
                marginTop: 2,
                padding: "2px 8px",
                border: "1px solid rgba(0,0,0,0.06)",
                borderRadius: 4,
                background: "rgba(0,0,0,0.02)",
                color: "#00000073",
                fontSize: 表格字号,
                lineHeight: 1.6,
                height: 说明面板高度,
                boxSizing: "border-box",
                overflowY: "auto",
              }}
            >
              {(显示详情?.副标题 ?? "")
                .split(" · ")
                .filter(Boolean)
                .map((条目, i) => (
                  <div key={i}>· {条目}</div>
                ))}
            </div>
          )}
        </div>
        <div
          style={{
            whiteSpace: "pre-wrap",
            // 编码列与字词之间的制表符按固定制表位对齐
            tabSize: 8,
            overflowWrap: "anywhere",
            fontSize: 表格字号,
            lineHeight: 1.6,
            maxHeight:
              最大显示行数 * 表格字号 * 1.6 - (说明展开 ? 说明面板高度 : 0),
            overflowY: "auto",
            maxWidth: 最大列宽字数 * 表格字号,
          }}
        >
          {显示详情?.行.map((行, i) => (
            <div key={i}>
              {行.map((片段, j) => (
                <span key={j} style={片段.灰色 ? { color: "#999" } : undefined}>
                  {片段.文本}
                </span>
              ))}
            </div>
          ))}
        </div>
      </Modal>
    </>
  );
}

export default function MetricTable() {
  const types = useAtomValue(默认目标类型原子);
  // 两张表共用的数据源只在父层订阅一次，避免每个子组件重复订阅 atom
  const [_, evaluateResult] = useAtomValueUnwrapped(如编码结果原子);
  const combined: 联合条目[] = useAtomValueUnwrapped(联合结果原子);
  const [保存顺序, set保存顺序] = useState<部分目标类型[]>(读取保存顺序);
  const [已挂载数, set已挂载数] = useState(1);
  // 网页顶端的说明默认收起，点「说明」按钮后才展开
  const [网页说明展开, set网页说明展开] = useState(false);
  // 每张表最近 30 次改动前的快照（会存进 localStorage）
  const [对照表, set对照表] = useState<Partial<Record<部分目标类型, 快照项[]>>>(
    {},
  );
  const [对照页码, set对照页码] = useState<
    Partial<Record<部分目标类型, number>>
  >({});
  const [对照隐藏, set对照隐藏] = useState<string[]>(读取对照隐藏);
  const 配置摘要 = useAtomValue(配置摘要原子);
  // 改动说明里出现的字根要照「元素」页画出来，先把「名称 → 笔画图」建好
  const 私用区图 = useAtomValue(如私用区图形原子);
  const 字根表 = useMemo(() => {
    const 索引: 字根索引 = new Map();
    if (私用区图.ok) {
      for (const [字符对象, 盒子] of 私用区图.value) {
        索引.set(字符对象.获取名称(), 盒子);
      }
    }
    return 索引;
  }, [私用区图]);

  /**
   * 表算完数值后上报：和上一次记下的比，不同就把旧的那份存进历史。
   * 只在内容真的变了才更新状态，避免同一份数据反复触发父层重渲染。
   */
  const 上报数据 = useCallback(
    (type: 部分目标类型, 行: 单元格行[]) => {
      const 历史 = 记录数值(type, 行, 配置摘要, getCurrentId());
      set对照表((prev) =>
        prev[type] === 历史 ? prev : { ...prev, [type]: 历史 },
      );
      // 数据一变就回到最近一次改动
      set对照页码((prev) => (prev[type] === 0 ? prev : { ...prev, [type]: 0 }));
    },
    [配置摘要],
  );

  const 翻页 = (type: 部分目标类型, 方向: -1 | 1) => {
    const 总数 = 对照表[type]?.length ?? 0;
    if (总数 < 2) return;
    // 历史变短后旧页码可能越界，先夹回有效范围
    const 当前 = Math.min(对照页码[type] ?? 0, 总数 - 1);
    const 目标 = Math.min(Math.max(当前 + 方向, 0), 总数 - 1);
    if (目标 === 当前) return;
    set对照页码((prev) => ({ ...prev, [type]: 目标 }));
  };

  const 切换对照 = (type: 部分目标类型) => {
    const next = 对照隐藏.includes(type)
      ? 对照隐藏.filter((x) => x !== type)
      : [...对照隐藏, type];
    set对照隐藏(next);
    写对照隐藏(next);
  };

  /** 一键把三张表（当前顺序里的全部类型）的对照一起收起。 */
  const 联合隐藏 = () => {
    const next: string[] = [...new Set([...对照隐藏, ...顺序])];
    set对照隐藏(next);
    写对照隐藏(next);
  };

  /**
   * 一键把三张表翻到同一方向的那一份历史。
   * 每张表的快照数可能不同，各自夹回自己的有效范围；少于两份的不动。
   */
  const 联合翻页 = (方向: -1 | 1) => {
    set对照页码((prev) => {
      const next = { ...prev };
      for (const type of 顺序) {
        const 总数 = 对照表[type]?.length ?? 0;
        if (总数 < 2) continue;
        const 当前 = Math.min(prev[type] ?? 0, 总数 - 1);
        const 目标 = Math.min(Math.max(当前 + 方向, 0), 总数 - 1);
        if (目标 !== 当前) next[type] = 目标;
      }
      return next;
    });
  };

  // 用户排过的顺序优先，方案里新增的类型按默认位置补在后面
  const 顺序 = useMemo(() => {
    const saved = 保存顺序.filter((x) => types.includes(x));
    const rest = 默认顺序.filter(
      (x) => types.includes(x) && !saved.includes(x),
    );
    return [...saved, ...rest];
  }, [types, 保存顺序]);

  // 全码 / 简码各投影一次，三张表共享，不再各自遍历全表拼词、建组、排序
  const 投影表 = useMemo(
    () => ({
      full: types.some((t) => t.includes("full"))
        ? 构建共享投影(combined, true)
        : null,
      short: types.some((t) => t.includes("short"))
        ? 构建共享投影(combined, false)
        : null,
    }),
    [combined, types],
  );

  // 三张表错峰挂载：首屏只画第一张，其余在浏览器空闲时依次补上，
  // 避免同一帧里三次 S2 全量布局；占位骨架保持页面高度不跳动
  useEffect(() => {
    if (已挂载数 >= 顺序.length) return;
    return 空闲调度(() => set已挂载数((n) => Math.min(n + 1, 顺序.length)));
  }, [已挂载数, 顺序.length]);

  const 移动 = (index: number, 方向: -1 | 1) => {
    const target = index + 方向;
    if (target < 0 || target >= 顺序.length) return;
    const next = [...顺序];
    [next[index], next[target]] = [next[target]!, next[index]!];
    set保存顺序(next);
    写指标表顺序(next);
  };

  // 整页还没有任何对照时，在首张表标题旁说明右侧为什么是空的
  const 有过对照 = 顺序.some((t) => (对照表[t]?.length ?? 0) > 0);

  return (
    <>
      <div style={{ marginBottom: 网页说明展开 ? 8 : 0 }}>
        <Button
          type="link"
          size="small"
          aria-label="页面说明"
          aria-expanded={网页说明展开}
          onClick={() => set网页说明展开((v) => !v)}
          style={{ padding: 0, height: "auto" }}
        >
          说明
        </Button>
        {网页说明展开 && (
          <div
            style={{
              marginTop: 4,
              padding: "8px 12px",
              border: "1px solid rgba(0,0,0,0.06)",
              borderRadius: 6,
              background: "rgba(0,0,0,0.02)",
              color: "#00000073",
              fontSize: 12,
              lineHeight: 1.9,
            }}
          >
            {说明条目.map((条目, i) => (
              <div key={i}>· {条目}</div>
            ))}
          </div>
        )}
      </div>
      {顺序.map((type, index) => {
        const 投影 = type.includes("full") ? 投影表.full : 投影表.short;
        const 名称 = 部分目标类型名称映射[type];
        const 已挂载 = index < 已挂载数 && !!投影;
        const 历史 = 对照表[type] ?? [];
        // 页码 0 是最近一次改动；历史变短时夹回有效范围
        const 页 = Math.min(对照页码[type] ?? 0, Math.max(历史.length - 1, 0));
        const 当前页 = 历史[页];
        // 表还没挂上来、没有历史或用户点过隐藏时不摆对照
        const 显示对照 = 已挂载 && !!当前页 && !对照隐藏.includes(type);
        // 这一页是被哪次改动淘汰的，记快照时就比好了
        const 对照段落 = 当前页?.改动 ?? [];
        const 对照说明 = 段落文本(对照段落);
        return (
          <div key={type} className="mt-3">
            <Flex align="center" gap={12}>
              <Flex align="center" gap={8} style={{ flex: 1, minWidth: 0 }}>
                <Typography.Text strong>{名称}</Typography.Text>
                <Button
                  type="text"
                  size="small"
                  icon={<ArrowUpOutlined />}
                  title="上移"
                  aria-label={`上移${名称}`}
                  disabled={index === 0}
                  onClick={() => 移动(index, -1)}
                />
                <Button
                  type="text"
                  size="small"
                  icon={<ArrowDownOutlined />}
                  title="下移"
                  aria-label={`下移${名称}`}
                  disabled={index === 顺序.length - 1}
                  onClick={() => 移动(index, 1)}
                />
                {已挂载 && 历史.length > 0 && !显示对照 && (
                  <Button
                    type="link"
                    size="small"
                    aria-label={`显示${名称}对照`}
                    onClick={() => 切换对照(type)}
                  >
                    显示对照
                  </Button>
                )}
                {已挂载 && index === 0 && !有过对照 && (
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    改动配置后，右侧会出现上一次的表作对照
                  </Typography.Text>
                )}
              </Flex>
              {/* 标题与右侧对照表同宽，两张表的行才对得齐 */}
              {显示对照 && (
                <Flex align="center" gap={8} style={{ flex: 1, minWidth: 0 }}>
                  <Typography.Text
                    type="secondary"
                    style={{ fontSize: 12, flexShrink: 0 }}
                  >
                    {`对照（上${页 + 1}次变动）`}
                  </Typography.Text>
                  {/* 这次改动改了什么，长文本省略，悬停看全文 */}
                  <改动行 段落={对照段落} 文本={对照说明} 字根表={字根表} />
                  <Button
                    type="link"
                    size="small"
                    style={{ flexShrink: 0 }}
                    aria-label="联合隐藏三张对照表"
                    onClick={联合隐藏}
                  >
                    联合隐藏
                  </Button>
                  <Button
                    type="link"
                    size="small"
                    style={{ flexShrink: 0 }}
                    aria-label={`隐藏${名称}对照`}
                    onClick={() => 切换对照(type)}
                  >
                    隐藏
                  </Button>
                </Flex>
              )}
            </Flex>
            {已挂载 ? (
              <SingleMetricTable
                type={type}
                partialMetric={evaluateResult[type]!}
                投影={投影}
                对照行={显示对照 ? 当前页!.行 : null}
                页码={页}
                快照数={历史.length}
                on翻页={(方向) => 翻页(type, 方向)}
                on联合隐藏={联合隐藏}
                on联合翻页={联合翻页}
                上报数据={上报数据}
              />
            ) : (
              <div style={{ height: 370 }}>
                <Skeleton active paragraph={{ rows: 8 }} />
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}
