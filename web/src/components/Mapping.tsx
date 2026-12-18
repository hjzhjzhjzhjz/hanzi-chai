import DeleteOutlined from "@ant-design/icons/DeleteOutlined";
import MoreOutlined from "@ant-design/icons/MoreOutlined";
import {
  type CollisionDetection,
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { arrayMove } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  Alert,
  Button,
  Checkbox,
  Divider,
  Flex,
  Input,
  List,
  Popconfirm,
  Popover,
  Select,
  Typography,
} from "antd";
import {
  type 元素,
  可打印字符列表,
  type 图形盒子,
  type 字库,
  type 字形,
  字符,
  type 强类型安排描述,
  type 强类型广义安排,
  type 强类型非归并安排,
  type 强类型非空安排,
  拼音元素,
  是强类型归并,
  是部件,
  生成笔画路径,
  读取表格,
  默认分类器,
} from "hanzi-chai";
import { atomWithStorage } from "jotai/utils";
import { sortBy } from "lodash-es";
import { type ComponentProps, memo, useEffect, useState } from "react";
import {
  useAtom,
  useAtomValue,
  useAtomValueUnwrapped,
  useMapAddAtom,
  useMapRemoveAtom,
  useSetAtom,
  全部合法元素原子,
  决策图原子,
  基本信息原子,
  字库原子,
  字根显示顺序原子,
  字母表原子,
  强类型决策与决策空间原子,
  强类型决策原子,
  强类型决策空间原子,
  强类型线性化决策原子,
  当前元素原子,
  显示决策原子,
  显示翻转决策原子,
  显示顺序原子,
  编码类型原子,
  选重色原子,
} from "~/atoms";
import { 元素名 } from "~/lib/元素名";
import { 选重淡色 } from "~/selection";
import { exportTSV } from "~/utils";
import { 通知 } from "~/提示";
import MappingSpace, { RulesForm } from "./MappingSpace";
import SelectionInsightMenu from "./SelectionInsight";
import {
  BoxedElementWithTooltip,
  CodePositionDisplay,
  DeleteButton,
  ElementDisplay,
  Uploader,
} from "./Utils";
import ValueEditor from "./Value";
import { 注册池落点 } from "./池拖拽";
import { 洞察弹窗宿主, 洞察按钮组 } from "./洞察入口";

export const ElementDetail = ({
  element,
  onClose,
}: {
  element: 元素;
  onClose: () => void;
}) => {
  const addMapping = useMapAddAtom(强类型决策原子);
  const removeMapping = useMapRemoveAtom(强类型决策原子);
  const mapping = useAtomValueUnwrapped(强类型决策原子);
  const 决策图 = useAtomValueUnwrapped(决策图原子);
  const affiliates = 决策图.获取被归并元素(element);
  const alphabet = useAtomValue(字母表原子);
  const { 笔画列表 } = useAtomValueUnwrapped(全部合法元素原子);
  const keys = mapping.get(element)!;

  // 将修改先保存在本地，而非立即触发 addMapping。
  // 如此，用户可以调整多个编码而不会每次都刷新字根表
  const [currentValue, setCurrentValue] = useState<强类型非空安排>(keys);
  const [otherValue, setOtherValue] = useState<强类型非空安排>(
    是强类型归并(keys) ? alphabet[0]! : { element: 笔画列表[0]! },
  );

  // 只有在用户点击「确定」时才更新字根表
  const handleConfirm = () => {
    if (currentValue === null) {
      if (affiliates.length === 0) {
        removeMapping(element);
        onClose();
      } else {
        通知.error({ title: "无法删除有归并关系的元素" });
      }
    } else {
      addMapping(element, currentValue);
      onClose();
    }
  };

  const handleDelete = () => {
    const referenced: 元素[] = [];
    for (const [k, v] of mapping) {
      if (是强类型归并(v)) {
        if (v.element === element) referenced.push(k);
      } else if (Array.isArray(v)) {
        if (v.some((x) => typeof x === "object" && x.element === element))
          referenced.push(k);
      }
    }
    if (referenced.length === 0) {
      removeMapping(element);
      onClose();
    } else {
      通知.error({
        title: (
          <span>
            无法删除元素，因为元素被其他元素引用：
            {referenced.map((x) => (
              <ElementDisplay key={x.获取名称()} element={x} />
            ))}
          </span>
        ),
      });
    }
  };

  if (!element) return null;

  return (
    <Flex vertical gap="middle">
      <Flex gap="small" align="center">
        <BoxedElementWithTooltip element={element} />
        <ValueEditor
          value={currentValue}
          onChange={(newValue) => {
            setCurrentValue(newValue as 强类型非空安排);
          }}
          isCurrent
        />
        <Button onClick={handleConfirm}>确定</Button>
        <洞察按钮组 元素={element} />
        <DeleteButton onClick={handleDelete} disabled={affiliates.length > 0} />
      </Flex>
      <Flex align="center" gap="small">
        或改为：
        <ValueEditor
          value={otherValue}
          onChange={(newValue) => {
            setOtherValue(newValue as 强类型非空安排);
          }}
          isCurrent
        />
        <Button
          onClick={() => {
            addMapping(element, otherValue);
            onClose();
          }}
        >
          确定
        </Button>
      </Flex>
      <Divider size="small" />
      <RulesForm element={element} />
    </Flex>
  );
};

export const ElementLabelWrapper = ({
  $shouldHighlight,
  className,
  ...props
}: { $shouldHighlight: boolean } & ComponentProps<"span">) => (
  <span
    className={`items-baseline cursor-pointer leading-none py-2 px-0 rounded-sm hover:bg-[#ddd] ${
      $shouldHighlight
        ? "bg-[#91caff] [outline:3px_solid_#1677ff]!"
        : "bg-transparent outline-none"
    } ${className ?? ""}`}
    {...props}
  />
);

