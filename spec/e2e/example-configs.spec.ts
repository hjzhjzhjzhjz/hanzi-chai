import { expect, it } from "bun:test";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { load } from "js-yaml";

// 构建用的 typescript 7 是原生实现，主入口只导出 version，经典编译器 API 已经不在包里。
// 与其为此长期多装一份 typescript，这里直接调仓库自己的 tsc 命令行：类型来源、模块解析
// 规则都和 `bun run build` 完全一致，只是把诊断解析成「哪个示例文件出错」。
it("内置 YAML 完整符合当前配置类型，不包含被运行时忽略的旧字段", () => {
  const 目录 = new URL("../../examples/", import.meta.url);
  const 文件列表 = readdirSync(目录)
    .filter((name) => name.endsWith(".yaml"))
    .sort();
  const 仓库根 = fileURLToPath(new URL("../../", import.meta.url));
  const 虚拟文件 = fileURLToPath(
    new URL("../../src/__example_contract__.ts", import.meta.url),
  );
  // JSON 不保存 undefined；允许省略类型中值为 undefined 的字段，保留其余严格约束。
  const 源码 = `import type { 配置 } from "./config.js";
type JSON类型<T> = T extends readonly unknown[]
  ? { [K in keyof T]: JSON类型<T[K]> }
  : T extends object
    ? { [K in keyof T as undefined extends T[K] ? never : K]: JSON类型<T[K]> }
      & { [K in keyof T as undefined extends T[K] ? K : never]?: JSON类型<Exclude<T[K], undefined>> }
    : T;
${文件列表.map((name, index) => `const 方案${index} = ${JSON.stringify(load(readFileSync(new URL(name, 目录), "utf8")))} satisfies JSON类型<配置>;`).join("\n")}`;
  const 源码行 = 源码.split("\n");
  writeFileSync(虚拟文件, 源码);
  let 输出 = "";
  try {
    const 结果 = spawnSync(
      process.execPath,
      [
        "x",
        "tsc",
        // tsc 7 在命令行给了文件时，如果当前目录有 tsconfig.json 会直接 TS5112 罢工，
        // 编译不执行但退出码之外没有任何诊断——不加这条就会变成「永远通过」的假绿。
        "--ignoreConfig",
        "--noEmit",
        "--strict",
        "--skipLibCheck",
        "--target",
        "ES2022",
        "--module",
        "Preserve",
        "--moduleResolution",
        "Bundler",
        "--resolveJsonModule",
        "--allowImportingTsExtensions",
        "--types",
        "",
        虚拟文件,
      ],
      { cwd: 仓库根, encoding: "utf8", timeout: 240_000 },
    );
    输出 = `${结果.stdout ?? ""}\n${结果.stderr ?? ""}`;
  } finally {
    rmSync(虚拟文件, { force: true });
  }
  const 错误 = 输出
    .split("\n")
    .filter((行) => 行.includes("__example_contract__.ts("))
    .map((行) => {
      const 匹配 = 行.match(
        /\((\d+),\d+\):\s*(?:error|错误)\s*TS\d+:?\s*(.*)$/,
      );
      if (!匹配) return { file: 虚拟文件, message: 行.trim() };
      const 方案行 = 源码行[Number(匹配[1]) - 1]?.match(/^const 方案(\d+)/);
      return {
        file: 方案行 ? 文件列表[Number(方案行[1])] : 虚拟文件,
        message: 匹配[2]!.trim(),
      };
    });
  expect(错误).toEqual([]);
}, 240_000);
