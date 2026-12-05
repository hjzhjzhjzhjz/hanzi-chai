/**
 * 表格的列宽调整。
 *
 * 列头右边缘有一道看不见的把手（鼠标移上去变成左右箭头），按住拖动改宽度，
 * 松手后记进本机 localStorage，下次打开还是这个宽度。
 * 宽度为 0 的列表示「跟着单元格走」，也就是没有固定宽度。
 *
 * 移植自手搓优化界面版（chai-system-dev）。原版把宽度记在统一的用户设置文件里；
 * 这里没有那套文件，改为按「方案 + 表」各自记一个 localStorage 键。
 */

import { useAtomValue } from "jotai";
import { type ReactNode, useCallback, useRef, useState } from "react";
import { 方案序列号原子 } from "~/atoms";

const 存储前缀 = "chai:columnWidth:";

const 读取 = (键: string): Record<string, number> => {
  try {
    const 原文 = localStorage.getItem(键);
    const 值 = 原文 ? JSON.parse(原文) : {};
    return 值 && typeof 值 === "object" ? (值 as Record<string, number>) : {};
  } catch {
    return {};
  }
};

const 写入 = (键: string, 值: Record<string, number>) => {
  try {
    localStorage.setItem(键, JSON.stringify(值));
  } catch {
    // 存储满了或被禁用时静默放弃，不影响本次拖动
  }
};

export const 用列宽 = (表: string, 默认: Record<string, number>) => {
  const 方案 = useAtomValue(方案序列号原子);
  const 键 = `${存储前缀}${方案}:${表}`;
  const [覆盖, set覆盖] = useState<Record<string, number>>(() => 读取(键));
  /** 拖动过程中的最新值：落盘时用它，避免读到 setState 之前的那一版。 */
  const 最新 = useRef(覆盖);

  /** 这一列该有多宽；0 表示不设宽度，让内容自己撑。 */
  const 宽 = (列: string) => 覆盖[列] ?? 默认[列] ?? 0;

  const 拖 = useCallback(
    (列: string, 事件: React.PointerEvent) => {
      事件.preventDefault();
      事件.stopPropagation();
      const 格 = (事件.currentTarget as HTMLElement).closest("th");
      const 起X = 事件.clientX;
      const 起宽 = 格?.getBoundingClientRect().width ?? 宽(列) ?? 96;
      const 移 = (ev: PointerEvent) => {
        const 新 = Math.max(48, Math.round(起宽 + ev.clientX - 起X));
        const 下 = { ...最新.current, [列]: 新 };
        最新.current = 下;
        set覆盖(下);
      };
      const 放 = () => {
        window.removeEventListener("pointermove", 移);
        window.removeEventListener("pointerup", 放);
        写入(键, 最新.current);
      };
      window.addEventListener("pointermove", 移);
      window.addEventListener("pointerup", 放);
    },
    [键],
  );

  /** 给列头挂上把手；点击把手不要冒泡到表头的排序按钮。 */
  const 可调 = (
    列: string,
    节点: ReactNode,
    对齐: "左" | "中" | "右" = "左",
  ) => (
    <span
      style={{
        position: "relative",
        display: "flex",
        alignItems: "center",
        width: "100%",
        justifyContent:
          对齐 === "右" ? "flex-end" : 对齐 === "中" ? "center" : "flex-start",
      }}
    >
      {节点}
      <hr
        aria-orientation="vertical"
        aria-label={`调整${列}列宽`}
        onPointerDown={(e) => 拖(列, e)}
        // 点击与按键都不要冒泡到表头的排序按钮
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          // <hr> 自带的边框和外边距全部清掉，只留一道看不见的把手
          border: "none",
          margin: 0,
          padding: 0,
          background: "transparent",
          // 停在单元格右边框上，不超出表格，免得撑出一条横向滚动条
          right: -8,
          width: 14,
          cursor: "col-resize",
          zIndex: 3,
        }}
      />
    </span>
  );

  return { 宽, 可调 };
};
