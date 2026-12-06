/**
 * 可重复的性能入口：加载示例方案、构建字库、组装、交给 libchai 评估，只打印各阶段耗时，
 * 不写任何输出目录，所以可以反复跑（bench / fast-anything 的 scan、port、verify 都靠它）。
 *
 *   bun scripts/perf-entry.ts [方案名，默认 yustar]
 */
import { readdirSync } from "node:fs";
import {
  本地编码评估,
  获取默认目标,
  读取方案项目,
  运行方案,
} from "../src/index.js";

const 名称 = process.argv[2] ?? "yustar";
const 文件 = `examples/${名称}.yaml`;
const 计时 = <T>(标签: string, f: () => T): T => {
  const t = performance.now();
  const 结果 = f();
  console.log(`${标签}: ${Math.round(performance.now() - t)}ms`);
  return 结果;
};

const 项目 = 计时("读取方案项目", () => 读取方案项目(文件));
const { 输入 } = 计时("运行方案", () => 运行方案(项目.上下文));
const [codes] = 计时("编码评估", () =>
  本地编码评估(输入, 获取默认目标(项目.配置.encoder)),
);
console.log(`条目 ${codes.length}，示例 ${readdirSync("examples").length}`);
