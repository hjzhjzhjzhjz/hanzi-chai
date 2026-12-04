/**
 * 用户设置（本机浏览器）
 *
 * 整套程序里属于「用户习惯 / 点过的状态」的东西统一存在这一个 localStorage 键里，
 * 像一个小设置文件：关掉浏览器、重启电脑再打开还是原样；换一个浏览器则各记各的，
 * 互不干扰。这里只放偏好，不放方案配置或计算结果（那些按各自的键存）。
 *
 * 收纳的分区：
 *  - 排序：选重 / 手感 / 预测 / 编码 四张表的多重排序数组
 *  - 点击：编辑决策弹窗里点过之后希望记住的口径、类型
 *  - 洞察外观：编辑决策弹窗调过的宽、高与各表列宽
 *  - 显示顺序：元素页手拖的行顺序（原 chai:elementRowOrder）
 *  - 指标表顺序：统计页三次表平铺顺序（原 chai:metricTableOrder）
 *  - 对照隐藏：统计页各表对照列的显隐（原 chai:metricCompareHidden）
 *
 * 首次读取会把上面几个旧键的内容一次性搬进来并删掉旧键，老用户不用重排一遍。
 */

import {
  写用户文件,
  当前方案id,
  方案目录,
  删用户文件,
  用户数据可用,
  浏览器标识,
  读用户文件,
} from "./用户数据";

export const 排序对象们 = ["选重", "手感", "预测", "编码", "统计二"] as const;export type 排序对象 = (typeof 排序对象们)[number];
export type 排序方向 = "ascend" | "descend";
export interface 排序项 {
  列: string;
  方向: 排序方向;
}

/** 洞察弹窗里点过之后记住的习惯。值用 string 存，避免和别处类型互相依赖。 */
export interface 点击状态 {
  洞察口径?: string;
  洞察类型?: string;
  /** 元素页「透视」最后一次选的口径与指标：刷新后照它去母数据里找子数据。 */
  透视口径?: string;
  透视指标?: string;
}

/** 洞察弹窗的外观习惯：宽 / body 高（缺省=默认 72vh）/ 各表列宽（表名→列 key→像素）。 */
export interface 洞察外观 {
  宽?: number;
  高?: number;
  列宽?: Record<string, Record<string, number>>;
}

interface 用户设置 {
  版本: number;
  排序: Partial<Record<排序对象, 排序项[]>>;
  点击: 点击状态;
  洞察外观: 洞察外观;
  显示顺序: Record<string, unknown>;
  指标表顺序: unknown[];
  对照隐藏: string[];
}

const 存储键 = "chai:userSettings";
const 版本 = 1;

/** 内存里的当前设置：读一次就缓存，改了同时写 localStorage 与「用户数据」目录。 */
let 内存: 用户设置 | null = null;

const 空设置 = (): 用户设置 => ({
  版本,
  排序: {},
  点击: {},
  洞察外观: {},
  显示顺序: {},
  指标表顺序: [],
  对照隐藏: [],
});

/** 老版本把偏好分散在这几个键里，首次启动搬到统一设置后删除。 */
const 旧键映射: [string, keyof 用户设置][] = [
  ["chai:elementRowOrder", "显示顺序"],
  ["chai:metricTableOrder", "指标表顺序"],
  ["chai:metricCompareHidden", "对照隐藏"],
];
const 旧排序键: [string, 排序对象][] = [
  ["chai:elementInsightsSelectionSort", "选重"],
  ["chai:elementInsightsFingeringSort", "手感"],
  ["chai:elementInsightsPredictionSort", "预测"],
];

/** 单个分区做最基本的形状校验，损坏就当这个分区没存过。 */
const 规范 = (原: unknown): 用户设置 => {
  const 结果 = 空设置();
  if (!原 || typeof 原 !== "object") return 结果;
  const 记 = 原 as Record<string, unknown>;
  if (记.排序 && typeof 记.排序 === "object") {
    for (const 对象 of 排序对象们) {
      const 值 = (记.排序 as Record<string, unknown>)[对象];
      if (Array.isArray(值)) 结果.排序[对象] = 值 as 排序项[];
    }
  }
  if (记.点击 && typeof 记.点击 === "object") {
    const 点 = 记.点击 as Record<string, unknown>;
    if (typeof 点.洞察口径 === "string") 结果.点击.洞察口径 = 点.洞察口径;
    if (typeof 点.洞察类型 === "string") 结果.点击.洞察类型 = 点.洞察类型;
    if (typeof 点.透视口径 === "string") 结果.点击.透视口径 = 点.透视口径;
    if (typeof 点.透视指标 === "string") 结果.点击.透视指标 = 点.透视指标;
  }
  if (记.显示顺序 && typeof 记.显示顺序 === "object")
    结果.显示顺序 = 记.显示顺序 as Record<string, unknown>;
  if (Array.isArray(记.指标表顺序)) 结果.指标表顺序 = 记.指标表顺序;
  if (Array.isArray(记.对照隐藏))
    结果.对照隐藏 = 记.对照隐藏.filter((x): x is string => typeof x === "string");
  if (记.洞察外观 && typeof 记.洞察外观 === "object") {
    const 外 = 记.洞察外观 as Record<string, unknown>;
    const 净: 洞察外观 = {};
    if (typeof 外.宽 === "number" && 外.宽 > 0) 净.宽 = 外.宽;
    if (typeof 外.高 === "number" && 外.高 > 0) 净.高 = 外.高;
    if (外.列宽 && typeof 外.列宽 === "object") {
      const 列宽: Record<string, Record<string, number>> = {};
      for (const [表, 值] of Object.entries(外.列宽 as Record<string, unknown>)) {
        if (!值 || typeof 值 !== "object") continue;
        const 干净: Record<string, number> = {};
        for (const [列, v] of Object.entries(值 as Record<string, unknown>))
          if (typeof v === "number" && v > 0) 干净[列] = v;
        列宽[表] = 干净;
      }
      净.列宽 = 列宽;
    }
    结果.洞察外观 = 净;
  }
  return 结果;
};

