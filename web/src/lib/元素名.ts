import type { 元素 } from "hanzi-chai";

/**
 * 取元素名称，元素本身缺失时退回空串。
 *
 * 词语、元素序列这些数据是从方案、快照、旧本地存储里读回来的，偶尔会混进
 * 一个 undefined（缺字、字典与字库不同步、旧配置里删掉的字根）。
 * 直接 `.获取名称()` 会抛 TypeError 把整页送进错误边界，所以在会碰外来数据的
 * 边界上一律走这里。
 */
export const 元素名 = (元素: 元素 | undefined | null) =>
  元素 ? 元素.获取名称() : "";

/** 把一个词的各字符名拼起来，坏字符按空处理。 */
export const 拼词名 = (词: readonly (元素 | undefined | null)[]) =>
  词.map(元素名).join("");
