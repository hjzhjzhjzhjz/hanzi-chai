import type { 元素 } from "hanzi-chai";
import { sumBy } from "lodash-es";
import type { 联合条目 } from "~/atoms";
import { 拼词名, 元素名 } from "~/lib/元素名";
import {
  判定差手感,
  差手感权重,
  差手感标签,
  type 差手感标签 as 标签,
} from "~/fingering";
import {
  按计数上色,
  排重码对,
  符合范围,
  统计重码,
  解析字根名,
  type 词长范围,
  选重口径,
  type 选重模式,
  type 重码对,
  type 重码行,
} from "~/selection";

/**
 * 元素页「编辑决策」弹窗里的三张表。
 * 全部只在用户点开弹窗时算一次，平时不订阅任何东西，免得拖慢拖动。
 */

/** 把词拼回显示用的字符串。 */
const 词名 = (item: 联合条目) => 拼词名(item.词);

/** 元素序列里每一位对应的字根名；同一位可能直接是个字母，这类取不到名字。 */
const 位名 = (item: 联合条目, i: number) => {
  const 位 = item.元素序列.元素序列[i];
  return 位 && typeof 位 !== "string" ? 元素名(位.element) : "";
};

/** 目标字根（或整棵字根树里的任一字根）在这个词的编码里占了哪几位。 */
const 取目标位 = (
  item: 联合条目,
  名集: ReadonlySet<string>,
  长: number,
): number[] => {
  const 位: number[] = [];
  const 序列 = item.元素序列.元素序列;
  for (let i = 0; i < 长 && i < 序列.length; i++) {
    const 当前 = 序列[i]!;
    if (typeof 当前 !== "string" && 名集.has(当前.element.获取名称())) {
      位.push(i);
    }
  }
  return 位;
};

/** 把编码里指定的几位换成同一个字母，其余不动。 */
const 替换位 = (码: string, 位: number[], 字母: string) => {
  let 结果 = "";
  for (let i = 0; i < 码.length; i++) {
    结果 += 位.includes(i) ? 字母 : 码[i];
  }
  return 结果;
};

// ── 选重 ────────────────────────────────────────────────────────────────

/**
 * 重码分布表里跟这个字根有关的行：只要一对字根里有它就算。
 * 行内容、排序与统计二完全一致（直接复用同一份统计）。
 */
export function 统计字根重码(
  combined: 联合条目[],
  范围: 词长范围,
  字根名: string,
): 重码行[] {
  return 统计重码(combined, 范围).行们.filter((行) =>
    行.key.split(" ").some((键) => 解析字根名(键) === 字根名),
  );
}

// ── 手感 ────────────────────────────────────────────────────────────────

export interface 手感词 {
  词: string;
  码: string;
  频: number;
  /** 这个词里这对字根命中的差手感类别。 */
  标签: 标签[];
}

export interface 手感行 {
  key: string;
  甲: string;
  乙: string;
  /** 加权得分：每个词只取它得分最高的一处，按「词频 × 该处命中类别里最高的权重」计。 */
  得分: number;
  /** 四类各自命中的处数：一对字根在一个词里命中一次算一处，不带词频；同一处可同时命中多类。 */
  次数: Record<标签, number>;
  词们: 手感词[];
}

/**
 * 这个字根和别的字根在同一个词里相邻、且那两个键构成差手感的情况。
 * 一对字根在一个词里只算一次（同一个词里重复出现不重复加分），
 * 同一段键对同时命中几类就算几类，四类计数各记一处。
 *
 * 「得分」不重复计这一个词：一处同时命中多类时只按权重最高的那一类算，
 * 同一个词若出现在多行（多个字根对）或有多条词条，只把得分最高的一处计入。
 */
