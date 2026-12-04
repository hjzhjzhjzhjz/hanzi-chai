/**
 * 母数据快照：一份「联合结果 + 评估指标」，四个页面（编码 / 统计 / 统计一 / 统计二）
 * 和预测弹窗全都从它取数。
 *
 * 为什么只存一份：联合条目逐条就含组装条目的全部字段（词、元素序列、频率），
 * 也含编码字段（全码、简码、排名）；评估指标（Metric）只有几 KB。
 * 所以不需要分别存组装、编码、联合，一份就够，反而比分开存更省。
 *
 * 签名覆盖「所有可能改变数值的输入」：方案、每个字根的落位、除 info / diagram
 * 之外的整份配置（编码规则、一字词规则、词库、拆分分析、拼写运算、优先简码……）。
 * 改词规则、改码表之后签名就变，绝不会错拿旧数据。
 *
 * 份数策略与磁盘一致：可用空间 > 500MB 时 30 份封顶；不足 500MB 时不再增加，
 * 写之前有几份就留几份，新的一份挤掉最旧的。
 */
import {
  是强类型归并,
  type 元素,
  type 强类型非空安排,
} from "hanzi-chai";
import type { 联合条目 } from "~/atoms";
import type { Metric } from "~/components/MetricTable";
import { 空间下限字节, 取盘上快照, 存盘上快照 } from "~/快照磁盘";
import { 方案目录, 用户数据可用 } from "~/用户数据";

/** 一份母数据。字段可以先后到达（编码先出评估、联合后出总表）。 */
export interface 母数据 {
  签名: string;
  联合: 联合条目[] | null;
  评估: Metric | null;
  /**
   * 子数据：预测 / 选重 / 手感的结果。没点开不算，点一次算完就挂在这里，
   * 下次切回同一张表直接取；母数据被挤掉时一起消失。
   */
  子: Map<string, unknown>;
}

export const 快照上限 = 30;
const 内存 = new Map<string, 母数据>();

export const 查母数据 = (签名: string): 母数据 | undefined => {
  const 有 = 内存.get(签名);
  if (有 === undefined) return undefined;
  // 命中就挪到末尾，表示最近用过
  内存.delete(签名);
  内存.set(签名, 有);
  return 有;
};

/** 当前 JS 堆还能用多少；浏览器不给这个数（非 Chromium）就返回 null，当作充足。 */
const 堆剩余 = (): number | null => {
  const 记 = (
    performance as unknown as {
      memory?: { jsHeapSizeLimit?: number; usedJSHeapSize?: number };
    }
  ).memory;
  if (
    typeof 记?.jsHeapSizeLimit !== "number" ||
    typeof 记?.usedJSHeapSize !== "number"
  )
    return null;
  return 记.jsHeapSizeLimit - 记.usedJSHeapSize;
};

/**
 * 写入（或补齐）一份母数据。写之前算允许份数：空间不足时不能再多留一份。
 * 同一个签名已经存在时复用原对象，只补字段，避免下游拿到两份不同的引用。
 */
export const 记母数据 = (
  签名: string,
  补: { 联合?: 联合条目[]; 评估?: Metric | null },
): 母数据 => {
  const 剩余 = 堆剩余();
  const 允许 =
    剩余 !== null && 剩余 < 空间下限字节 ? Math.max(1, 内存.size) : 快照上限;
  const 旧 = 内存.get(签名);
  const 新: 母数据 = 旧 ?? { 签名, 联合: null, 评估: null, 子: new Map() };
  if (补.联合) 新.联合 = 补.联合;
  if (补.评估) 新.评估 = 补.评估;
  内存.delete(签名);
  内存.set(签名, 新);
  while (内存.size > 允许) {
    const 最旧 = 内存.keys().next().value;
    if (最旧 === undefined) break;
    内存.delete(最旧);
  }
  return 新;
};

/** 读子数据（预测 / 选重 / 手感的结果）；没算过就是 undefined。 */
export const 读子数据 = <T>(签名: string, 键: string): T | undefined =>
  查母数据(签名)?.子.get(键) as T | undefined;

