/**
 * 母数据落盘：用户数据/<方案>/快照/<签名>.json
 *
 * 一份文件就是一份母数据：联合结果 + 评估指标。盘上只存名字与数字（词、元素序列
 * 里的字根都换成名字），读回来再按名称映射还原成元素对象；这样文件小、也不依赖
 * 运行时的对象。
 *
 * 文件内容是明文 JSON，直接 parse，读取最快。
 *
 * 保留策略分两层：
 *   1. 每方案最多 30 份（磁盘剩余不足 500MB 时不增加份数，新的一份挤掉最旧）；
 *   2. 所有方案加起来不超过「快照总预算」2GB，超了就跨方案按最旧优先淘汰。
 * 第 2 层是硬上限：方案再多、浏览器再多，快照总共也只占这么多。
 */
import type { 元素 } from "hanzi-chai";
import type { 联合条目 } from "~/atoms";
import type { Metric } from "~/components/MetricTable";
import {
  列用户目录,
  删用户文件,
  写用户文件,
  磁盘剩余,
  读用户文件,
} from "~/用户数据";

/** 每方案最多留几份快照 */
export const 快照保留份数 = 30;
/** 磁盘剩余低于这个数就不再增加份数 */
export const 空间下限字节 = 500 * 1024 * 1024;
/** 所有方案的快照加起来最多占多少（2GB） */
export const 快照总预算 = 2 * 1024 * 1024 * 1024;

type 盘上序列 = (string | [string, number])[];
type 盘上条目 = [
  词: string,
  频率: number,
  全码: string,
  简码: string,
  全码排名: number,
  简码排名: number,
  序列: 盘上序列,
  /** 拼音来源列表，string[][]；编码页的拼音列靠它显示，缺了会变空列 */
  拼音来源列表?: string[][],
];

interface 盘上快照 {
  版本?: number;
  签名: string;
  时间: number;
  /** 新格式：联合结果 */
  联合?: 盘上条目[];
  /** 旧格式（只有联合结果时） */
  条目?: 盘上条目[];
  /** 评估指标，几 KB，直接按 JSON 存 */
  评估?: Metric | null;
}

const 快照目录 = (目录: string) => `${目录}/快照`;

const 名字 = (x: { 获取名称(): string }) => x.获取名称();

/** 盘上一个快照文件的描述，用于全局统计与淘汰 */
interface 快照文件 {
  路径: string;
  行: string;
  名: string;
  字节: number;
  时间: number;
}

/** 列出所有方案目录下的所有快照文件（跨方案，全局视角） */
const 收集所有快照 = async (): Promise<快照文件[]> => {
  const 方案们 = (await 列用户目录("")).filter((x) => x.目录);
  const 结果: 快照文件[] = [];
  for (const 方案 of 方案们) {
    const 行 = 快照目录(方案.名);
    const 项们 = (await 列用户目录(行)).filter(
      (x) => !x.目录 && x.名.endsWith(".json"),
    );
    for (const 项 of 项们)
      结果.push({
        路径: `${行}/${项.名}`,
        行,
        名: 项.名,
        字节: 项.大小,
        时间: 项.时间,
      });
  }
  return 结果;
};

/** 写盘前记下各方案现有份数：空间不足时据此封顶，新的一份挤掉最旧 */
const 现有份数表 = async (): Promise<Map<string, number>> => {
  const 表 = new Map<string, number>();
  for (const 快 of await 收集所有快照())
    表.set(快.行, (表.get(快.行) ?? 0) + 1);
  return 表;
};

export async function 取盘上快照(
  目录: string,
  签名: string,
  名称映射: Map<string, 元素>,
): Promise<{ 联合: 联合条目[]; 评估: Metric | null } | null> {
  const 文本 = await 读用户文件(`${快照目录(目录)}/${签名}.json`);
  if (文本 === null) return null;
  try {
    const 盘 = JSON.parse(文本) as 盘上快照;
    // 版本 3 起才保存了拼音来源列表。旧快照的拼音列是空的，还会把多列排序带歪
    // （空串相等导致「万」固顶）；一律当未命中，让真算重写同名文件。
    if ((盘.版本 ?? 0) < 3) return null;
    // 旧格式只有「条目」，新格式叫「联合」；两种都认
    const 条目 = Array.isArray(盘.联合) ? 盘.联合 : 盘.条目;
    if (盘.签名 !== 签名 || !Array.isArray(条目)) return null;
    const 结果: 联合条目[] = [];
    for (const 条 of 条目) {
      const [词名, 频率, 全码, 简码, 全码排名, 简码排名, 序列] = 条;
      const 词: 元素[] = [];
      for (const 字 of 词名) {
        const 元 = 名称映射.get(字);
        if (!元) return null; // 这个方案的名称映射对不上，说明文件不属于它
        词.push(元);
      }
      const 元素序列: (string | { element: 元素; index: number })[] = [];
      for (const 位 of 序列) {
        if (typeof 位 === "string") {
          元素序列.push(位);
          continue;
        }
        const 元 = 名称映射.get(位[0]);
        if (!元) return null;
        元素序列.push({ element: 元, index: 位[1] });
      }
      结果.push({
        词: 词 as 联合条目["词"],
        拼音来源列表: 条[7] ?? [],
        元素序列: { 元素序列 },
        频率,
        全码,
        简码,
        全码排名,
        简码排名,
      });
    }
    return { 联合: 结果, 评估: 盘.评估 ?? null };
  } catch {
    return null;
  }
}