export function 统计字根手感(
  combined: 联合条目[],
  范围: 词长范围,
  字根名: string,
): 手感行[] {
  const 表 = new Map<
    string,
    {
      甲: string;
      乙: string;
      /** 词频加权的得分，只用来排序和看影响面。 */
      得分: number;
      /** 各类命中处数，纯计数。 */
      次数: Record<标签, number>;
      词们: Map<string, 手感词>;
    }
  >();
  /** 每个词命中的各处（词 × 字根对 × 词条），最后按词只留得分最高的一处。 */
  const 处记录: { 词: string; key: string; 分: number }[] = [];

  for (const item of combined) {
    if (!符合范围(范围, item.词.length)) continue;
    const 码 = item.全码;
    const 序列 = item.元素序列.元素序列;
    const 长 = Math.min(码.length, 序列.length);
    // 先把这个词里命中的「字根对 → 类别」收齐，再去重计分
    const 本词 = new Map<string, { 甲: string; 乙: string; 标签: Set<标签> }>();
    for (let i = 0; i + 1 < 长; i++) {
      const 甲 = 位名(item, i);
      const 乙 = 位名(item, i + 1);
      if (!甲 || !乙) continue;
      if (甲 !== 字根名 && 乙 !== 字根名) continue;
      const 命中 = 判定差手感(码.slice(i, i + 2));
      if (命中.length === 0) continue;
      const key = [甲, 乙].sort().join(" ");
      const 项 = 本词.get(key) ?? { 甲, 乙, 标签: new Set<标签>() };
      for (const t of 命中) 项.标签.add(t);
      本词.set(key, 项);
    }
    if (本词.size === 0) continue;
    const 词 = 词名(item);
    for (const [key, { 甲, 乙, 标签: 标签集 }] of 本词) {
      const 项 = 表.get(key) ?? {
        甲,
        乙,
        得分: 0,
        次数: { 大跨: 0, 小跨: 0, 干扰: 0, 错手: 0 } as Record<标签, number>,
        词们: new Map<string, 手感词>(),
      };
      const 类别 = [...标签集];
      // 同一个词有多个词条时，「字」列只显示一次，次数也跟着按词去重，
      // 免得出现「小跨 249 处」却只列出 245 个词的错位。四类计数保持可重叠。
      const 是新词 = !项.词们.has(词);
      if (是新词) for (const t of 类别) 项.次数[t] += 1;
      // 一处同时命中多类时，只按权重最高的那一类计分。
      let 本处最高权重 = 0;
      for (const t of 类别)
        本处最高权重 = Math.max(本处最高权重, 差手感权重[t]);
      处记录.push({ 词, key, 分: item.频率 * 本处最高权重 });
      项.词们.set(词, { 词, 码, 频: item.频率, 标签: 类别 });
      表.set(key, 项);
    }
  }

  // 同一个词被统计了多处时，只把它得分最高的那一处计入对应行。
  // 并列时保留先遇到的那一处，保证结果稳定。
  const 词最高处 = new Map<string, { key: string; 分: number }>();
  for (const 处 of 处记录) {
    const 已有 = 词最高处.get(处.词);
    if (!已有 || 处.分 > 已有.分) 词最高处.set(处.词, 处);
  }
  for (const { key, 分 } of 词最高处.values()) {
    const 项 = 表.get(key);
    if (项) 项.得分 += 分;
  }

  return [...表]
    .map(([key, v]) => ({
      key,
      甲: v.甲,
      乙: v.乙,
      得分: v.得分,
      次数: v.次数,
      词们: [...v.词们.values()].sort((a, b) => b.频 - a.频),
    }))
    .sort((a, b) => b.得分 - a.得分 || b.词们.length - a.词们.length);
}

/**
 * 手感透视：把每个词里命中的「差手感」按词频加权记到造成它的字根头上，
 * 再按得分排名上色（分档与选重透视完全一致，见 按计数上色）。
 *
 * 一处键对同时命中多类时只按最重的那一类计分；同一个词里重复命中同一个
 * 字根只记最高权重一次，免得长词把同一条根重复堆高。
 */
export function 计算手感色表(
  combined: 联合条目[],
  字根名们: Iterable<string>,
  模式: 选重模式,
): ReadonlyMap<string, string> {
  const 范围 = 选重口径[模式];
  const 名表 = new Set(字根名们);
  const 计数 = new Map<string, number>();
  for (const item of combined) {
    if (!符合范围(范围, item.词.length)) continue;
    const 码 = item.全码;
    const 序列 = item.元素序列.元素序列;
    const 长 = Math.min(码.length, 序列.length);
    /** 本词里每个字根命中的最高权重：同一词内不重复累加。 */
    const 本词 = new Map<string, number>();
    for (let i = 0; i + 1 < 长; i++) {
      const 甲 = 位名(item, i);
      const 乙 = 位名(item, i + 1);
      if (!甲 || !乙) continue;
      if (!名表.has(甲) && !名表.has(乙)) continue;
      const 命中 = 判定差手感(码.slice(i, i + 2));
      if (命中.length === 0) continue;
      let 权重 = 0;
      for (const t of 命中) 权重 = Math.max(权重, 差手感权重[t]);
      for (const 名 of [甲, 乙]) {
        if (!名表.has(名)) continue;
        本词.set(名, Math.max(本词.get(名) ?? 0, 权重));
      }
    }
    for (const [名, 权重] of 本词)
      计数.set(名, (计数.get(名) ?? 0) + item.频率 * 权重);
  }
  return 按计数上色(计数, 名表);
}

