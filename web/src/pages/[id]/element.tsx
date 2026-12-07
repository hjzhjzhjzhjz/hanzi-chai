import LeftOutlined from "@ant-design/icons/LeftOutlined";
import RightOutlined from "@ant-design/icons/RightOutlined";
import { Flex } from "antd";
import { useCallback, useEffect, useRef, useState } from "react";
import ElementPicker from "~/components/ElementPicker";
import Mapping from "~/components/Mapping";
import { useChaifenTitle } from "~/utils";

/** 左栏宽度和折叠状态都记在本机：它们是纯阅读习惯，跟具体方案无关，所以不带方案序列号。 */
const 存宽键 = "chai:element-split-width";
const 存折叠键 = "chai:element-split-collapsed";
const 默认宽 = 400;
const 最小宽 = 320;
const 最大宽 = 720;
/** 窄屏下右栏再小就没法读行了，左栏让到 240px 为止。 */
const 右栏最小宽 = 460;
const 窄屏最小宽 = 240;
/** 分隔条本身占的宽度（mx-2 两侧 + w-1.5），算左栏上限时要留出来。 */
const 分隔宽 = 22;

function 读宽(): number {
  try {
    const 值 = Number(localStorage.getItem(存宽键));
    if (Number.isFinite(值) && 值 >= 窄屏最小宽 && 值 <= 最大宽) return 值;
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

function 读折叠(): boolean {
  try {
    return localStorage.getItem(存折叠键) === "1";
  } catch {
    return false;
  }
}

function 记折叠(值: boolean) {
  try {
    localStorage.setItem(存折叠键, 值 ? "1" : "0");
  } catch {
    // 同上
  }
}

/** 容器窄的时候把左栏上限压下去，给右栏留够 460px；返回值始终是合法的上下界。 */
function 宽界(容器宽: number): [number, number] {
  if (!容器宽) return [最小宽, 最大宽];
  const 允许最大 = Math.min(最大宽, 容器宽 - 右栏最小宽 - 分隔宽);
  const 下界 = Math.min(最小宽, Math.max(窄屏最小宽, 允许最大));
  return [下界, Math.max(下界, 允许最大)];
}

export default function Element() {
  useChaifenTitle("元素");
  const 容器 = useRef<HTMLDivElement>(null);
  const [容器宽, 设容器宽] = useState(0);
  const [宽, 设宽] = useState(读宽);
  const [折叠, 设折叠] = useState(读折叠);
  /** 拖动过程中的最新值：松手落盘要用它，避免读到 setState 之前的那一版。 */
  const 最新 = useRef(宽);

  // 容器宽度只在换屏时变，用 ResizeObserver 跟住，窄屏才能把左栏一起收窄
  useEffect(() => {
    const 元素 = 容器.current;
    if (!元素) return;
    const 观 = new ResizeObserver(([项]) => {
      if (项) 设容器宽(Math.round(项.contentRect.width));
    });
    观.observe(元素);
    设容器宽(Math.round(元素.getBoundingClientRect().width));
    return () => 观.disconnect();
  }, []);

  const [下界, 上界] = 宽界(容器宽);
  const 显示宽 = Math.min(上界, Math.max(下界, 宽));

  /** 上一次按下的时刻：pointerdown 的 detail 恒为 0、preventDefault 又会掐掉
   *  兼容的 click/dblclick，所以双击只能自己按时间戳判。 */
  const 上次按下 = useRef(0);
  /** 上一次按下之后到底有没有真的拖动过：拖完紧接着再按一下，不该被当成双击复位。 */
  const 上次动过 = useRef(false);
  const 本次动过 = useRef(false);

  const 拖 = useCallback(
    (事件: React.PointerEvent) => {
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
      const 起宽 = 显示宽;
      const [下界, 上界] = 宽界(容器宽);
      const 移 = (ev: PointerEvent) => {
        const 新 = Math.min(
          上界,
          Math.max(下界, Math.round(起宽 + ev.clientX - 起X)),
        );
        本次动过.current = true;
        最新.current = 新;
        设宽(新);
      };
      const 放 = () => {
        window.removeEventListener("pointermove", 移);
        window.removeEventListener("pointerup", 放);
        上次动过.current = 本次动过.current;
        // 只是点了一下没拖，别把旧值写回去
        if (本次动过.current) 记宽(最新.current);
      };
      window.addEventListener("pointermove", 移);
      window.addEventListener("pointerup", 放);
    },
    [容器宽, 显示宽],
  );

  const 切折叠 = () => {
    const 新 = !折叠;
    设折叠(新);
    记折叠(新);
  };

  return (
    // 两栏各自在视口里滚动：原来整页一条滚动条，读到靠下的行时左栏元素池跟着滚走，
    // 既看不见也拖不进来，屏幕上还留一大片空白。
    <div ref={容器} className="flex h-full min-h-0 items-stretch">
      {!折叠 && (
        <div
          className="min-w-0 shrink-0 overflow-y-auto overscroll-contain pr-1"
          style={{ width: 显示宽 }}
        >
          <ElementPicker />
        </div>
      )}
      {/* 命中区 6px 宽（鼠标移上去变左右箭头），中间的线只有 1px；
          用 <hr> 承担 separator 语义，样式全部清空，只留热区和分隔线。
          折叠时刻意留出 20px：展开按钮要完整站在空出来的这一格里，不能压到映射区。 */}
      <div
        className={`group relative mx-2 shrink-0 self-stretch ${
          折叠 ? "w-5" : "w-1.5"
        }`}
      >
        <button
          type="button"
          onClick={切折叠}
          aria-label={折叠 ? "展开元素选择器" : "折叠元素选择器"}
          title={折叠 ? "展开元素选择器" : "折叠元素选择器"}
          className={`absolute left-1/2 top-12 z-10 flex h-6 w-4 -translate-x-1/2 items-center justify-center rounded border border-[#e5e5e5] bg-white text-[10px] text-[#8c8c8c] transition-opacity hover:border-[#1677ff] hover:text-[#1677ff] focus-visible:opacity-100 ${
            折叠 ? "opacity-100" : "opacity-0 group-hover:opacity-100"
          }`}
        >
          {折叠 ? <RightOutlined /> : <LeftOutlined />}
        </button>
        {!折叠 && (
          <hr
            aria-orientation="vertical"
            aria-label="调整元素选择器宽度"
            title="拖动调整宽度，双击恢复默认"
            onPointerDown={拖}
            // Tailwind 的 preflight 给 <hr> 钉了 height: 0，只写 inset-0 撑不满，得显式 h-full
            className="absolute inset-0 m-0 h-full w-full cursor-col-resize border-0 bg-transparent p-0"
          />
        )}
        <div
          className={`pointer-events-none mx-auto h-full w-px bg-[#e5e5e5] transition-all group-hover:w-0.5 group-hover:bg-[#1677ff] ${
            折叠 ? "opacity-0" : ""
          }`}
        />
      </div>
      <Flex
        vertical
        className="h-full min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain"
      >
        <Mapping />
      </Flex>
    </div>
  );
}