/** 读整份设置；首次会把旧键搬进来。任何异常都回退到空设置，绝不影响页面。 */
export function 读设置(): 用户设置 {
  if (内存 !== null) return 内存;
  内存 = 从本地读();
  return 内存;
}

/** 从 localStorage 读（原来那套，作为落盘不可用时的兜底）。 */
const 从本地读 = (): 用户设置 => {
  try {
    const 原 = localStorage.getItem(存储键);
    if (原 !== null) {
      const 解析: unknown = JSON.parse(原);
      if (解析 && typeof 解析 === "object" && (解析 as 用户设置).版本 === 版本)
        return 规范(解析);
    }
  } catch {
    // 存储不可用或内容损坏，下面重新建一份
  }
  // 还没有统一文件：把旧键里的习惯搬进来，再落地一次。
  const 迁移后 = 空设置();
  try {
    for (const [旧键, 分区] of 旧键映射) {
      const 值 = localStorage.getItem(旧键);
      if (值 === null) continue;
      const 解析: unknown = JSON.parse(值);
      if (解析 !== null && typeof 解析 === "object")
        (迁移后[分区] as unknown) = 解析;
    }
    for (const [旧键, 对象] of 旧排序键) {
      const 值 = localStorage.getItem(旧键);
      if (值 === null) continue;
      const 解析: unknown = JSON.parse(值);
      // 旧预测表最早存的是单个 {列,方向}，数组才是现在的格式；统一由 读排序 校验
      if (解析 !== null && typeof 解析 === "object")
        迁移后.排序[对象] = (Array.isArray(解析) ? 解析 : [解析]) as 排序项[];
    }
  } catch {
    // 某个旧键坏了就跳过它，不影响其余迁移
  }
  try {
    localStorage.setItem(存储键, JSON.stringify(迁移后));
    // 迁移成功后清掉旧键，避免以后两处不一致
    for (const [旧键] of 旧键映射) localStorage.removeItem(旧键);
    for (const [旧键] of 旧排序键) localStorage.removeItem(旧键);
  } catch {
    // 写不进去也无所谓，本次会话内按迁移后的值用
  }
  return 迁移后;
};

/** 整体写回；调用方给出基于旧值算出的新值。 */
export function 改设置(改: (旧: 用户设置) => 用户设置): void {
  内存 = 规范(改(读设置()));
  try {
    localStorage.setItem(存储键, JSON.stringify(内存));
  } catch {
    // 隐私模式 / 配额不足：本次会话仍用内存里的状态，只是关掉后不保留
  }
  排队落盘();
}

/** 读某张表的排序；没存过返回 null，由调用方决定默认。 */
export function 读排序(对象: 排序对象): 排序项[] | null {
  const 值 = 读设置().排序[对象];
  if (!Array.isArray(值)) return null;
  const 合法 = 值.filter(
    (x): x is 排序项 =>
      !!x &&
      typeof x === "object" &&
      typeof (x as 排序项).列 === "string" &&
      ((x as 排序项).方向 === "ascend" ||
        (x as 排序项).方向 === "descend"),
  );
  // 空数组是「用户主动取消全部排序」，是有效状态，原样返回
  return 合法;
}

export function 写排序(对象: 排序对象, 值: 排序项[]): void {
  改设置((旧) => ({ ...旧, 排序: { ...旧.排序, [对象]: 值 } }));
}

export function 读点击(): 点击状态 {
  return 读设置().点击;
}

export function 写点击(键: keyof 点击状态, 值: string | undefined): void {
  改设置((旧) => {
    const 点击 = { ...旧.点击 };
    if (值 === undefined) delete 点击[键];
    else 点击[键] = 值;
    return { ...旧, 点击 };
  });
}

export function 读显示顺序(): Record<string, unknown> {
  return 读设置().显示顺序;
}

export function 写显示顺序(值: Record<string, unknown>): void {
  改设置((旧) => ({ ...旧, 显示顺序: 值 }));
}