// ── 字根树 ──────────────────────────────────────────────────────────────

/** 字根树里的一项：元素本身，以及它相对树根的层级（树根是 1）。 */
export interface 树项 {
  元素: 元素;
  级: number;
}

/** 决策图里「谁归并到谁」那一小块，决策图本身与空实现都能用。 */
export interface 归并图 {
  获取被归并元素: (元素: 元素) => { from: 元素; to: 元素 }[];
}

/** 按元素页记下的显示顺序排一串字根；名单里没有的排在最后。 */
const 按名单排列 = (列表: 元素[], 名单: string[] | undefined): 元素[] => {
  if (!名单?.length) return 列表;
  const 位置 = new Map(名单.map((名, i) => [名, i]));
  return [...列表].sort(
    (a, b) =>
      (位置.get(a.获取名称()) ?? Number.MAX_SAFE_INTEGER) -
      (位置.get(b.获取名称()) ?? Number.MAX_SAFE_INTEGER),
  );
};

/**
 * 把一个字根连同它的全部下级展平成「字根树」：父在子前，级从 1 起。
 * 字根树只看归并关系（二级、三级……），不含同一行里的其它一级字根。
 */
export function 取字根树(
  根: 元素,
  图: 归并图 | null,
  组顺序: Record<string, string[]> = {},
): 树项[] {
  const 结果: 树项[] = [];
  if (!图) return [{ 元素: 根, 级: 1 }];
  const 子表 = new Map<string, 元素[]>();
  for (const { from, to } of 图.获取被归并元素(根)) {
    const 键 = to.获取名称();
    const 列 = 子表.get(键);
    if (列) 列.push(from);
    else 子表.set(键, [from]);
  }
  const 已访 = new Set<string>();
  const 走访 = (节点: 元素, 级: number) => {
    const 名 = 节点.获取名称();
    // 配置万一有环，别把页面转死
    if (已访.has(名)) return;
    已访.add(名);
    结果.push({ 元素: 节点, 级 });
    for (const 孩 of 按名单排列(子表.get(名) ?? [], 组顺序[名]))
      走访(孩, 级 + 1);
  };
  走访(根, 1);
  return 结果;
}

/** 字根树里的全部字根名：编码里这几位要跟着一起搬到新键。 */
export const 树名集 = (树: 树项[]) =>
  new Set(树.map((项) => 项.元素.获取名称()));

// ── 预测 ────────────────────────────────────────────────────────────────

export interface 撞根计数 {
  /** 撞码的另一侧字根名（私用区字根这个名看不见，要用「元素」走别名显示）。 */
  名: string;
  元素: 元素 | null;
  /** 这对字根造成的重码对数，与统计二各行的「数量」同口径。 */
  对数: number;
  /** 造成这些重码的具体词对，按较冷词频降序；与统计二「对象」列同口径。 */
  词们: 重码对[];
}

/** 预测里造成某类差手感的一处：发生在哪个词、哪一对字根、换键后落哪两个键。 */
export interface 手感处 {
  词: string;
  /** 相邻两个字根的名字（已排序，空名用 #位置 代替）。 */
  字根对: string;
  /** 换键后这两个字根落的键，如 "wx"。 */
  键位: string;
  频: number;
}

