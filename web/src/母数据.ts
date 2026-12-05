import { atom } from "jotai";
import { 方案序列号原子, 配置原子 } from "./atoms/config";
import { 决策原子 } from "./atoms/keyboard";

/**
 * 洞察数据的内存缓存。
 *
 * 洞察弹窗的三张表和元素页的「透视」都是按「方案 + 每个字根的落位 + 配置」算出来的。
 * 搬字根不算「会引起数据变化的地方」——弹窗里连着搬好几个时不必每次重算，
 * 所以结果按签名挂起来：切表、换口径、关掉再打开，同一份落位直接取用。
 * 只放在内存里，刷新页面就清空，不占浏览器存储。
 */

/** 最多留几份落位的结果；超了丢最早的那份。 */
const 签名上限 = 6;
/** 每份落位下最多留几条子结果。 */
const 子项上限 = 60;

const 缓存 = new Map<string, Map<string, unknown>>();

const 取或建 = (签名: string) => {
  let 子 = 缓存.get(签名);
  if (!子) {
    子 = new Map();
    缓存.set(签名, 子);
    while (缓存.size > 签名上限) 缓存.delete(缓存.keys().next().value!);
  }
  return 子;
};

export const 读子数据 = <T>(签名: string, 键: string): T | undefined =>
  取或建(签名).get(键) as T | undefined;

export const 记子数据 = (签名: string, 键: string, 值: unknown): void => {
  const 子 = 取或建(签名);
  子.delete(键);
  子.set(键, 值);
  while (子.size > 子项上限) 子.delete(子.keys().next().value!);
};

/** 弹窗打开时先看这份落位有没有算过联合结果：算过就不必摆「计算中」。 */
export const 联合键 = "联合";

/**
 * 签名：方案 + 每个字根的落位 + 配置。
 * 任何一处变（搬字根、改词规则、改码表）签名就变，绝不误用旧数据。
 */
export const 母数据签名原子 = atom((get) =>
  JSON.stringify([get(方案序列号原子), get(决策原子), get(配置原子)]),
);
