/**
 * 统计指标表的「对照」快照。
 *
 * 每次方案的数值变了，就把变动前的那张表记一份，最多保留最近 30 次；
 * 统计页在变动后并排显示「变动前」的那张表，并说明这次改了什么。
 *
 * 放模块作用域而不是组件状态：用户通常是在别的页面改配置，统计页是
 * 重新挂载的，只在组件内保存的话对照就丢了。每次变动同时写进 localStorage，
 * 刷新或关掉浏览器后再打开仍然能看到。
 *
 * 移植自手搓优化界面版（chai-system-dev），改动说明里的字根不再画笔画图，
 * 直接写名字；存储只用 localStorage。
 */
import type { 部分目标类型 } from "hanzi-chai";

export interface 配置项 {
  标签: string;
  值?: string;
  指纹: string;
  逐条比?: boolean;
  结构?: unknown;
}

/** 一份快照：变动前的数值，以及「它是被哪次改动淘汰的」。 */
export interface 指标快照 {
  /** 键：`层级|分组|子列`；值：该格的数值，null 表示当时没有这一格 */
  数值: Record<string, number | null>;
  /** 这次改了什么，若干条 */
  改动: string[];
}

interface 表格快照 {
  当前: { 数值: Record<string, number | null>; 配置: 配置项[] };
  历史: 指标快照[];
}

/** 配置之外、同样会改变统计数值的资源：首页上传的词典 / 当量 / 键位分布目标。 */
interface 摘要用资源 {
  词典?: unknown;
  当量?: unknown;
  分布目标?: unknown;
}

export const 最多快照数 = 30;
const 存盘版本 = 1;
const 存盘键前缀 = "chai:metricSnapshots:";
/** localStorage 通常只有 5MB；超过这个字符数就往前砍历史，宁可少几页也别写不进去。 */
const 存盘字符上限 = 3_000_000;

const 哈希 = (文本: string) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < 文本.length; i++) {
    h ^= 文本.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
};

/** Map / Set 的 JSON.stringify 是空的，先转成数组再比。 */
const 可比 = (值: unknown): unknown =>
  值 instanceof Map
    ? [...值.entries()]
    : 值 instanceof Set
      ? [...值.values()]
      : 值;

const 标量项 = (标签: string, 值: string): 配置项 => ({
  标签,
  值: 值 === "" ? "（空）" : 值,
  指纹: 值,
});

const 结构项 = (标签: string, 结构: unknown, 逐条比 = false): 配置项 => ({
  标签,
  指纹: 哈希(JSON.stringify(可比(结构)) ?? "null"),
  结构,
  逐条比,
});

/** 把配置压成十几项摘要，供快照记录与「这次改了什么」对比。 */
export const 取配置摘要 = (配置: unknown, 资源: 摘要用资源 = {}): 配置项[] => {
  const 方案 = (配置 ?? {}) as Record<string, any>;
  const 编码 = (方案.encoder ?? {}) as Record<string, any>;
  const 键盘 = (方案.form ?? {}) as Record<string, any>;
  return [
    标量项("组装器", String(编码.assembler ?? "默认")),
    标量项("最大码长", String(编码.max_length ?? "-")),
    标量项("顶屏码长", String(编码.auto_select_length ?? "-")),
    标量项("顶屏模式", String(编码.auto_select_pattern ?? "")),
    标量项("选择键", (编码.select_keys ?? []).join(" ")),
    结构项("多字词规则", 编码.rules),
    结构项("简码规则", 编码.short_code),
    结构项("优先简码", 编码.short_code_list),
    结构项("取码来源", 编码.sources),
    结构项("取码条件", 编码.conditions),
    标量项("字母表", String(键盘.alphabet ?? "")),
    标量项("映射类型", String(键盘.mapping_type ?? "-")),
    结构项("元素映射", 键盘.mapping, true),
    结构项("映射变量", 键盘.mapping_variables),
    结构项("映射生成器", 键盘.mapping_generators),
    结构项("拆分规则", 方案.analysis),
    结构项("拼写运算", 方案.algebra),
    结构项("字库数据", 方案.data),
    结构项("上传词典", 资源.词典),
    结构项("上传当量", 资源.当量),
    结构项("键位分布目标", 资源.分布目标),
  ];
};

/** 把一个安排写成「EZ」「W」这样的键位串；认不出具体键位时返回 undefined。 */
const 取键串 = (值: unknown): string | undefined => {
  if (值 === null) return "（空）";
  if (typeof 值 === "string") return 值.toUpperCase() || "（空）";
  if (Array.isArray(值) && 值.every((x) => typeof x === "string")) {
    return 值.join("").toUpperCase() || "（空）";
  }
  return undefined;
};

