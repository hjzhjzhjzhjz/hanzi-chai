/**
 * 「用户数据」目录（本机磁盘）。
 *
 * 网页自己不能往任意路径写文件，这里由 存储后端.ts 统一选一条路：
 *   1. 有本地服务（开发/预览、运行版 server.cjs）→ /__userdata，落在程序目录
 *      下的「用户数据」，用户在资源管理器里看得见、拷得走；
 *   2. 没有服务（纯静态托管）→ OPFS，浏览器给的私有磁盘空间，不用授权、不用
 *      指定目录，刷新/重启都在，但用户看不到文件本身；
 *   3. 两条都没有 → 所有调用安静失败，程序退回只用 localStorage —— 用户习惯
 *      还在，只是快照不跨重启。
 *
 * 布局（两条后端的相对路径完全一致）：
 *   用户数据/
 *     字源2.0/                     每个 yaml 方案一个目录
 *       方案.json                   { id, 名 }
 *       用户习惯.<浏览器>.json      不同浏览器各一份
 *       快照/<签名>.json            最近若干份联合结果
 */

import {
  后端列,
  后端删,
  后端写,
  后端读,
  后端剩余,
  存储可用,
  type 目录项,
} from "~/存储后端";

export type { 目录项 };

/** 本地服务或 OPFS 至少有一个能用。只探一次。 */
export function 用户数据可用(): Promise<boolean> {
  return 存储可用();
}

export async function 读用户文件(路径: string): Promise<string | null> {
  return 后端读(路径);
}

export async function 写用户文件(
  路径: string,
  文本: string,
  保持 = false,
): Promise<boolean> {
  return 后端写(路径, 文本, 保持);
}

export async function 删用户文件(路径: string): Promise<void> {
  await 后端删(路径);
}

export async function 列用户目录(路径: string): Promise<目录项[]> {
  return 后端列(路径);
}

/** 目录所在存储的剩余字节；拿不到返回 null。 */
export async function 磁盘剩余(): Promise<number | null> {
  return 后端剩余();
}

/** 浏览器名：同一个磁盘上不同浏览器的习惯文件要分开。 */
const 浏览器名 = (): string => {
  const ua = navigator.userAgent;
  if (/Quark/i.test(ua)) return "夸克";
  if (/Edg\//.test(ua)) return "Edge";
  if (/OPR\//.test(ua)) return "Opera";
  if (/Firefox\//.test(ua)) return "Firefox";
  if (/Chrome\//.test(ua)) return "Chrome";
  return "浏览器";
};

/** 每台机器上的每个浏览器一个稳定标识：浏览器名 + 首次生成时留下的随机尾巴。 */
export function 浏览器标识(): string {
  const 键 = "chai:浏览器标识";
  try {
    const 旧 = localStorage.getItem(键);
    if (旧) return 旧;
    const 新 = `${浏览器名()}-${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(键, 新);
    return 新;
  } catch {
    return 浏览器名();
  }
}

/** 文件名里不能出现的字符一律换掉，免得不同系统上建不出目录。 */
const 净名 = (s: string): string =>
  s
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+$/, "") || "方案";

/** 方案 id → 它在本目录下的目录名，解析一次就记住。 */
const 目录缓存 = new Map<string, string>();

export async function 方案目录(方案id: string, 方案名: string): Promise<string> {
  const 已记 = 目录缓存.get(方案id);
  if (已记) return 已记;
  // 先按 id 找：改过方案名也还是同一个目录，不会另起一个
  const 目录们 = await 列用户目录("");
  for (const 项 of 目录们) {
    if (!项.目录) continue;
    const 文本 = await 读用户文件(`${项.名}/方案.json`);
    if (文本 === null) continue;
    try {
      const 记 = JSON.parse(文本) as { id?: string };
      if (记.id === 方案id) {
        目录缓存.set(方案id, 项.名);
        if (记.id && 项.名 !== 净名(方案名 || 方案id))
          void 写用户文件(
            `${项.名}/方案.json`,
            JSON.stringify({ id: 方案id, 名: 方案名 }, null, 1),
          );
        return 项.名;
      }
    } catch {
      // 坏文件跳过
    }
  }
  const 净 = 净名(方案名 || 方案id);
  // 名字被别的方案占了就带上 id，两个方案不能混进一个目录
  const 结果 = 目录们.some((x) => x.目录 && x.名 === 净) ? 净名(`${净}_${方案id}`) : 净;
  void 写用户文件(
    `${结果}/方案.json`,
    JSON.stringify({ id: 方案id, 名: 方案名 }, null, 1),
  );
  目录缓存.set(方案id, 结果);
  return 结果;
}

/** 当前路由里的方案 id（`#/<id>/...` 或 `/<id>/...`）。 */
export function 当前方案id(): string {
  const 哈希 = location.hash;
  if (哈希.startsWith("#/")) return 哈希.slice(2).split("/")[0] ?? "";
  return location.pathname.split("/")[1] ?? "";
}
