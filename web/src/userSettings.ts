/** 洞察弹窗里三张表共用的排序状态，各表各记一份。 */
export const 排序对象们 = ["选重", "手感", "预测", "编码", "统计二"] as const;
export type 排序对象 = (typeof 排序对象们)[number];
export type 排序方向 = "ascend" | "descend";
export interface 排序项 {
  列: string;
  方向: 排序方向;
}

/** 洞察弹窗里点过之后记住的习惯。值用 string 存，避免和别处类型互相依赖。 */
export interface 点击状态 {
  洞察口径?: string;
  洞察类型?: string;
  /** 元素页「透视」最后一次选的口径与指标：刷新后照它去缓存里找算过的结果。 */
  透视口径?: string;
  透视指标?: string;
}

/** 洞察弹窗的外观习惯：宽 / 内容区高（缺省 = 视口高度的 72%）。 */
export interface 洞察外观 {
  宽?: number;
  高?: number;
}

interface 用户设置 {
  排序: Partial<Record<排序对象, 排序项[]>>;
  点击: 点击状态;
  洞察外观: 洞察外观;
}

const 键 = "chai:insightSettings";
const 空设置 = (): 用户设置 => ({
  排序: {},
  点击: {},
  洞察外观: {},
});

/** 内存里的一份；读不出来或格式不对就当没存过。隐私模式下写不进去，本次会话内仍可用。 */
let 内存: 用户设置 = 空设置();
try {
  const 原文 = localStorage.getItem(键);
  if (原文) {
    const 值 = JSON.parse(原文) as Partial<用户设置> | null;
    if (值 && typeof 值 === "object")
      内存 = {
        排序: 值.排序 && typeof 值.排序 === "object" ? 值.排序 : {},
        点击: 值.点击 && typeof 值.点击 === "object" ? 值.点击 : {},
        洞察外观:
          值.洞察外观 && typeof 值.洞察外观 === "object" ? 值.洞察外观 : {},
      };
  }
} catch {
  // 读不出来就从头开始
}

const 改设置 = (改: (旧: 用户设置) => 用户设置) => {
  内存 = 改(内存);
  try {
    localStorage.setItem(键, JSON.stringify(内存));
  } catch {
    // 隐私模式 / 配额不足：本次会话仍用内存里的状态，只是关掉后不保留
  }
};

/** 读某张表的排序；没存过返回 null，由调用方决定默认。 */
export function 读排序(对象: 排序对象): 排序项[] | null {
  const 值 = 内存.排序[对象];
  if (!Array.isArray(值)) return null;
  return 值.filter(
    (x): x is 排序项 =>
      !!x &&
      typeof x === "object" &&
      typeof (x as 排序项).列 === "string" &&
      ((x as 排序项).方向 === "ascend" || (x as 排序项).方向 === "descend"),
  );
}

export function 写排序(对象: 排序对象, 值: 排序项[]): void {
  改设置((旧) => ({ ...旧, 排序: { ...旧.排序, [对象]: 值 } }));
}

export function 读点击(): 点击状态 {
  return 内存.点击;
}

export function 写点击(键: keyof 点击状态, 值: string | undefined): void {
  改设置((旧) => {
    const 点击 = { ...旧.点击 };
    if (值 === undefined) delete 点击[键];
    else 点击[键] = 值;
    return { ...旧, 点击 };
  });
}

export function 读洞察外观(): 洞察外观 {
  return 内存.洞察外观;
}

export function 写洞察外观(改: (旧: 洞察外观) => 洞察外观): void {
  改设置((旧) => ({ ...旧, 洞察外观: 改(旧.洞察外观) }));
}
