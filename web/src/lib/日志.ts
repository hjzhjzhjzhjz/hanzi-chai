/** 全仓唯一的调试输出出口：只在开发构建里打印，生产构建里是空函数。 */
// biome-ignore lint/suspicious/noConsole: 需要一处真正的出口，其余位置一律走这里
const 输出 = console.log;

export const 调试: (...args: unknown[]) => void = import.meta.env.DEV
  ? 输出
  : () => {};
