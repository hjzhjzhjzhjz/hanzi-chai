import { atom } from "jotai";
import { atomWithStorage } from "jotai/utils";
import { 读显示顺序, 写显示顺序 } from "~/userSettings";
import { 方案序列号原子 } from "./config";

/** 一行里一级字根的先后：键符号 → 字根名称。 */
type 行顺序 = Record<string, string[]>;

/** 一组里次级字根的先后：父字根名称 → 子字根名称。 */
type 组顺序 = Record<string, string[]>;

export interface 显示顺序 {
  行: 行顺序;
  组: 组顺序;
}

const 空顺序 = (): 显示顺序 => ({ 行: {}, 组: {} });

/** 同一个存储对象只换算一次，免得每次读都造个新对象让下面白重渲染。 */
const 换算过 = new WeakMap<object, 显示顺序>();

/** 早先只存了行顺序，读到老数据就当作「行」，别让人白排一遍。 */
const 规范 = (值: unknown): 显示顺序 => {
  if (!值 || typeof 值 !== "object") return 空顺序();
  const 旧 = 换算过.get(值);
  if (旧) return 旧;
  const 记录 = 值 as Record<string, unknown>;
  const 结果 =
    "行" in 记录 || "组" in 记录
      ? {
          行: (记录.行 ?? {}) as 行顺序,
          组: (记录.组 ?? {}) as 组顺序,
        }
      : { 行: 记录 as 行顺序, 组: {} };
  换算过.set(值, 结果);
  return 结果;
};

/**
 * 这个顺序只用来看，不写进配置。
 *
 * 「元素」页每行的先后原本跟随配置里决策的顺序，调它就会改动导出的方案文件，
 * 也会连带触发重算。但对着一屏字根看的时候，往往只是想按笔画多少、常用与否
 * 重新排一下，跟取码毫无关系。所以单独存放在本机，按方案分开记，
 * 刷新或关掉浏览器后再打开仍在，也不影响任何计算结果。
 */
/**
 * 底层改走统一用户设置文件（分区「显示顺序」），对外仍是一个 atomWithStorage。
 * getItem 拿整个分区对象，setItem 写回整个分区；subscribe 保持空实现，
 * 这与原来的 localStorage 版行为一致（原本也没做跨标签页同步）。
 */
const 顺序存储 = atomWithStorage<Record<string, unknown>>(
  "chai:elementRowOrder",
  {},
  {
    getItem: () => 读显示顺序(),
    setItem: (_键, 值) => 写显示顺序(值),
    removeItem: () => 写显示顺序({}),
    subscribe: () => () => {},
  },
  { getOnInit: true },
);

export const 字根显示顺序原子 = atom(
  (get) => 规范(get(顺序存储)[get(方案序列号原子)]),
  (get, set, 值: 显示顺序) => {
    const id = get(方案序列号原子);
    set(顺序存储, { ...get(顺序存储), [id]: 值 });
  },
);
