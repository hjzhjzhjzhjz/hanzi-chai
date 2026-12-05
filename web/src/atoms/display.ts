import { type Atom, atom } from "jotai";
import { atomWithStorage } from "jotai/utils";
import { atomFamily } from "jotai-family";
import {
  决策图原子,
  强类型决策原子,
  强类型决策空间原子,
  强类型翻转决策原子,
} from "./cache";
import { 方案序列号原子 } from "./config";

/** 一行里一级字根的先后：键符号 → 字根名称。 */
type 行顺序 = Record<string, string[]>;

/** 一组里次级字根的先后：父字根名称 → 子字根名称。 */
type 组顺序 = Record<string, string[]>;

export interface 显示顺序 {
  行: 行顺序;
  组: 组顺序;
}

/**
 * 这个顺序只用来看，不写进配置。
 *
 * 「元素」页每行的先后原本跟随配置里决策的顺序，调它就会改动导出的方案文件，
 * 也会连带触发重算。但对着一屏字根看的时候，往往只是想重新排一下，跟取码毫无关系。
 * 所以单独存放在本机，按方案分开记，刷新或关掉浏览器后再打开仍在，也不影响任何计算结果。
 */
const 行存储 = atomFamily((id: string) =>
  atomWithStorage<行顺序>(`chai.row-order:${id}`, {}),
);
const 组存储 = atomFamily((id: string) =>
  atomWithStorage<组顺序>(`chai.group-order:${id}`, {}),
);

export const 字根显示顺序原子 = atom(
  (get) => {
    const id = get(方案序列号原子);
    return { 行: get(行存储(id)), 组: get(组存储(id)) };
  },
  (get, set, 值: 显示顺序) => {
    const id = get(方案序列号原子);
    set(行存储(id), 值.行);
    set(组存储(id), 值.组);
  },
);

/**
 * 洞察弹窗（选重 / 手感 / 预测）开着时，背景的元素页冻结在打开那一刻的映射上。
 *
 * 弹窗是盖在元素页上面的，用户看不见背景；而弹窗里每搬一次字根都会改
 * `强类型决策原子`，整条派生链重建 —— 背景那几百个字根标签就跟着白重渲染一遍。
 *
 * 冻结期间这几个「显示」原子永远返回同一份引用，下游订阅者就不会重渲染；
 * 但底层活原子照常更新，弹窗自己读的是活原子，该变的照变。
 * 弹窗关掉（冻结解除）时「显示」原子立刻回到活值，背景就一次性变成搬动之后的字根位。
 */
export const 映射冻结原子 = atom(false);

/** 活的原子在冻结期间会被镜像到这里：值变了，但返回的引用不变。 */
const 冻结镜像 = <T>(活: Atom<T>) => {
  let 上次: T;
  let 有上次 = false;
  return atom((get) => {
    const 冻 = get(映射冻结原子);
    const 值 = get(活);
    if (!冻) {
      上次 = 值;
      有上次 = true;
      return 值;
    }
    return 有上次 ? 上次 : 值;
  });
};

export const 显示决策原子 = 冻结镜像(强类型决策原子);
export const 显示决策图原子 = 冻结镜像(决策图原子);
export const 显示翻转决策原子 = 冻结镜像(强类型翻转决策原子);
export const 显示决策空间原子 = 冻结镜像(强类型决策空间原子);
export const 显示顺序原子 = 冻结镜像(字根显示顺序原子);