export const AdjustableElementGroup = ({
  element,
  value,
  displayMode,
  /** 左上角的来源标记：2 = 引用首码（只借一段码位），卡片形态下显示成小角标。 */
  标记,
}: {
  element: 元素;
  value: 强类型非归并安排;
  displayMode?: boolean;
  标记?: string;
}) => {
  const 决策图 = useAtomValueUnwrapped(决策图原子);
  const affiliates = 决策图.获取被归并元素(element);
  const currentElement = useAtomValue(当前元素原子);
  const mappingSpace = useAtomValueUnwrapped(强类型决策空间原子);
  const isOptional = (e: 元素) =>
    mappingSpace.get(e)?.some((x) => x.value === null) ?? false;
  /** 选重透视给每个字根算的色：只有开了透视才有内容。 */
  const 选重色表 = useAtomValue(选重色原子);
  const 透视样式 = (e: 元素) => {
    const 色 = 选重色表.get(e.获取名称());
    if (!色) return undefined;
    return { color: isOptional(e) ? 选重淡色(色) : 色 };
  };
  const rest = value.slice(1);
  const [openPopover, setOpenPopover] = useState(false);
  const [openAffiliatePopover, setOpenAffiliatePopover] = useState<
    Map<元素, boolean>
  >(new Map());

  /** 映射区里每个字根是一张卡片：上面字形、下面码位，边界靠底色而不是靠猜间距。
   *  displayMode 是拆分、图示页复用的紧凑形态，仍走原来的单行。 */
  const 卡片 = !displayMode;

  /** 归并子的点击行为：点开它自己的决策编辑，和主根一致。 */
  const 归并子 = (from: 元素, to: 元素, 小: boolean) => (
    <Popover
      key={`${from.获取名称()}-${to.获取名称()}`}
      title="编辑决策"
      trigger="click"
      open={openAffiliatePopover.get(from) ?? false}
      onOpenChange={(open) =>
        setOpenAffiliatePopover(
          new Map([...openAffiliatePopover, [from, open]]),
        )
      }
      content={
        <ElementDetail
          element={from}
          onClose={() =>
            setOpenAffiliatePopover(
              new Map([...openAffiliatePopover, [from, false]]),
            )
          }
        />
      }
    >
      <ElementLabelWrapper
        $shouldHighlight={from === currentElement}
        className={
          小
            ? /* 卡片形态下把整体归并的别名做成琥珀色小标签：和灰蓝的码位、黑色的主根
                 一眼分开，同时 py-0! + leading-[12px]! 让它正好占满 h-3 那一行，不撑高卡片。
                 选中态沿用 ElementLabelWrapper 的高亮底，不再盖自己的底色。 */
              `px-1! py-0! text-[11px] leading-[12px]! text-[#b45309] ${
                from === currentElement
                  ? ""
                  : "rounded-[3px]! bg-[#fff3e0]! ring-1 ring-[#ffd591] ring-inset hover:bg-[#ffe8c4]!"
              }`
            : "text-[0.85em]"
        }
      >
        {/* 拆分/图示页还是原来的内联形态，那里保留 3 上标 */}
        {!displayMode && !小 && <sup title="整体归并">3</sup>}
        <ElementDisplay
          key={from.获取名称()}
          hideTypeNames={displayMode}
          element={from}
          className={
            !displayMode && isOptional(from)
              ? "text-[#9d9d9d]"
              : 小
                ? "text-[#b45309]"
                : "text-black"
          }
        />
      </ElementLabelWrapper>
    </Popover>
  );

  return (
    <div
      className={
        卡片
          ? "relative flex min-h-[34px] min-w-11 flex-col items-center justify-center rounded-md bg-[#f7f9fc] px-1.5 py-1 ring-1 ring-[#e6eaf2] ring-inset transition-[background-color,box-shadow,border-color] hover:bg-[#eaf1ff] hover:shadow-[0_1px_3px_rgba(35,66,120,0.10)] hover:ring-[#c9dcff]"
          : "flex"
      }
    >
      {/* 主根与码位之间的极淡分隔：绝对定位不占高度，12.5px 归并子也不会被这条线压到顶 */}
      {卡片 && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-1.5 bottom-[17px] h-px bg-[#eef1f6]"
        />
      )}
      {卡片 && 标记 && (
        <span
          title="引用首码：只借一段码位，其余码位是自己的"
          className="absolute left-0.5 top-0.5 rounded bg-[#e5e9f0] px-1 text-[9px] leading-[12px] text-[#77808f]"
        >
          {标记}
        </span>
      )}
      <Flex align="center" gap={2} className={卡片 ? "text-[15px]" : undefined}>
        <Popover
          title="编辑决策"
          trigger="click"
          open={openPopover}
          onOpenChange={setOpenPopover}
          content={
            <ElementDetail
              element={element}
              onClose={() => setOpenPopover(false)}
            />
          }
        >
          <ElementLabelWrapper
            $shouldHighlight={element === currentElement}
            className={卡片 ? "py-0.5!" : undefined}
          >
            <ElementDisplay
              element={element}
              hideTypeNames={displayMode}
              className={
                !displayMode && isOptional(element)
                  ? "text-[#9d9d9d]"
                  : "text-black"
              }
              style={displayMode ? undefined : 透视样式(element)}
            />
          </ElementLabelWrapper>
        </Popover>
        {/* displayMode 下没有卡片，归并子只能跟在主根后面 */}
        {!卡片 && affiliates.map(({ from, to }) => 归并子(from, to, false))}
        {
          /* 第二码及之后的编码：缩一号、调灰、等宽，跟字根拉开层次。
           原来编码和字根同号同色贴在一起，一行几十个字根时「高𠄎𠄎」读不出边界。
           卡片形态下码位单独占一行，这里就不再内联。 */
          !卡片 && rest.length > 0 && (
            <span className="flex items-baseline pl-1 text-[0.78em] leading-none text-[#6b6b6b] tracking-tight">
              {typeof rest === "string"
                ? rest
                : rest.map((x, i) => {
                    return <CodePositionDisplay key={i} element={x} />;
                  })}
            </span>
          )
        }
      </Flex>
      {/* 码位固定占一行：有没有第二码的卡片一样高，横向才排得齐。
          归并子跟码位同一行、同样小一号——它们不占键位，和码位一样属于附注，
          既不该跟主根抢上面那行，也不值得为它多开一行（多开一行整表高 50%）。 */}
      {卡片 && (
        <span className="mt-px flex h-3 items-center justify-center gap-1 text-[11.5px] leading-none text-[#59677a]">
          {rest.length > 0 ? (
            typeof rest === "string" ? (
              rest
            ) : (
              rest.map((x, i) => <CodePositionDisplay key={i} element={x} />)
            )
          ) : (
            <span className="text-transparent">·</span>
          )}
          {affiliates.length > 0 && (
            /* 竖线后面的就是归并子：位置本身已经说明「并入主根、不占键位」，
               不必每个卡片再挂一个 3 角标。说明挪到整组的悬停提示里。 */
            <span
              className="flex items-center gap-1"
              title="竖线后是整体归并的别名：并入主根，不占键位"
            >
              <span className="h-[10px] w-px shrink-0 bg-[#b9c4d4]" />
              {affiliates.map(({ from, to }) => 归并子(from, to, true))}
            </span>
          )}
        </span>
      )}
    </div>
  );
};