/** 把算好的子数据挂到母数据上；母数据不在了就丢掉（它依附于母数据）。 */
export const 记子数据 = (签名: string, 键: string, 值: unknown): void => {
  const 母 = 查母数据(签名);
  if (!母) return;
  母.子.set(键, 值);
};

/** 长文本压成 16 位十六进制：既当快照键，也当磁盘文件名。 */
const 签名哈希 = (文本: string): string => {
  let 甲 = 0x811c9dc5;
  let 乙 = 0x9e3779b9;
  for (let i = 0; i < 文本.length; i++) {
    const 字 = 文本.charCodeAt(i);
    甲 = Math.imul(甲 ^ 字, 0x01000193) >>> 0;
    乙 = Math.imul(乙 + 字, 0x85ebca6b) >>> 0;
    乙 = ((乙 << 13) | (乙 >>> 19)) >>> 0;
  }
  return 甲.toString(16).padStart(8, "0") + 乙.toString(16).padStart(8, "0");
};

/** 一条安排压成一个字符串：裸键是 "b"、带位号是 "b.2"、归并是 "挂水"。 */
const 安排签名 = (安排: 强类型非空安排 | undefined): string => {
  if (安排 === undefined) return "";
  if (是强类型归并(安排)) return `挂${安排.element.获取名称()}`;
  return typeof 安排 === "string" ? 安排 : 安排.join(".");
};

/** 整份映射的签名：只看「哪个字根落在哪」，与 Map 的引用无关。 */
const 决策签名 = (
  方案: string,
  决策: Map<元素, 强类型非空安排> | null,
): string =>
  `${方案}\u0001${[...(决策 ?? [])]
    .map(([元, 安]) => `${元.获取名称()}=${安排签名(安)}`)
    .sort()
    .join("\u0000")}`;

/**
 * 配置里会影响数值的那部分文本：去掉纯展示的 info / diagram，
 * 以及已经由 决策签名 覆盖的 form.mapping。
 */
const 结果输入文本 = (配置: unknown): string => {
  const 副本: Record<string, unknown> = {};
  for (const [键, 值] of Object.entries((配置 ?? {}) as Record<string, unknown>))
    if (键 !== "info" && 键 !== "diagram") 副本[键] = 值;
  const form = (副本.form ?? {}) as Record<string, unknown>;
  const 无映射: Record<string, unknown> = {};
  for (const [键, 值] of Object.entries(form))
    if (键 !== "mapping") 无映射[键] = 值;
  副本.form = 无映射;
  return JSON.stringify(副本);
};

/** 母数据的签名：方案 + 每个字根的落位 + 影响数值的配置。 */
export const 结果签名 = (
  方案: string,
  配置: unknown,
  决策: Map<元素, 强类型非空安排> | null,
): string =>
  签名哈希(`${决策签名(方案, 决策)}\u0001${结果输入文本(配置)}`);

/** 「用户数据」目录里这个方案的目录名；拿不到本地服务就是 null。只解一次。 */
const 目录备忘 = new Map<string, Promise<string | null>>();
export const 取方案数据目录 = (
  方案id: string,
  名: string,
): Promise<string | null> => {
  const 有 = 目录备忘.get(方案id);
  if (有) return 有;
  const 任务 = 用户数据可用()
    .then((可) => (可 ? 方案目录(方案id, 名) : null))
    .catch(() => null);
  目录备忘.set(方案id, 任务);
  return 任务;
};

/** 有联合结果就落盘（评估有就一起存，没有也能存）。落盘失败静默。 */
export async function 母数据落盘(
  方案id: string,
  方案名: string,
  数据: 母数据,
): Promise<void> {
  if (!数据.联合) return;
  const 目录 = await 取方案数据目录(方案id, 方案名);
  if (目录 === null) return;
  await 存盘上快照(目录, 数据.签名, 数据.联合, 数据.评估);
}

/** 从盘上找这份签名；找到就装进内存。 */
export async function 读盘上母数据(
  方案id: string,
  方案名: string,
  签名: string,
  名称映射: Map<string, 元素>,
): Promise<母数据 | null> {
  const 目录 = await 取方案数据目录(方案id, 方案名);
  if (目录 === null) return null;
  const 盘上 = await 取盘上快照(目录, 签名, 名称映射);
  if (盘上 === null) return null;
  return 记母数据(签名, 盘上);
}