/**
 * 逐条比对两份映射，说出具体改了哪一项，例如「巴（W→J）」。
 * 太多时只列前几项，免得说明挤成一团。
 */
const 描述映射 = (旧: unknown, 新: unknown, 最多 = 5): string[] => {
  const 旧表 = (旧 ?? {}) as Record<string, unknown>;
  const 新表 = (新 ?? {}) as Record<string, unknown>;
  const 条: string[] = [];
  for (const 键 of new Set([...Object.keys(旧表), ...Object.keys(新表)])) {
    const 前有 = 键 in 旧表;
    const 后有 = 键 in 新表;
    if (
      前有 &&
      后有 &&
      JSON.stringify(可比(旧表[键])) === JSON.stringify(可比(新表[键]))
    )
      continue;
    const 前串 = 前有 ? 取键串(旧表[键]) : undefined;
    const 后串 = 后有 ? 取键串(新表[键]) : undefined;
    if (!前有) 条.push(`${键}（新增 ${后串 ?? ""}）`);
    else if (!后有) 条.push(`${键}（删除${前串 ? `，原 ${前串}` : ""}）`);
    else if (前串 && 后串) 条.push(`${键}（${前串}→${后串}）`);
    else 条.push(`${键}（有改动）`);
  }
  if (条.length > 最多) 条.splice(最多, 条.length, `等 ${条.length} 项`);
  return 条;
};

/** 对比两份配置摘要，说出这次改了什么。 */
export const 描述改动 = (旧: 配置项[], 新: 配置项[]): string[] => {
  const 新表 = new Map(新.map((项) => [项.标签, 项]));
  const 条: string[] = [];
  for (const 前 of 旧) {
    const 后 = 新表.get(前.标签);
    if (!后 || 前.指纹 === 后.指纹) continue;
    if (前.值 !== undefined && 后.值 !== undefined) {
      条.push(`${前.标签} ${前.值} → ${后.值}`);
      continue;
    }
    // 能逐条比的（元素映射）直接说具体改了哪个元素，否则只说这一项有改动
    const 明细 = 前.逐条比 && 后.逐条比 ? 描述映射(前.结构, 后.结构) : [];
    if (明细.length) 条.push(...明细);
    else 条.push(`${前.标签}有改动`);
  }
  return 条;
};

/**
 * 配置摘要比不出改动时，直接拿新旧数值说清「哪几格从多少变成了多少」。
 * 这样即使改动的来源没进摘要（例如引擎内部规则），也不会没有说明。
 */
export const 描述数据差异 = (
  旧: Record<string, number | null>,
  新: Record<string, number | null>,
  格式: (值: number | null | undefined) => string,
  最多 = 4,
): string[] => {
  const 差异: { 幅度: number; 说明: string }[] = [];
  for (const [键, 后] of Object.entries(新)) {
    const 前 = 旧[键];
    if (前 === 后) continue;
    const 幅度 =
      typeof 前 === "number" && typeof 后 === "number" ? Math.abs(后 - 前) : 1;
    差异.push({
      幅度,
      说明: `${键.replace(/\|/g, "·")} ${格式(前)}→${格式(后)}`,
    });
  }
  差异.sort((a, b) => b.幅度 - a.幅度);
  const 条 = 差异.slice(0, 最多).map((x) => x.说明);
  if (差异.length > 最多) 条.push(`等 ${差异.length} 处`);
  return 条;
};

/** 两份表格数值是否完全相同（每一格的数值都要一致）。 */
const 数据相同 = (
  a: Record<string, number | null>,
  b: Record<string, number | null>,
) => {
  const 键们 = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const 键 of 键们) if (a[键] !== b[键]) return false;
  return true;
};

const 快照表 = new Map<string, 表格快照>();
const 表键 = (方案: string, 类型: 部分目标类型) => `${方案}|${类型}`;
const 存盘键 = (方案: string) => `${存盘键前缀}${方案}`;

interface 存盘表 {
  行: [string, number | null][];
  配: 配置项[];
  历: { 行: [string, number | null][]; 改: string[] }[];
}