interface ImportResult {
  success: number;
  unknownKeys: string[];
  unknownValues: string[];
}

const ImportResultAlert = ({
  success,
  unknownKeys,
  unknownValues,
}: ImportResult) => {
  const successFeedback = `${success} 个字根已导入。`;
  const unknownKeysFeedback = `${
    unknownKeys.length
  } 个字根无法被系统识别：${unknownKeys.join("、")}。`;
  const unknownValuesFeedback = `${
    unknownValues.length
  } 个字根的键位无法被系统识别：${unknownValues.join(", ")}。`;
  return (
    <Alert
      showIcon
      closable
      type="warning"
      message="导入完成"
      description={
        <>
          <p>{successFeedback}</p>
          {unknownKeys.length > 0 && <p>{unknownKeysFeedback}</p>}
          {unknownValues.length > 0 && <p>{unknownValuesFeedback}</p>}
        </>
      }
    />
  );
};

const MappingUploader = ({
  setImportResult,
}: {
  setImportResult: (a: any) => void;
}) => {
  const repertoire = useAtomValue(字库原子);
  const mapping = useAtomValueUnwrapped(强类型决策原子);
  const setMapping = useSetAtom(强类型决策原子);
  const mappingType = useAtomValue(编码类型原子);
  const alphabet = useAtomValue(字母表原子);
  return (
    <Uploader
      action={(result) => {
        const record = new Map<元素, string>();
        const tsv = 读取表格(result);
        const unknownKeys: string[] = [];
        const unknownValues: string[] = [];
        for (const line of tsv) {
          const [key, value] = line;
          if (key === undefined || value === undefined) continue;
          const ch = repertoire.校验字符(key)?.character;
          if (!ch) {
            unknownKeys.push(key);
            continue;
          }
          const glyphs = repertoire.查询字符的字形(ch);
          if (glyphs === undefined || ch.是私用区()) {
            unknownKeys.push(key);
            continue;
          }
          let isSingleStroke = false;
          for (const glyph of glyphs) {
            if (是部件(glyph) && glyph.获取笔画序列(默认分类器).length === 1) {
              unknownKeys.push(key);
              isSingleStroke = true;
              break;
            }
          }
          if (isSingleStroke) continue;
          if (Array.from(value).some((x) => !alphabet.includes(x))) {
            unknownValues.push(key);
            continue;
          }
          record.set(ch, value.slice(0, mappingType));
        }
        setMapping(new Map([...mapping, ...record]));
        setImportResult({
          success: record.size,
          unknownKeys,
          unknownValues,
        });
      }}
      text="导入键盘映射"
      type=".txt"
    />
  );
};

/**
 * 导出时第一列该写什么。
 *
 * 卡片上元素是画出来的：字符写字，部件和复合体画 SVG。可导出的是纯文本，
 * 这两类原来只能写内部编号（字形-f0107），拿去用的人根本不知道是哪个字形。
 * 所以先按字库反查「共用这个字形的字」，查不到再退到字形自带的名字（春字头、
 * 鼠字底这类），都没有才保留编号。
 */
const 是私用区字符 = (文本: string): boolean => {
  const 码位列表 = [...文本];
  if (码位列表.length !== 1) return false;
  const 码位 = 码位列表[0]!.codePointAt(0)!;
  return (
    (码位 >= 0xe000 && 码位 <= 0xf8ff) ||
    (码位 >= 0xf0000 && 码位 <= 0xffffd) ||
    (码位 >= 0x100000 && 码位 <= 0x10fffd)
  );
};

/** 基本区 U+4E00–U+9FFF：这些字随便哪台机器都画得出；扩展 A/B 与私用区不保证。 */
const 是基本区 = (字符: 字符) => {
  const 码位 = 字符.toNumber();
  return 码位 >= 0x4e00 && 码位 <= 0x9fff;
};

