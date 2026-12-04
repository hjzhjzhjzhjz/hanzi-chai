/**
 * 本地存储后端：本地服务优先，OPFS 兜底。
 *
 * 网页自己不能往任意磁盘路径写文件。有本地服务时（开发/预览、运行版 server.cjs）
 * 走 /__userdata，文件落在程序目录下的「用户数据」，用户在资源管理器里看得见；
 * 没有服务时（纯静态托管、双击 html）退到 OPFS —— 浏览器给每个站点划的一块私有
 * 磁盘空间，不需要用户授权、不需要指定目录，读写和持久化都由浏览器负责。
 *
 * 只探测一次，整个页面生命周期内固定用同一条后端：避免同一个签名先写进服务、
 * 下次又从 OPFS 读（两边内容可能不一样）。刷新页面会重新探测。
 *
 * 两条后端都不在时安静地返回 null / false，调用方退回 localStorage 与内存快照。
 */

export interface 目录项 {
  名: string;
  目录: boolean;
  大小: number;
  时间: number;
}

export interface 存储后端 {
  读(路径: string): Promise<string | null>;
  写(路径: string, 文本: string, 保持: boolean): Promise<boolean>;
  删(路径: string): Promise<void>;
  列(路径: string): Promise<目录项[]>;
  剩余(): Promise<number | null>;
}

const 前缀 = "/__userdata";

const 编 = (s: string) => encodeURIComponent(s);

/** 把相对路径规范成段；绝对路径、..、反斜杠一律拒绝。 */
const 规范段 = (路径: string): string[] | null => {
  if (路径.startsWith("/") || 路径.includes("\\")) return null;
  const 段们 = 路径.split("/").filter((x) => x !== "" && x !== ".");
  if (段们.some((x) => x === "..")) return null;
  return 段们;
};

/** 后端一：本地服务。路径由服务端负责防越界。 */
const 服务后端: 存储后端 = {
  读: async (路径) => {
    try {
      const r = await fetch(`${前缀}/read?file=${编(路径)}`, { cache: "no-store" });
      return r.ok ? await r.text() : null;
    } catch {
      return null;
    }
  },
  写: async (路径, 文本, 保持) => {
    try {
      const r = await fetch(`${前缀}/write?file=${编(路径)}`, {
        method: "PUT",
        headers: { "Content-Type": "text/plain; charset=utf-8" },
        body: 文本,
        keepalive: 保持 && 文本.length < 60000,
      });
      return r.ok;
    } catch {
      return false;
    }
  },
  删: async (路径) => {
    try {
      await fetch(`${前缀}/delete?file=${编(路径)}`, { method: "POST" });
    } catch {
      // 删不掉就算了
    }
  },
  列: async (路径) => {
    try {
      const r = await fetch(`${前缀}/list?dir=${编(路径)}`, { cache: "no-store" });
      if (!r.ok) return [];
      const j = (await r.json()) as { ok?: boolean; 项?: 目录项[] };
      return j.项 ?? [];
    } catch {
      return [];
    }
  },
  剩余: async () => {
    try {
      const r = await fetch(`${前缀}/disk`, { cache: "no-store" });
      if (!r.ok) return null;
      const j = (await r.json()) as { ok?: boolean; 剩余?: number };
      return j.ok && typeof j.剩余 === "number" ? j.剩余 : null;
    } catch {
      return null;
    }
  },
};

/** 老一点的 TS 的 DOM 声明里 StorageManager 未必带 getDirectory，这里补一个可选方法。 */
type 带OPFS = StorageManager & {
  getDirectory?: () => Promise<FileSystemDirectoryHandle>;
};

