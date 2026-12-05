import type { 元素 } from "hanzi-chai";

/**
 * 元素池在左、映射表在右，是同一个页面里的两个兄弟节点：池子不在映射表的
 * DndContext 里，所以池子里的「按住拖走」用指针事件自己实现，松手时按坐标
 * 找落在哪一行，再交给映射表注册的处理函数去改决策。
 */

/** 映射表挂载时注册；卸载时返回的函数负责清掉。 */
let 放上键: ((元素: 元素, 键: string) => void) | null = null;
export const 注册池落点 = (处理: (元素: 元素, 键: string) => void) => {
  放上键 = 处理;
  return () => {
    if (放上键 === 处理) 放上键 = null;
  };
};

let 上次拖完 = 0;
/** 拖完浏览器还会补一个 click，池里的「选中」要忽略这一下。 */
export const 刚拖完 = () => Date.now() - 上次拖完 < 300;

/** 移动超过这个距离才算拖，原地按一下仍然是选中。 */
const 起拖距离 = 5;
/** 幽灵放大倍数，跟手搓版的拖拽镜头一致。 */
const 幽灵倍数 = 1.8;

const 找行 = (x: number, y: number) =>
  document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-映射行]") ??
  null;

let 高亮行: HTMLElement | null = null;
const 设高亮 = (行: HTMLElement | null) => {
  if (高亮行 === 行) return;
  if (高亮行) 高亮行.style.outline = "";
  高亮行 = 行;
  if (高亮行) 高亮行.style.outline = "2px solid rgba(22,119,255,.55)";
};

export const 开始池拖拽 = (元素: 元素, 事件: PointerEvent) => {
  if (事件.button !== 0) return;
  const 源 = 事件.currentTarget as HTMLElement | null;
  if (!源) return;
  const 起点 = { x: 事件.clientX, y: 事件.clientY };
  let 幽灵: HTMLElement | null = null;

  const 摆幽灵 = (x: number, y: number) => {
    if (!幽灵) {
      幽灵 = 源.cloneNode(true) as HTMLElement;
      幽灵.style.cssText = [
        "position:fixed",
        "left:0",
        "top:0",
        `width:${源.offsetWidth}px`,
        `height:${源.offsetHeight}px`,
        "transform-origin:50% 50%",
        "pointer-events:none",
        "z-index:2000",
        "opacity:.92",
        "filter:drop-shadow(0 6px 12px rgba(0,0,0,.28))",
      ].join(";");
      document.body.appendChild(幽灵);
    }
    幽灵.style.transform = `translate(${x - 源.offsetWidth / 2}px, ${y - 源.offsetHeight / 2}px) scale(${幽灵倍数})`;
  };

  const 移 = (e: PointerEvent) => {
    if (!幽灵 && Math.hypot(e.clientX - 起点.x, e.clientY - 起点.y) < 起拖距离)
      return;
    摆幽灵(e.clientX, e.clientY);
    设高亮(找行(e.clientX, e.clientY));
  };

  /** 落下：真松手才搬运；pointercancel（滚动/手势被系统接管）只收尾，不落子。 */
  const 收 = (e: PointerEvent, 落下: boolean) => {
    window.removeEventListener("pointermove", 移);
    window.removeEventListener("pointerup", 松手);
    window.removeEventListener("pointercancel", 取消);
    const 行 = 落下 && 幽灵 ? 找行(e.clientX, e.clientY) : null;
    if (幽灵) {
      幽灵.remove();
      幽灵 = null;
      // 只有真拖完才压制紧随其后的 click，取消时点击照常生效
      if (落下) 上次拖完 = Date.now();
    }
    设高亮(null);
    // 只把落点定成这一行的键：行内排第几，交给映射表放到最后。
    if (行 && 放上键) 放上键(元素, 行.dataset.映射行 ?? "");
  };
  const 松手 = (e: PointerEvent) => 收(e, true);
  const 取消 = (e: PointerEvent) => 收(e, false);

  window.addEventListener("pointermove", 移);
  window.addEventListener("pointerup", 松手);
  window.addEventListener("pointercancel", 取消);
};