const 取导出文本 = (元素: 元素, 反查: () => Map<string, string>): string => {
  const 编号 = 元素.获取名称();
  /* 普通字符、拼音元素、笔画、结构符本来就写得出字，直接用；剩下带编号的
     （部件、复合体、以及建模为私用区的字形）才需要找它的字。 */
  if (!编号.startsWith("字形-")) {
    return 元素 instanceof 字符 ? String.fromCodePoint(元素.toNumber()) : 编号;
  }
  const 反向 = 反查().get(编号);
  if (反向 !== undefined && !是私用区字符(反向)) return 反向;
  const 名字 = (元素 as { name?: string }).name;
  if (名字 && !是私用区字符(名字)) return 名字;
  return 编号;
};

const MappingExporter = () => {
  const flatMapping = useAtomValueUnwrapped(强类型线性化决策原子);
  const 字库 = useAtomValue(字库原子);
  return (
    <Button
      onClick={() => {
        const 反查 = () => 构建反查表([...flatMapping.keys()], 字库);
        exportTSV(
          [...flatMapping].map(([k, v]) => [取导出文本(k, 反查), v]),
          "键盘映射.txt",
        );
      }}
    >
      导出键盘映射
    </Button>
  );
};

/** 反查表按需构建：只记导出里真正用到的编号，凑齐就停，125k 个字不用扫完。 */
const 构建反查表 = (码表: 元素[], 字库: 字库): Map<string, string> => {
  const 表 = new Map<string, string>();
  const 待查 = new Map<number, string>();
  for (const k of 码表) {
    const 编号 = k.获取名称();
    if (编号.startsWith("字形-")) {
      待查.set(Number.parseInt(编号.slice(3), 16), 编号);
    }
  }
  for (const [码位, 数据] of 字库) {
    if (待查.size === 0) break;
    if (码位 >= 0xe000 && 码位 <= 0xf8ff) continue;
    if (码位 >= 0xf0000 && 码位 <= 0xffffd) continue;
    for (const { id } of 数据.final_glyphs ?? []) {
      const 编号 = 待查.get(id);
      if (编号 === undefined) continue;
      待查.delete(id);
      表.set(编号, String.fromCodePoint(码位));
    }
  }
  return 表;
};

const 转义HTML = (文本: string) =>
  文本
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** 一个字形的内联 SVG：和 GlyphView 同一套笔画路径与视窗，只是吐字符串。 */
const 字形SVG = (盒子: 图形盒子, 尺寸 = 30) => {
  const { strokeWidth, viewBox } = 盒子.确定笔画粗细和视窗(false);
  const 路径 = 生成笔画路径(盒子.获取笔画列表());
  return `<svg viewBox="${viewBox}" width="${尺寸}" height="${尺寸}"><g fill="none" stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="square">${路径
    .map((d) => `<path d="${d}"/>`)
    .join("")}</g></svg>`;
};

/**
 * 可读版码表。屏幕上的映射区本来就是可读的：字符写字，部件和复合体画笔画图。
 * 但「导出键盘映射」是纯文本，私用区码点和「字形-f0107」这类编号一落进 txt
 * 就又变回方框与黑话。所以另出这份 HTML：同一份映射、同一个顺序，画不出来的
 * 那些直接嵌笔画 SVG，打印、贴文档、发给人都不会丢字。
 */
