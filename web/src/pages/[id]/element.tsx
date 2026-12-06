import { Flex } from "antd";
import { useCallback, useRef, useState } from "react";
import ElementPicker from "~/components/ElementPicker";
import Mapping from "~/components/Mapping";
import { useChaifenTitle } from "~/utils";

/** 左栏宽度记在本机：它是纯阅读习惯，跟具体方案无关，所以不带方案序列号。 */
const 存宽键 = "chai:element-split-width";
const 默认宽 = 400;
const 最小宽 = 320;
const 最大宽 = 720;

function 读宽(): number {
  try {
    const 值 = Number(localStorage.getItem(存宽键));
    if (Number.isFinite(值) && 值 >= 最小宽 && 值 <= 最大宽) return 值;
  } catch {
    // 隐私模式下读不到就用默认值
  }
  return 默认宽;
}

function 记宽(值: number) {
  try {
    localStorage.setItem(存宽键, String(值));
  } catch {
    // 存储满了或被禁用时静默放弃，不影响本次拖动
  }
}

export default function Element() {
  useChaifenTitle("元素");
  const [宽, 设宽] = useState(读宽);
  /** 拖动过程中的最新值：松手落盘要用它，避免读到 setState 之前的那一版。 */
  const 最新 = useRef(宽);

  /** 上一次按下的时刻：pointerdown 的 detail 恒为 0、preventDefault 又会掐掉
   *  兼容的 click/dblclick，所以双击只能自己按时间戳判。 */
  const 上次按下 = useRef(0);
  /** 上一次按下之后到底有没有真的拖动过：拖完紧接着再按一下，不该被当成双击复位。 */
  const 上次动过 = useRef(false);
  const 本次动过 = useRef(false);

  const 拖 = useCallback((事件: React.PointerEvent) => {
    事件.preventDefault();
    const 现在 = Date.now();
    if (现在 - 上次按下.current < 300 && !上次动过.current) {
      上次按下.current = 0;
      最新.current = 默认宽;
      设宽(默认宽);
      记宽(默认宽);
      return;
    }
    上次按下.current = 现在;
    上次动过.current = false;
    本次动过.current = false;
    const 起X = 事件.clientX;
    const 起宽 = 最新.current;
    const 移 = (ev: PointerEvent) => {
      const 新 = Math.min(
        最大宽,
        Math.max(最小宽, Math.round(起宽 + ev.clientX - 起X)),
      );
      本次动过.current = true;
      最新.current = 新;
      设宽(新);
    };
    const 放 = () => {
      window.removeEventListener("pointermove", 移);
      window.removeEventListener("pointerup", 放);
      上次动过.current = 本次动过.current;
      记宽(最新.current);
    };
    window.addEventListener("pointermove", 移);
    window.addEventListener("pointerup", 放);
  }, []);

  return (
    // 两列顶对齐，中间一道可拖的分栏把手：左栏原来钉死 400px，窄屏下右栏被压得没法看。
    <Flex align="stretch">
      <div className="min-w-0 shrink-0" style={{ width: 宽 }}>
        <ElementPicker />
      </div>
      {/* 命中区 6px 宽（鼠标移上去变左右箭头），中间的线只有 1px；
          用 <hr> 承担 separator 语义，样式全部清空，只留热区和分隔线。 */}
      <div className="group relative mx-2 w-1.5 shrink-0 self-stretch">
        <hr
          aria-orientation="vertical"
          aria-label="调整元素选择器宽度"
          title="拖动调整宽度，双击恢复默认"
          onPointerDown={拖}
          // Tailwind 的 preflight 给 <hr> 钉了 height: 0，只写 inset-0 撑不满，得显式 h-full
          className="absolute inset-0 m-0 h-full w-full cursor-col-resize border-0 bg-transparent p-0"
        />
        <div className="pointer-events-none mx-auto h-full w-px bg-[#e5e5e5] transition-all group-hover:w-0.5 group-hover:bg-[#1677ff]" />
      </div>
      <Flex vertical className="min-w-0 flex-1">
        <Mapping />
      </Flex>
    </Flex>
  );
}