/** 写进 localStorage；配额不够就逐步砍掉更早的历史再试。 */
const 写入存盘 = (方案: string) => {
  try {
    const 表: Record<string, 存盘表> = {};
    for (const [键, 记录] of 快照表) {
      if (!键.startsWith(`${方案}|`)) continue;
      表[键.slice(方案.length + 1)] = {
        行: Object.entries(记录.当前.数值),
        配: 记录.当前.配置,
        历: 记录.历史.map((项) => ({
          行: Object.entries(项.数值),
          改: 项.改动,
        })),
      };
    }
    const 键 = 存盘键(方案);
    if (!Object.keys(表).length) {
      localStorage.removeItem(键);
      return;
    }
    for (const 保留 of [最多快照数, 15, 8, 3, 0]) {
      const 内容 = JSON.stringify({
        v: 存盘版本,
        表: Object.fromEntries(
          Object.entries(表).map(([类型, 存]) => [
            类型,
            { ...存, 历: 存.历.slice(0, 保留) },
          ]),
        ),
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

const 确保已恢复 = (
  方案: string,
  格式: (值: number | null | undefined) => string,
) => {
  if (已恢复方案 === 方案) return;
  已恢复方案 = 方案;
  快照表.clear();
  try {
    const 原始 = JSON.parse(localStorage.getItem(存盘键(方案)) ?? "null") as {
      v?: number;
      表?: Record<string, 存盘表>;
    } | null;
    if (原始?.v !== 存盘版本 || !原始.表) return;
    for (const [类型, 存] of Object.entries(原始.表)) {
      if (!Array.isArray(存?.行) || !Array.isArray(存?.历)) continue;
      const 当前 = Object.fromEntries(存.行);
      const 历史 = 存.历
        .filter((项) => Array.isArray(项?.行) && Array.isArray(项?.改))
        .map((项) => ({ 数值: Object.fromEntries(项.行), 改动: 项.改 }));
      // 存盘时没有说明的，恢复后按数值差异补上
      历史.forEach((项, i) => {
        if (项.改动.length) return;
        项.改动 = 描述数据差异(
          项.数值,
          i === 0 ? 当前 : 历史[i - 1]!.数值,
          格式,
        );
      });
      快照表.set(`${方案}|${类型}`, {
        当前: { 数值: 当前, 配置: 存.配 ?? [] },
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
export const 记录数值 = (
  方案: string,
  类型: 部分目标类型,
  数值: Record<string, number | null>,
  配置: 配置项[],
  格式: (值: number | null | undefined) => string,
): 指标快照[] => {
  确保已恢复(方案, 格式);
  const 键 = 表键(方案, 类型);
  const 记录 = 快照表.get(键);
  if (!记录) {
    快照表.set(键, { 当前: { 数值, 配置 }, 历史: [] });
    写入存盘(方案);
    return [];
  }
  if (记录.当前.数值 === 数值) return 记录.历史;
  if (数据相同(记录.当前.数值, 数值)) {
    // 数值没变但配置动了：记下新配置，下次变动的说明才对得上
    const 配置变了 = JSON.stringify(记录.当前.配置) !== JSON.stringify(配置);
    记录.当前 = { 数值, 配置 };
    if (配置变了) 写入存盘(方案);
    return 记录.历史;
  }
  const 改动说明 = 描述改动(记录.当前.配置, 配置);
  记录.历史 = [
    {
      数值: 记录.当前.数值,
      // 配置摘要比不出就落到数值差异，绝不留下没有说明的快照
      改动: 改动说明.length
        ? 改动说明
        : 描述数据差异(记录.当前.数值, 数值, 格式),
    },
    ...记录.历史,
  ].slice(0, 最多快照数);
  记录.当前 = { 数值, 配置 };
  写入存盘(方案);
  return 记录.历史;
};

/** 对照表的显隐状态按目标类型记住，下次打开页面沿用。 */
const 隐藏键 = "chai:metricCompareHidden";
export const 读对照隐藏 = (): string[] => {
  try {
    const 值 = JSON.parse(localStorage.getItem(隐藏键) ?? "[]");
    return Array.isArray(值) ? 值 : [];
  } catch {
    return [];
  }
};
export const 写对照隐藏 = (值: string[]) => {
  try {
    localStorage.setItem(隐藏键, JSON.stringify(值));
  } catch {
    // 存不进去就只在本次会话内生效
  }
};

/** 指标页各张表的先后顺序：拖不了那么细，用每张表标题旁的上移/下移调整。 */
const 表顺序键 = "chai:metricOrder";
export const 读指标表顺序 = (): string[] | null => {
  try {
    const 值 = JSON.parse(localStorage.getItem(表顺序键) ?? "null");
    return Array.isArray(值) ? 值.map(String) : null;
  } catch {
    return null;
  }
};
export const 写指标表顺序 = (值: string[]) => {
  try {
    localStorage.setItem(表顺序键, JSON.stringify(值));
  } catch {
    // 存不进去就只在本次会话内生效
  }
};

/** 对照表摆在主表右侧（左右并排）还是下面（上下堆叠）。 */
const 并排键 = "chai:metricSideBySide";
export const 读对照并排 = (): boolean => {
  try {
    return localStorage.getItem(并排键) === "1";
  } catch {
    return false;
  }
};
export const 写对照并排 = (值: boolean) => {
  try {
    localStorage.setItem(并排键, 值 ? "1" : "0");
  } catch {
    // 存不进去就只在本次会话内生效
  }
};