const MappingHTMLExporter = () => {
  const flatMapping = useAtomValueUnwrapped(强类型线性化决策原子);
  const 字库 = useAtomValue(字库原子);
  const 基本信息 = useAtomValue(基本信息原子);
  const 取盒子 = (元素: 元素) => {
    if (元素 instanceof 字符) {
      return 字库.查询字符的字形(元素)?.[0]?.图形盒子;
    }
    /* 只有部件和复合体带笔画盒子；拼音、笔画、结构符这类本来就能写成字。 */
    return "图形盒子" in 元素 ? (元素 as 字形).图形盒子 : undefined;
  };
  return (
    <Button
      onClick={() => {
        const 反查 = 构建反查表([...flatMapping.keys()], 字库);
        let 私用区数 = 0;
        let 编号数 = 0;
        const 分组 = new Map<string, string[]>();
        for (const [k, v] of flatMapping) {
          const 码 = typeof v === "string" ? v : "";
          const 名称 = 取导出文本(k, () => 反查);
          const 盒子 = 取盒子(k);
          let 图形: string;
          let 是笔画图 = false;
          let 注 = "";
          if (k instanceof 字符 && !k.是私用区() && 是基本区(k)) {
            /* 基本区的字写字最清楚；扩展区和私用区没人保证打开者装了字体，一律画图。 */
            图形 = `<span class="t">${转义HTML(名称)}</span>`;
          } else if (盒子) {
            图形 = 字形SVG(盒子);
            是笔画图 = true;
          } else {
            图形 = `<span class="t">${转义HTML(名称)}</span>`;
          }
          /* 「字形-56922的黑形」是字形自带的真名，只有纯十六进制的才算没名字的编号。 */
          const 是纯编号 = /^字形-[0-9a-f]+$/.test(名称);
          if (是纯编号) {
            编号数++;
            const 名字 = (k as { name?: string }).name;
            注 = 名字 && !是私用区字符(名字) ? 名字 : "";
          } else if (k instanceof 字符 && k.是私用区()) {
            私用区数++;
            /* 十六进制() 自带「U+」前缀，别再拼一次。 */
            注 = k.十六进制();
          } else if (!(k instanceof 字符)) {
            /* 部件名前面带「字形-xxx的」只是生成时的前缀，小字里只留「黑形」这种有用的部分。 */
            注 = 名称.replace(/^字形-[0-9a-f]+的?/, "");
          }
          const 键 = [...码][0] ?? "·";
          const 格 = `<figure class="c${是笔画图 ? " p" : ""}" title="${转义HTML(名称)} ${转义HTML(码)}${是笔画图 ? "（笔画合成）" : ""}">${图形}<b>${转义HTML(码) || "·"}</b>${注 ? `<i>${转义HTML(注)}</i>` : ""}</figure>`;
          const 组 = 分组.get(键);
          if (组) 组.push(格);
          else 分组.set(键, [格]);
        }
        const 信息 = 基本信息 as { name?: string; version?: string };
        const 标题 =
          `${信息.name ?? "方案"} ${信息.version ?? ""} 键盘映射`.trim();
        const 日期 = new Date().toLocaleDateString("zh-CN");
        const 正文 = [...分组]
          .map(
            ([键, 格们]) =>
              `<h2>${转义HTML(键)}<small>${格们.length}</small></h2><div class="grid">${格们.join("")}</div>`,
          )
          .join("");
        const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${转义HTML(标题)}</title>
<style>
body{margin:24px;font:14px/1.5 -apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;color:#1f2733;background:#fff}
h1{font-size:20px;margin:0 0 4px}
.meta{color:#6b7688;font-size:12px;margin-bottom:14px}
.note{background:#f7f9fc;border:1px solid #e6eaf2;border-radius:6px;padding:8px 10px;font-size:12px;color:#4f5b6b;margin-bottom:18px}
h2{font-size:14px;margin:20px 0 8px;color:#41506b;border-bottom:1px solid #eef1f6;padding-bottom:4px}
h2 small{color:#8a94a6;font-weight:400;margin-left:6px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(52px,1fr));gap:4px}
.c{margin:0;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:46px;padding:3px 2px;border-radius:6px;background:#f7f9fc;box-shadow:inset 0 0 0 1px #e6eaf2}
.c.p{position:relative;background:#f4f8ff;box-shadow:inset 0 0 0 1px #dbe5f5}
/* 笔画合成图的记号：右上角一枚「画」小标。图上没有任何字符信息可以核对，
   这一枚标就是告诉读者「这是拼出来的形状，不是字库里的字」。 */
.c.p::after{content:"画";position:absolute;top:1px;right:2px;font-size:8.5px;line-height:1;color:#6a83ae;background:#e6eefc;border-radius:2px;padding:1px 1.5px}
.c svg{display:block;color:#111}
.c .t{font-size:20px;line-height:30px;height:30px}
.c b{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:11.5px;font-weight:400;color:#59677a;line-height:1.3}
.c i{font-style:normal;font-size:9px;color:#8a94a6;max-width:60px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
@media print{body{margin:8mm}.c{break-inside:avoid}h2{break-after:avoid}}
</style></head><body>
<h1>${转义HTML(标题)}</h1>
<div class="meta">共 ${flatMapping.size} 条 · 生成于 ${日期}</div>
<div class="note">每个格子上是字形、下面是码。<b>右上角带「画」的格子是笔画合成图</b>：私用区字符（${私用区数} 条）、「字形-」编号（${编号数} 条）以及基本区外的扩展字，普通字体画不出来，这里改用字库里现成的笔画拼合。没有标的格子是字体直接写出来的字。</div>
${正文}
</body></html>`;
        const blob = new Blob([html], { type: "text/html;charset=utf-8" });
        const a = document.createElement("a");
        a.download = "键盘映射-可读版.html";
        const url = window.URL.createObjectURL(blob);
        a.href = url;
        a.click();
        window.URL.revokeObjectURL(url);
      }}
    >
      导出码表（可读版）
    </Button>
  );
};

const PUAExporter = () => {
  const mapping = useAtomValueUnwrapped(强类型决策原子);
  return (
    <Button
      onClick={() => {
        const 私用区字符列表 = [...mapping.keys()].filter(
          (x) => x instanceof 字符 && x.是私用区(),
        ) as 字符[];
        私用区字符列表.sort((a, b) => a.toNumber() - b.toNumber());
        const tsv: string[][] = [];
        for (const 字符 of 私用区字符列表) {
          tsv.push([字符.获取名称(), 字符.十六进制()]);
        }
        exportTSV(tsv, "PUA 映射.txt");
      }}
    >
      导出 PUA 映射
    </Button>
  );
};

const LegacyPUAUpdater = () => {
  const repertoire = useAtomValue(字库原子);
  const { 决策, 决策空间 } = useAtomValueUnwrapped(强类型决策与决策空间原子);
  const setMapping = useSetAtom(强类型决策原子);
  const setMappingSpace = useSetAtom(强类型决策空间原子);

  let hasLegacyPUA = false;
  for (const key of [...决策.keys(), ...决策空间.keys()]) {
    if (key instanceof 字符 && key.是私用区()) {
      hasLegacyPUA = true;
      break;
    }
  }

  const convertElement = (element: 元素): 元素 => {
    if (element instanceof 字符 && element.是私用区()) {
      const glyphs = repertoire.查询字符的字形(element);
      if (glyphs && glyphs.length > 0) {
        return glyphs[0]!;
      }
    }
    return element;
  };
  const convertValue = (value: 强类型广义安排): 强类型广义安排 => {
    if (typeof value === "string" || value === null) {
      return value;
    } else if (是强类型归并(value)) {
      return { element: convertElement(value.element) };
    } else {
      return value.map((x) => {
        if (typeof x === "object" && x !== null && "element" in x) {
          return { ...x, element: convertElement(x.element) };
        } else {
          return x;
        }
      });
    }
  };
  if (!hasLegacyPUA) return null;
  return (
    <Flex align="baseline" gap="small">
      <Button
        type="primary"
        onClick={() => {
          const newMapping = new Map<元素, 强类型非空安排>();
          for (const [key, value] of 决策) {
            newMapping.set(
              convertElement(key),
              convertValue(value) as 强类型非空安排,
            );
          }
          const newMappingSpace = new Map<元素, 强类型安排描述[]>();
          for (const [key, value] of 决策空间) {
            const newValue: 强类型安排描述[] = [];
            for (const desc of value) {
              newValue.push({
                ...desc,
                value: convertValue(desc.value),
                condition: desc.condition?.map((x) => ({
                  ...x,
                  element: convertElement(x.element),
                })),
              });
            }
            newMappingSpace.set(convertElement(key), newValue);
          }
          setMapping(newMapping);
          setMappingSpace(newMappingSpace);
        }}
      >
        检测到有旧版 PUA，一键迁移
      </Button>
    </Flex>
  );
};

const MappingHeader = () => {
  const [order, setOrder] = useState("");
  const [char, setChar] = useState<string | undefined>(undefined);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [mappingType, setMappingType] = useAtom(编码类型原子);
  const [alphabet, setAlphabet] = useAtom(字母表原子);
  const [显示手柄, 设显示手柄] = useAtom(拖动手柄原子);
  return (
    <>
      {/* 标题和编辑控件吸顶：映射区有二十多行时，改了编码类型得先滚回顶部，太费事。
          导入导出与 PUA 迁移是一次性操作，留在原位跟着滚，不占常驻高度。 */}
      <div className="sticky top-0 z-20 flex flex-col gap-2 border-b border-[#e6ebf2] bg-white pb-2">
        {/* 透视按钮必须和标题同排：标题栏是 flex column，单摆一个 Button 会被拉成整行宽的横条。 */}
        <Flex align="center" gap="middle">
          <Typography.Title level={3} className="m-0!">
            键盘映射
          </Typography.Title>
          <SelectionInsightMenu />
          {/* 导入导出是一次性操作，原来单占一整行 32px；收进菜单把高度还给列表 */}
          <div className="flex-1" />
          <Popover
            trigger="click"
            placement="bottomRight"
            content={
              <Flex vertical gap="small" className="w-40">
                <MappingUploader setImportResult={setImportResult} />
                <MappingExporter />
                <MappingHTMLExporter />
                <PUAExporter />
              </Flex>
            }
          >
            <Button icon={<MoreOutlined />} aria-label="导入导出">
              导入导出
            </Button>
          </Popover>
        </Flex>
        <Flex align="center" gap="small" wrap="wrap">
          <span className="text-[#666]">编码类型</span>
          <Select
            className="w-24"
            value={mappingType}
            onChange={(event) => setMappingType(event)}
            options={[
              { label: "单编码", value: 1 },
              { label: "双编码", value: 2 },
              { label: "三编码", value: 3 },
              { label: "四编码", value: 4 },
            ]}
          />
          <span className="ml-4 text-[#666]">添加按键</span>
          <Select
            className="w-16"
            value={char}
            onChange={setChar}
            options={可打印字符列表
              .filter((x) => !alphabet.includes(x))
              .map((v) => ({
                label: v,
                value: v,
              }))}
          />
          <Button
            type="primary"
            disabled={char === undefined}
            onClick={() => setAlphabet(alphabet + char)}
          >
            添加
          </Button>
          <Popconfirm
            title="请输入排列顺序"
            description={
              <Input
                value={order}
                onChange={(event) => setOrder(event.target.value)}
              />
            }
            onConfirm={() =>
              setAlphabet(
                sortBy(Array.from(alphabet), (x) => order.indexOf(x)).join(""),
              )
            }
          >
            <Button>自定义排列顺序</Button>
          </Popconfirm>
          <Checkbox
            checked={显示手柄}
            onChange={(e) => 设显示手柄(e.target.checked)}
            style={{ whiteSpace: "nowrap" }}
          >
            拖动排序
          </Checkbox>
        </Flex>
      </div>
      <LegacyPUAUpdater />
      {importResult && <ImportResultAlert {...importResult} />}
    </>
  );
};

type 映射项 = { 元素: 元素; 安排: 强类型非归并安排 };
type 拖动目标 = { 键: string; 根?: string };
type 行顺序 = Record<string, string[]>;
/** 是否显示拖动手柄（字根簇的「拖动 ×根」与行首的「对换 ×键」）。
 *  关掉 = 手柄不渲染，映射顺序只能看不能拖；已存的「行顺序」仍照常显示。 */
const 拖动手柄原子 = atomWithStorage("chai.drag-handle", true);
const 拖动ID = ({ 键, 根 }: 拖动目标) => JSON.stringify([键, 根]);
const 可搬运 = ({ 元素, 安排 }: 映射项) =>
  !(元素 instanceof 拼音元素) && typeof 安排[0] === "string";

const 分簇 = (elements: 映射项[]) => {
  const 簇: 映射项[][] = [];
  for (const 项 of elements) {
    // 翻转决策按引用关系展开，引用首码的元素紧跟其主根。
    if (typeof 项.安排[0] === "string" || !簇.length) 簇.push([项]);
    else 簇.at(-1)!.push(项);
  }
  return 簇;
};

const 簇名 = (簇: 映射项[]) => 元素名(簇[0]?.元素);

function 拖动手柄({
  目标,
  标签,
  children,
  只显示 = false,
}: {
  目标: 拖动目标;
  标签: string;
  children: React.ReactNode;
  /** 只渲染同一个按钮、不挂拖拽（拖动排序关掉时用）：键名还得站在原位，换别的元素会歪。 */
  只显示?: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform } = useDraggable({
    id: 拖动ID(目标),
    data: 目标,
  });
  return (
    <Button
      ref={只显示 ? undefined : setNodeRef}
      size="small"
      type="text"
      aria-label={标签}
      title={标签}
      className={只显示 ? undefined : "touch-none cursor-grab"}
      style={{ transform: CSS.Translate.toString(transform) }}
      {...(只显示 ? {} : attributes)}
      {...(只显示 ? {} : listeners)}
    >
      {children}
    </Button>
  );
}

/** 标签本身也能拖：移动超过 5px 才算拖，原地按一下照旧开「编辑决策」气泡。 */
function 可拖标签({
  目标,
  children,
}: {
  目标: 拖动目标;
  children: React.ReactNode;
}) {
  const { attributes, listeners, setNodeRef } = useDraggable({
    id: `标签-${拖动ID(目标)}`,
    data: 目标,
  });
  return (
    <span
      ref={setNodeRef}
      className="inline-flex touch-none cursor-grab active:cursor-grabbing"
      {...attributes}
      {...listeners}
    >
      {children}
    </span>
  );
}

function 字根簇({ symbol, 簇 }: { symbol: string; 簇: 映射项[] }) {
  // 上游给字根簇加了一个 MenuOutlined 手柄；这里卡片本身就是拖拽把手，
  // 再加一颗按钮会多出 24px 把卡片挤歪，所以「拖动排序」只用来开关能不能拖。
  const 显示手柄 = useAtomValue(拖动手柄原子);
  const 目标 = { 键: symbol, 根: 簇名(簇) };
  const { setNodeRef, isOver } = useDroppable({ id: 拖动ID(目标), data: 目标 });
  const 可拖 = 可搬运(簇[0]!) && 显示手柄;
  return (
    <Flex
      ref={setNodeRef}
      align="center"
      gap={1}
      data-根簇=""
      className={`relative rounded ${isOver ? "outline outline-2 outline-blue-400" : ""}`}
    >
      {簇.map(({ 元素, 安排 }, i) => {
        const 内容 = (
          <AdjustableElementGroup
            element={元素}
            value={安排}
            // 引用首码的标记进了卡片角标，不再是一个悬在卡片外面的上标
            标记={typeof 安排[0] !== "string" ? "2" : undefined}
          />
        );
        return (
          <Flex key={元素.获取名称()} align="center">
            {/* 只给首键那一颗挂拖拽：归并子跟父走，单独拖它会拆散归并关系 */}
            {i === 0 && 可拖 ? <可拖标签 目标={目标}>{内容}</可拖标签> : 内容}
          </Flex>
        );
      })}
    </Flex>
  );
}

const MappingRow = memo(
  ({
    symbol,
    clusters,
    zebra,
  }: {
    symbol: string;
    clusters: 映射项[][];
    /** 隔行浅底：一行动辄几十个字根，跨行扫读时靠底色找齐更省眼。 */
    zebra: boolean;
  }) => {
    const [alphabet, setAlphabet] = useAtom(字母表原子);
    const 显示手柄 = useAtomValue(拖动手柄原子);
    const 目标 = { 键: symbol };
    const { setNodeRef, isOver } = useDroppable({
      id: 拖动ID(目标),
      data: 目标,
    });
    return (
      <Flex
        ref={setNodeRef}
        align="stretch"
        data-映射行={symbol}
        className={`group border-t border-[#ebeff5] min-h-11 hover:bg-[#eef4ff]! ${
          isOver ? "bg-blue-50" : zebra ? "bg-[#fbfcfe]" : ""
        }`}
      >
        {/* 键名单独占一列并贴左边界：行与行的首字根因此对得齐，扫读时不会左右漂。
            键名给了浅底圆角块、字号提到 15px——原来 13px 的字形对着右边二十来个字根，
            分量完全不匹配，扫读时眼睛抓不住行。 */}
        <Flex
          align="center"
          gap={1}
          className="w-16 shrink-0 border-r border-[#eef1f7] pr-1 pl-0.5"
        >
          {/* 只有空键才可能删（有字根时按钮本来就是禁用态），干脆不渲染：
              一行一颗常驻红点，二十几行就是一排噪声。 */}
          {clusters.length === 0 && (
            <Button
              shape="circle"
              size="small"
              type="text"
              danger
              onClick={() =>
                setAlphabet([...alphabet].filter((x) => x !== symbol).join(""))
              }
              icon={<DeleteOutlined />}
              aria-label={`删除键 ${symbol}`}
            />
          )}
          <拖动手柄 目标={目标} 标签={`对换 ${symbol} 行`} 只显示={!显示手柄}>
            <span className="rounded bg-[#eef2fb] px-1 py-0.5 text-[15px] leading-none text-[#25457a]">
              {symbol}
            </span>
          </拖动手柄>
        </Flex>
        {/* 列间距比行内间距大一号：一行里几十个「字根+编码」靠这条缝分组，
            不用再靠数字符形状去猜哪儿是一个字根。 */}
        <Flex
          align="flex-start"
          wrap="wrap"
          className="flex-1 content-start gap-x-2 gap-y-1 px-2 py-1.5"
        >
          {clusters.map((簇) => (
            <字根簇 key={簇名(簇)} symbol={symbol} 簇={簇} />
          ))}
        </Flex>
      </Flex>
    );
  },
);

const 查找落点: CollisionDetection = (args) => {
  const 行拖动 =
    (args.active.data.current as 拖动目标 | undefined)?.根 === undefined;
  const 目标 = {
    ...args,
    droppableContainers: args.droppableContainers.filter(
      (container) =>
        container.id !== args.active.id &&
        (!行拖动 || !container.data.current?.根),
    ),
  };
  if (!args.pointerCoordinates) return closestCenter(目标);
  return pointerWithin(目标).sort(
    (a, b) =>
      Number(
        Boolean(
          目标.droppableContainers.find((x) => x.id === b.id)?.data.current?.根,
        ),
      ) -
      Number(
        Boolean(
          目标.droppableContainers.find((x) => x.id === a.id)?.data.current?.根,
        ),
      ),
  );
};

export default function MappingComponent() {
  // 读的是「冻结」的那一份：洞察弹窗里每搬一次字根，底下这几百个字根标签不会跟着重渲染；
  // 弹窗关掉时它回到活值，页面一次性更新成搬动之后的字根位。写仍然写活原子。
  const 翻转决策 = useAtomValueUnwrapped(显示翻转决策原子);
  const 决策 = useAtomValueUnwrapped(显示决策原子);
  const 设决策 = useSetAtom(强类型决策原子);
  const { 行: 顺序, 组 } = useAtomValue(显示顺序原子);
  const 设显示顺序 = useSetAtom(字根显示顺序原子);
  /** 每行里字根的先后，只影响目视；与洞察弹窗共用同一份本机存储，组内顺序原样保留。 */
  const 设顺序 = (行: 行顺序) => 设显示顺序({ 行, 组 });
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor),
  );
  const 行 = new Map(
    [...翻转决策].map(([键, 元素]) => {
      const 优先 = new Map((顺序[键] ?? []).map((name, i) => [name, i]));
      return [
        键,
        sortBy(分簇(元素), (簇) => 优先.get(簇名(簇)) ?? Infinity),
      ] as const;
    }),
  );

  /** 行名按「显示顺序」取，取不到就按这一行实际的簇序。 */
  const 行名 = (键: string) =>
    顺序[键] ?? (行.get(键) ?? []).map((簇) => 簇名(簇));

  /**
   * 元素池里按住拖出来、落在某一行：把它的首键换成这一行的键，
   * 排在那一行最后。等价于映射区里把这个字根搬到这个键上。
   */
  function 放元素到键(元素: 元素, 键: string) {
    if (!键) return;
    const 名 = 元素.获取名称();
    const 旧键 = [...行].find(([, 簇们]) =>
      簇们.some((簇) => 簇名(簇) === 名),
    )?.[0];
    if (旧键 === 键) return;
    const 现 = 决策.get(元素);
    // 归并子（引用父根的那种）跟父走，不能单独换键
    if (
      现 !== undefined &&
      !(
        typeof 现 === "string" ||
        (Array.isArray(现) && typeof 现[0] === "string")
      )
    ) {
      通知.warning({ title: "这个元素是归并子，不能单独换键" });
      return;
    }
    const 新决策 = new Map(决策);
    新决策.set(
      元素,
      typeof 现 === "string"
        ? 键 + [...现].slice(1).join("")
        : Array.isArray(现)
          ? [键, ...现.slice(1)]
          : 键,
    );
    const 新顺序: 行顺序 = { ...顺序 };
    for (const 旧 of 旧键 ? [旧键] : []) {
      新顺序[旧] = 行名(旧).filter((x) => x !== 名);
    }
    新顺序[键] = [...行名(键).filter((x) => x !== 名), 名];
    设顺序(新顺序);
    设决策(新决策);
  }

  // 元素池拖拽是页面里的兄弟节点，入口从这里注册
  useEffect(() => 注册池落点(放元素到键));

  function 拖动结束({ active, over }: DragEndEvent) {
    const 起点 = active.data.current as 拖动目标 | undefined;
    const 落点 = over?.data.current as 拖动目标 | undefined;
    if (!起点 || !落点 || active.id === over?.id) return;
    const { 键: 原键, 根 } = 起点;
    const { 键: 新键 } = 落点;
    const 原行 = 行.get(原键) ?? [];
    const 新行 = 行.get(新键) ?? [];
    const 新决策 = new Map(决策);
    const 移首键 = ([项]: 映射项[], 键: string) => {
      if (!项 || !可搬运(项)) return;
      const 原 = 项.安排;
      新决策.set(
        项.元素,
        typeof 原 === "string"
          ? 键 + [...原].slice(1).join("")
          : [键, ...原.slice(1)],
      );
    };
    if (根 === undefined) {
      if (原键 === 新键) return;
      const A = 原行.filter(([项]) => 项 && 可搬运(项));
      const B = 新行.filter(([项]) => 项 && 可搬运(项));
      if (!A.length && !B.length) return;
      for (const 簇 of A) 移首键(簇, 新键);
      for (const 簇 of B) 移首键(簇, 原键);
      设顺序({
        ...顺序,
        [原键]: [...B, ...原行.filter((x) => !A.includes(x))].map(簇名),
        [新键]: [...A, ...新行.filter((x) => !B.includes(x))].map(簇名),
      });
      设决策(新决策);
      return;
    }
    const i = 原行.findIndex((簇) => 簇名(簇) === 根);
    const 簇 = 原行[i];
    if (!簇 || !可搬运(簇[0]!)) return;
    const j = 新行.findIndex((项) => 簇名(项) === 落点.根);
    if (原键 === 新键) {
      设顺序({
        ...顺序,
        [原键]: arrayMove(原行, i, j < 0 ? 原行.length - 1 : j).map(簇名),
      });
      return;
    }
    const 目标顺序 = 新行.map(簇名);
    目标顺序.splice(j < 0 ? 目标顺序.length : j, 0, 根);
    移首键(簇, 新键);
    设顺序({
      ...顺序,
      [原键]: 原行.filter((项) => 项 !== 簇).map(簇名),
      [新键]: 目标顺序,
    });
    设决策(新决策);
  }

  return (
    <Flex vertical gap="small">
      <MappingHeader />
      <DndContext
        sensors={sensors}
        collisionDetection={查找落点}
        onDragEnd={拖动结束}
      >
        <List
          dataSource={[...行]}
          renderItem={([key, clusters], index) => (
            <MappingRow
              key={key}
              symbol={key}
              clusters={clusters}
              zebra={index % 2 === 1}
            />
          )}
        />
      </DndContext>
      <MappingSpace />
      <洞察弹窗宿主 />
    </Flex>
  );
}