export function 读指标表顺序(): unknown[] {
  return 读设置().指标表顺序;
}

export function 写指标表顺序(值: unknown[]): void {
  改设置((旧) => ({ ...旧, 指标表顺序: 值 }));
}

export function 读对照隐藏(): string[] {
  return 读设置().对照隐藏;
}

export function 写对照隐藏(值: string[]): void {
  改设置((旧) => ({ ...旧, 对照隐藏: 值 }));
}

export function 读洞察外观(): 洞察外观 {
  return 读设置().洞察外观;
}

export function 写洞察外观(改: (旧: 洞察外观) => 洞察外观): void {
  改设置((旧) => ({ ...旧, 洞察外观: 改(旧.洞察外观) }));
}

/**
 * 落盘：用户数据/<方案>/用户习惯.<浏览器>.json
 *
 * 拿不到本地服务（纯静态托管、或还没初始化）时 习惯路径 为 null，一切照旧只走
 * localStorage。写盘做了 300ms 合并，关页面时再补一次。
 */
let 习惯路径: string | null = null;
let 落盘计时: ReturnType<typeof setTimeout> | null = null;

const 排队落盘 = () => {
  if (!习惯路径) return;
  if (落盘计时 !== null) clearTimeout(落盘计时);
  落盘计时 = setTimeout(() => {
    落盘计时 = null;
    if (习惯路径) void 写用户文件(习惯路径, JSON.stringify(读设置()), true);
  }, 300);
};

/** 方案名从方案配置里取，取不到就用 id 当目录名。 */
const 方案名 = (id: string): string => {
  try {
    const 配置 = JSON.parse(localStorage.getItem(id) ?? "null") as {
      info?: { name?: string };
    } | null;
    return 配置?.info?.name?.trim() || id;
  } catch {
    return id;
  }
};

const 当前路径 = async (): Promise<string | null> => {
  if (!(await 用户数据可用())) return null;
  const 方案id = 当前方案id();
  if (!方案id) return null;
  const 目录 = await 方案目录(方案id, 方案名(方案id));
  return `${目录}/用户习惯.${浏览器标识()}.json`;
};

/**
 * 启动时调一次：把「用户数据」目录里的习惯读进内存。
 * 没有文件（第一次用）就把现有的 localStorage 习惯写过去，相当于搬家。
 */
export async function 初始化用户设置(): Promise<void> {
  const 路径 = await 当前路径();
  if (!路径) return;
  习惯路径 = 路径;
  const 文本 = await 读用户文件(路径);
  if (文本 !== null) {
    try {
      内存 = 规范(JSON.parse(文本));
      // 磁盘是准的，同步回 localStorage 供拿不到本地服务时兜底
      try {
        localStorage.setItem(存储键, JSON.stringify(内存));
      } catch {
        // 配额不足就算了
      }
      return;
    } catch {
      // 文件坏了：下面按现有设置重写一份
    }
  }
  void 写用户文件(路径, JSON.stringify(读设置()));
}

/** 换方案时重新读一遍：每个方案目录里是各方案自己的习惯。 */
export async function 重载用户设置(): Promise<void> {
  内存 = null;
  习惯路径 = null;
  await 初始化用户设置();
}

/**
 * 删除某个方案目录下的一个习惯文件。
 *
 * 习惯同时存在磁盘和 localStorage 两处，光删磁盘文件没用：内存里还留着旧习惯，
 * 待落盘的定时器还会把它写回去。所以若删的正是「当前方案 + 当前浏览器」这份，
 * 必须连内存、localStorage、待写定时器一起清掉，并让 习惯路径 失效，
 * 这样页面不刷新也会立刻退回默认习惯（如编码默认按频率降序）。
 *
 * 删别人的历史文件（别的浏览器 / 别的方案）只删磁盘即可，不碰当前会话状态。
 */
export async function 删习惯文件(目录: string, 文件名: string): Promise<void> {
  const 路径 = `${目录}/${文件名}`;
  // 习惯路径 记着当前会话正在用的那份（初始化时由 当前路径() 设好）。
  // 直接比它最准，也不依赖当前路由——存储管理入口在首页，那里 当前方案id() 是空的。
  const 是当前 = 习惯路径 === 路径;

  if (是当前) {
    if (落盘计时 !== null) {
      clearTimeout(落盘计时);
      落盘计时 = null;
    }
    内存 = null;
    习惯路径 = null;
    try {
      localStorage.removeItem(存储键);
    } catch {
      // 存储不可用就跳过，内存已清，本次会话仍退回默认
    }
  }
  await 删用户文件(路径);
}

// 关页面时把合并中的那次写完
if (typeof window !== "undefined")
  window.addEventListener("pagehide", () => {
    if (!习惯路径 || 落盘计时 === null) return;
    clearTimeout(落盘计时);
    落盘计时 = null;
    void 写用户文件(习惯路径, JSON.stringify(读设置()), true);
  });