export interface 预测行 {
  键: string;
  /** 加权选重率：每组重码里除首选外的词频之和 ÷ 范围内全部词频。 */
  加权重码率: number;
  /**
   * 该字根在这个键上造成的重码对数（静态、不带词频）。
   * 只数「至少一侧是它」的那些位，所以恒等于「重码字根」各项之和。
   */
  静态重码数: number;
  /** 与这个字根撞码的其他字根，按对数从多到少。 */
  撞根们: 撞根计数[];
  /**
   * 手感分：Σ 词频 × 该处命中类别的权重（大跨 5、小跨 2、干扰 4、错手 5），
   * 按「字根对 + 类别」去重，与「手感」弹窗的「得分」不是同一口径
   * （后者一个词只取最高的一处）。
   * 只数这个字根占的那几位旁边的键对，所以是「它带来的」负担。
   */
  差手感: number;
  /** 差手感按类别拆开，存的是命中处数（不带词频也不带权重）。 */
  手感分项: Record<标签, number>;
  /** 每一处差手感对应的词与字根对，按词频从高到低；悬浮详情用。 */
  手感处们: Record<标签, 手感处[]>;
  /** 这个键是不是该字根现在所在的键。 */
  是原位: boolean;
}

/** 撞根统计的中间态：词对按「甲/乙」去重，免得同一个词在多个码位上重复列出。 */
type 撞根内部 = 撞根计数 & { 见集: Set<string> };

/** 把一次「与目标字根撞码」记到对方字根头上。 */
const 记撞 = (
  撞: Map<string, 撞根内部>,
  名: string,
  元素: 元素 | null,
  对: 重码对,
) => {
  const 标识 = `${对.甲}\u0000${对.乙}`;
  const 项 = 撞.get(名);
  if (项) {
    项.对数++;
    if (!项.见集.has(标识)) {
      项.见集.add(标识);
      项.词们.push(对);
    }
  } else {
    撞.set(名, { 名, 元素, 对数: 1, 词们: [对], 见集: new Set([标识]) });
  }
};

/**
 * 把字根挪到每个键上试算。
 *
 * 只改这个字根（或整棵字根树）占的那几位字母，其余编码不动。由于移到新键末尾时
 * 同键内其它字根的相对顺序不变，全码就等于「原位字母换成新字母」，与真正改动
 * 映射得到的编码一致，所以不用反复跑引擎。
 *
 * 「名集」＝这次要一起搬走的字根名：单字根模式只有它自己，字根树模式是它和
 * 全部下级。
 */