/** 后端二：OPFS。路径是相对根目录的一串段，逐级建目录。 */
const 建OPFS后端 = (根: FileSystemDirectoryHandle): 存储后端 => {
  /** 走到路径的父目录；建＝true 时逐级 mkdir。 */
  const 到父 = async (
    段们: string[],
    建: boolean,
  ): Promise<FileSystemDirectoryHandle | null> => {
    let 目 = 根;
    for (let i = 0; i < 段们.length - 1; i++)
      目 = await 目.getDirectoryHandle(段们[i]!, { create: 建 });
    return 目;
  };
  return {
    读: async (路径) => {
      const 段们 = 规范段(路径);
      if (!段们?.length) return null;
      try {
        const 目 = await 到父(段们, false);
        if (!目) return null;
        const 柄 = await 目.getFileHandle(段们[段们.length - 1]!);
        return await (await 柄.getFile()).text();
      } catch {
        return null;
      }
    },
    写: async (路径, 文本) => {
      const 段们 = 规范段(路径);
      if (!段们?.length) return false;
      try {
        const 目 = await 到父(段们, true);
        if (!目) return false;
        const 柄 = await 目.getFileHandle(段们[段们.length - 1]!, { create: true });
        const 流 = await 柄.createWritable();
        await 流.write(文本);
        await 流.close();
        return true;
      } catch {
        return false;
      }
    },
    删: async (路径) => {
      const 段们 = 规范段(路径);
      if (!段们?.length) return;
      try {
        const 目 = await 到父(段们, false);
        if (目) await 目.removeEntry(段们[段们.length - 1]!);
      } catch {
        // 没有就算了
      }
    },
    列: async (路径) => {
      const 段们 = 规范段(路径) ?? [];
      try {
        let 目 = 根;
        for (const 段 of 段们) 目 = await 目.getDirectoryHandle(段);
        const 结果: 目录项[] = [];
        for await (const [名, 柄] of 目.entries()) {
          if (柄.kind === "directory") {
            结果.push({ 名, 目录: true, 大小: 0, 时间: 0 });
            continue;
          }
          try {
            const 文 = await (柄 as FileSystemFileHandle).getFile();
            结果.push({ 名, 目录: false, 大小: 文.size, 时间: 文.lastModified });
          } catch {
            结果.push({ 名, 目录: false, 大小: 0, 时间: 0 });
          }
        }
        return 结果;
      } catch {
        return [];
      }
    },
    剩余: async () => {
      try {
        const 估 = await navigator.storage.estimate();
        if (估.quota === undefined || 估.usage === undefined) return null;
        return 估.quota - 估.usage;
      } catch {
        return null;
      }
    },
  };
};

/** 只探测一次；结果整个页面生命周期不变。 */
let 选中: Promise<存储后端 | null> | null = null;

export function 取后端(): Promise<存储后端 | null> {
  if (选中) return 选中;
  选中 = (async () => {
    try {
      const r = await fetch(`${前缀}/ping`, { cache: "no-store" });
      if (r.ok) {
        const j = (await r.json()) as { ok?: boolean } | null;
        if (j?.ok) return 服务后端;
      }
    } catch {
      // 没有本地服务，试 OPFS
    }
    try {
      const 根 = await (navigator.storage as 带OPFS | undefined)?.getDirectory?.();
      if (根) return 建OPFS后端(根);
    } catch {
      // 浏览器不支持 OPFS（或被禁用），退回无持久化
    }
    return null;
  })();
  return 选中;
}

export async function 存储可用(): Promise<boolean> {
  return (await 取后端()) !== null;
}

export async function 后端读(路径: string): Promise<string | null> {
  const 后端 = await 取后端();
  return 后端 ? 后端.读(路径) : null;
}

export async function 后端写(
  路径: string,
  文本: string,
  保持 = false,
): Promise<boolean> {
  const 后端 = await 取后端();
  return 后端 ? 后端.写(路径, 文本, 保持) : false;
}

export async function 后端删(路径: string): Promise<void> {
  const 后端 = await 取后端();
  if (后端) await 后端.删(路径);
}

export async function 后端列(路径: string): Promise<目录项[]> {
  const 后端 = await 取后端();
  return 后端 ? 后端.列(路径) : [];
}

export async function 后端剩余(): Promise<number | null> {
  const 后端 = await 取后端();
  return 后端 ? 后端.剩余() : null;
}