/** 写一份快照，然后按全局保留策略清理旧文件。返回是否写成功。 */
export async function 存盘上快照(
  目录: string,
  签名: string,
  条目们: 联合条目[],
  评估: Metric | null = null,
): Promise<boolean> {
  const 盘: 盘上快照 = {
    版本: 3,
    签名,
    时间: Date.now(),
    评估,
    联合: 条目们.map((条) => [
      Array.from(条.词).map(名字).join(""),
      条.频率,
      条.全码,
      条.简码,
      条.全码排名,
      条.简码排名,
      条.元素序列.元素序列.map((位) =>
        typeof 位 === "string" ? 位 : ([位.element.获取名称(), 位.index] as [string, number]),
      ),
      条.拼音来源列表,
    ]),
  };
  const 行 = 快照目录(目录);
  // 空间不足时的份数封顶要在写之前算：写之后再数就把新的一份也算进去了
  const 剩余 = await 磁盘剩余();
  const 空间足 = 剩余 === null || 剩余 >= 空间下限字节;
  const 封顶 = 空间足 ? null : await 现有份数表();
  const 成功 = await 写用户文件(`${行}/${签名}.json`, JSON.stringify(盘));
  if (成功) void 执行全局清理(封顶);
  return 成功;
}

/**
 * 全局清理：先按每方案份数上限淘汰，再看总字节是否超过 2GB，超了跨方案按最旧淘汰。
 *
 * 封顶 为 null（正常情况）时用每方案 30 份；空间不足时「存盘上快照」会传写前份数表，
 * 于是每方案保持原有份数不变，新的一份顶掉最旧的一份。管理面板手动触发时不传，
 * 按正常策略收紧。返回删掉的文件数。
 */
export async function 执行全局清理(
  封顶: Map<string, number> | null = null,
): Promise<number> {
  const 全部 = await 收集所有快照();
  const 待删 = new Set<string>();

  // 第一层：每方案份数上限
  const 分组 = new Map<string, 快照文件[]>();
  for (const 快 of 全部) {
    const 组 = 分组.get(快.行) ?? [];
    组.push(快);
    分组.set(快.行, 组);
  }
  for (const [行, 组] of 分组) {
    组.sort((a, b) => b.时间 - a.时间); // 新 → 旧
    const 上限 = 封顶 ? Math.max(1, 封顶.get(行) ?? 组.length) : 快照保留份数;
    for (const 旧 of 组.slice(上限)) 待删.add(旧.路径);
  }

  // 第二层：全局 2GB 硬预算，不受每方案份数约束
  let 总字节 = 全部.reduce((s, x) => s + (待删.has(x.路径) ? 0 : x.字节), 0);
  if (总字节 > 快照总预算) {
    const 由旧到新 = 全部
      .filter((x) => !待删.has(x.路径))
      .sort((a, b) => a.时间 - b.时间);
    for (const 旧 of 由旧到新) {
      if (总字节 <= 快照总预算) break;
      待删.add(旧.路径);
      总字节 -= 旧.字节;
    }
  }

  for (const 路径 of 待删) await 删用户文件(路径);
  return 待删.size;
}

/** 兼容旧调用：只清某一行（现在会走全局清理，顺带把别的方案也收紧） */
export async function 清理旧快照(_行: string, _允许: number): Promise<void> {
  await 执行全局清理();
}

/** 管理面板用：各方案快照占用、习惯文件、总字节与预算 */
export interface 快照占用 {
  总字节: number;
  预算: number;
  磁盘剩余: number | null;
  方案: {
    目录: string;
    份数: number;
    字节: number;
    习惯文件: string[];
  }[];
}

export async function 快照占用统计(): Promise<快照占用> {
  const 全部 = await 收集所有快照();
  const 方案们 = (await 列用户目录("")).filter((x) => x.目录);
  const 分组 = new Map<string, 快照文件[]>();
  for (const 快 of 全部) {
    const 组 = 分组.get(快.行) ?? [];
    组.push(快);
    分组.set(快.行, 组);
  }
  const 方案 = [] as 快照占用["方案"];
  for (const 项 of 方案们) {
    const 行 = 快照目录(项.名);
    const 组 = 分组.get(行) ?? [];
    const 目录项们 = await 列用户目录(项.名);
    方案.push({
      目录: 项.名,
      份数: 组.length,
      字节: 组.reduce((s, x) => s + x.字节, 0),
      习惯文件: 目录项们
        .filter((x) => !x.目录 && x.名.startsWith("用户习惯."))
        .map((x) => x.名),
    });
  }
  return {
    总字节: 全部.reduce((s, x) => s + x.字节, 0),
    预算: 快照总预算,
    磁盘剩余: await 磁盘剩余(),
    方案: 方案.sort((a, b) => b.字节 - a.字节),
  };
}

/** 管理面板用：清空某个方案的快照，返回删掉的份数 */
export async function 清空方案快照(方案目录: string): Promise<number> {
  const 行 = 快照目录(方案目录);
  const 项们 = (await 列用户目录(行)).filter(
    (x) => !x.目录 && x.名.endsWith(".json"),
  );
  for (const 项 of 项们) await 删用户文件(`${行}/${项.名}`);
  return 项们.length;
}