export function 预测字根落键(
  combined: 联合条目[],
  范围: 词长范围,
  名集: ReadonlySet<string>,
  字母们: string[],
): 预测行[] {
  const 全部: {
    频: number;
    词: string;
    码: string;
    位: number[];
    /** 这一位是哪个字根；撞码要报「跟谁撞」，靠它取名字。 */
    名们: string[];
    /** 同一位对应的元素本身，私用区字根要靠它查别名。 */
    元素们: (元素 | null)[];
  }[] = [];
  let 原位: string | null = null;
  for (const item of combined) {
    if (!符合范围(范围, item.词.length)) continue;
    const 码 = item.全码;
    const 长 = Math.min(码.length, item.元素序列.元素序列.length);
    const 位 = 取目标位(item, 名集, 长);
    if (位.length > 0 && 原位 === null) 原位 = 码[位[0]!] ?? null;
    const 名们: string[] = [];
    const 元素们: (元素 | null)[] = [];
    for (let i = 0; i < 长; i++) {
      const 当前 = item.元素序列.元素序列[i];
      const 是元素 = 当前 && typeof 当前 !== "string";
      名们.push(是元素 ? 当前.element.获取名称() : "");
      元素们.push(是元素 ? 当前.element : null);
    }
    全部.push({ 频: item.频率, 词: 词名(item), 码, 位, 名们, 元素们 });
  }
  const 总频 = sumBy(全部, (x) => x.频) || 1;

  const 结果: 预测行[] = [];
  for (const 键 of 字母们) {
    const 分组 = new Map<string, number[]>();
    const 手感分项 = { 大跨: 0, 小跨: 0, 干扰: 0, 错手: 0 } as Record<
      标签,
      number
    >;
    /** 每一处差手感的词与字根对，供悬浮详情列出。 */
    const 手感处们 = {
      大跨: [],
      小跨: [],
      干扰: [],
      错手: [],
    } as Record<标签, 手感处[]>;
    /** 词频加权的手感分项，键是「字根对 + 类别」，同一词里重复命中只算一次。 */
    const 手感加权 = { 大跨: 0, 小跨: 0, 干扰: 0, 错手: 0 } as Record<
      标签,
      number
    >;
    for (const [序, x] of 全部.entries()) {
      const 新码 = x.位.length === 0 ? x.码 : 替换位(x.码, x.位, 键);
      const 组 = 分组.get(新码);
      if (组) 组.push(序);
      else 分组.set(新码, [序]);
      // 只数这个字根占的那几位旁边的键对：换键只动这几处，
      // 不含它的键对与它放哪无关，算进来会让每行都被同一个底数淹没。
      if (x.位.length === 0) continue;
      // 同一个词里同一个「字根对 + 类别」只算一次词频，
      // 这样「原位」那一行的差手感与「手感」弹窗里相关行得分之和同口径。
      let 本词: Record<标签, Set<string>> | null = null;
      for (let i = 0; i + 1 < 新码.length; i++) {
        if (!x.位.includes(i) && !x.位.includes(i + 1)) continue;
        const 甲乙 = [x.名们[i] ?? "", x.名们[i + 1] ?? ""]
          .map((名, k) => 名 || `#${i + k}`)
          .sort()
          .join(" ");
        const 键位 = 新码.slice(i, i + 2);
        for (const 标 of 判定差手感(键位)) {
          手感分项[标]++;
          手感处们[标].push({ 词: x.词, 字根对: 甲乙, 键位, 频: x.频 });
          本词 ??= {
            大跨: new Set(),
            小跨: new Set(),
            干扰: new Set(),
            错手: new Set(),
          };
          本词[标].add(甲乙);
        }
      }
      if (本词) {
        for (const 标 of 差手感标签) {
          手感加权[标] += 本词[标].size * x.频;
        }
      }
    }

    let 选重频 = 0;
    let 静态重码数 = 0;
    const 撞 = new Map<string, 撞根内部>();
    for (const 索引们 of 分组.values()) {
      if (索引们.length < 2) continue;
      let 最高 = 0;
      let 合计 = 0;
      for (const 序 of 索引们) {
        const 频 = 全部[序]!.频;
        合计 += 频;
        if (频 > 最高) 最高 = 频;
      }
      选重频 += 合计 - 最高;

      // 与统计二同一口径：每对词、每一位字根不同就记一次。
      // 只记这个字根参与的那些位，这样「重码字根」各项相加就等于这里的数。
      for (let a = 0; a < 索引们.length; a++) {
        const 甲 = 全部[索引们[a]!]!;
        for (let b = a + 1; b < 索引们.length; b++) {
          const 乙 = 全部[索引们[b]!]!;
          // 与统计二一致：词频高的词在前，悬停时照同一顺序显示词对
          const [高, 低] = 甲.频 >= 乙.频 ? [甲, 乙] : [乙, 甲];
          const 对: 重码对 = { 甲: 高.词, 乙: 低.词, 频: [高.频, 低.频] };
          const 长 = Math.min(甲.名们.length, 乙.名们.length);
          for (let k = 0; k < 长; k++) {
            const 甲名 = 甲.名们[k]!;
            const 乙名 = 乙.名们[k]!;
            if (!甲名 || !乙名 || 甲名 === 乙名) continue;
            if (名集.has(甲名)) {
              静态重码数++;
              记撞(撞, 乙名, 乙.元素们[k] ?? null, 对);
            } else if (名集.has(乙名)) {
              静态重码数++;
              记撞(撞, 甲名, 甲.元素们[k] ?? null, 对);
            }
          }
        }
      }
    }

    结果.push({
      键,
      加权重码率: 选重频 / 总频,
      静态重码数,
      撞根们: [...撞.values()]
        .sort((a, b) => b.对数 - a.对数 || (a.名 < b.名 ? -1 : 1))
        .map((项) => ({
          名: 项.名,
          元素: 项.元素,
          对数: 项.对数,
          词们: 排重码对(项.词们),
        })),
      差手感: 差手感标签.reduce(
        (和, 标) => 和 + 手感加权[标] * 差手感权重[标],
        0,
      ),
      手感分项,
      // 悬浮详情按词频从高到低，同频再按词排，保证顺序稳定
      手感处们: Object.fromEntries(
        差手感标签.map((标) => [
          标,
          [...手感处们[标]].sort(
            (a, b) => b.频 - a.频 || (a.词 < b.词 ? -1 : 1),
          ),
        ]),
      ) as Record<标签, 手感处[]>,
      是原位: 键 === 原位,
    });
  }
  return 结果.sort(
    (a, b) =>
      a.加权重码率 - b.加权重码率 ||
      a.差手感 - b.差手感 ||
      (a.键 < b.键 ? -1 : 1),
  );
}
