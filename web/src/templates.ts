import { type Example, 创建方案模板, type 示例配置 } from "hanzi-chai";

export type {
  ClassifierType,
  EncoderTypes,
  Example,
  KeyboardTypes,
  StarterType,
} from "hanzi-chai";

// 懒加载：glob 的**键**在构建期就已知（示例名单同步可得），但 YAML 内容不再 eager
// 打进公共 chunk。只有真正调用 加载示例()/加载示例配置() 的页面才拉取对应异步 chunk。
// 之前 eager:true 把 ~536KB YAML 塞进 Utils 公共 chunk，被几乎所有页面引用（占约三分之二）。
const modules = import.meta.glob("../../examples/*.yaml", {
  import: "default",
}) as Record<string, () => Promise<示例配置>>;

const 名 = (path: string) => path.slice(path.lastIndexOf("/") + 1, -5);

/** 示例 id 名单（同步、零内容开销），供路由门/列表判断「是不是内置示例」。 */
export const 示例名单 = Object.keys(modules).map(名) as Example[];

let 缓存: Promise<Record<Example, 示例配置>> | null = null;
/** 全量示例（首页列表/模板工厂用），多次调用共享同一份 Promise。 */
export function 加载示例(): Promise<Record<Example, 示例配置>> {
  缓存 ??= Promise.all(
    Object.entries(modules).map(
      async ([path, load]) => [名(path), await load()] as const,
    ),
  ).then((es) => Object.fromEntries(es) as Record<Example, 示例配置>);
  return 缓存;
}

/** 单个示例（路由首访水合/重置按钮用），只拉一个 YAML chunk。 */
export async function 加载示例配置(id: string): Promise<示例配置 | undefined> {
  const entry = Object.entries(modules).find(([path]) => 名(path) === id);
  return entry ? await entry[1]() : undefined;
}

/** 模板工厂（新建方案用）：按需加载全量示例后创建。 */
export async function 创建模板() {
  return 创建方案模板(await 加载示例());
}
