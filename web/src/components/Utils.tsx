import DeleteOutlined from "@ant-design/icons/DeleteOutlined";
import MinusOutlined from "@ant-design/icons/MinusOutlined";
import PlusOutlined from "@ant-design/icons/PlusOutlined";
import type { ColProps, RowProps } from "antd";
import {
  Select as _Select,
  Button,
  Col,
  InputNumber,
  Row,
  Tooltip,
  Upload,
} from "antd";
import {
  二笔,
  type 元素,
  复合体,
  字符,
  type 强类型元素位或编码,
  拼音元素,
  笔画,
  自定义元素,
  部件,
} from "hanzi-chai";
import type { ComponentProps, MouseEventHandler } from "react";
import {
  useAtom,
  useAtomValue,
  字库原子,
  当前元素原子,
  键盘原子,
} from "~/atoms";
import { 通知 } from "~/提示";
import BorderItem from "./BorderItem";
import GlyphView from "./GlyphView";
import Item from "./Item";
import { 刚拖完, 开始池拖拽 } from "./池拖拽";

export const EditorRow = ({ className, ...props }: RowProps) => (
  <Row className={`h-full overflow-y-auto ${className ?? ""}`} {...props} />
);

export const EditorColumn = ({ className, ...props }: ColProps) => (
  <Col
    className={`gutter-row h-full overflow-y-auto flex flex-col px-4 ${className ?? ""}`}
    {...props}
  />
);

export const NumberInput = (({
  className,
  ...props
}: ComponentProps<typeof InputNumber>) => (
  <InputNumber
    className={`w-12! [&_.ant-input-number-input]:px-2! [&_.ant-input-number-input]:py-1! ${className ?? ""}`}
    {...props}
  />
)) as typeof InputNumber;

export const Select = (({
  className,
  ...props
}: ComponentProps<typeof _Select>) => (
  <_Select className={`w-24! ${className ?? ""}`} {...props} />
)) as typeof _Select;

export const Uploader = ({
  action,
  disabled,
  text,
  type,
}: {
  action: (s: string) => void;
  disabled?: boolean;
  text?: string;
  type?: string;
}) => {
  return (
    <Upload
      accept={type ?? ".yaml"}
      customRequest={({ file }) => {
        const reader = new FileReader();
        reader.addEventListener("load", () => {
          const result = reader.result;
          if (typeof result === "string") {
            action(result);
          } else {
            通知.error({
              title: "无法获取文件内容",
            });
          }
        });
        reader.readAsText(file as File);
      }}
      maxCount={1}
      showUploadList={false}
    >
      <Button disabled={disabled}>{text || "导入"}</Button>
    </Upload>
  );
};

interface Click {
  onClick: MouseEventHandler<HTMLElement>;
  disabled?: boolean;
}

export const PlusButton = ({ onClick }: Click) => {
  return (
    <Button
      shape="circle"
      type="text"
      onClick={onClick}
      icon={<PlusOutlined />}
    />
  );
};

export const MinusButton = ({ onClick }: Click) => {
  return (
    <Button
      shape="circle"
      type="text"
      onClick={onClick}
      icon={<MinusOutlined />}
    />
  );
};

export const DeleteButton = ({ onClick, disabled }: Click) => {
  return (
    <Button
      shape="circle"
      type="text"
      danger
      onClick={onClick}
      disabled={disabled}
      icon={<DeleteOutlined />}
    />
  );
};

/** 笔画类别 → 用来显示的笔画字。1 横、2 竖、3 撇、4 点、5 折（乙）、6 复杂折（竖提 ㇙）。 */
const 单笔代表字: Record<string, string> = {
  "1": "一",
  "2": "丨",
  "3": "丿",
  "4": "丶",
  "5": "乙",
  "6": "㇙",
};

export const ElementDisplay = ({
  element,
  hideTypeNames,
  ...rest
}: {
  element: 元素;
  hideTypeNames?: boolean;
} & ComponentProps<"span">) => {
  if (element instanceof 拼音元素 || element instanceof 自定义元素) {
    const text = hideTypeNames ? element.元素 : element.获取名称();
    return <span {...rest}>{text}</span>;
  }
  if (element instanceof 笔画) {
    /* 单笔在方案里用 1–6 表示，但画出来应该是那一笔本身：1 横、2 竖、3 撇、4 点、
       5 折（乙）、6 复杂折（竖提）。取一个有单笔字形的字来渲染，缺字时自动走字形视图。 */
    const 代表字 = 单笔代表字[element.获取名称()];
    const 字符结果 = 代表字
      ? 字符.从码位创建(代表字.codePointAt(0)!)
      : undefined;
    if (字符结果?.ok) {
      return <CharacterDisplay {...rest} character={字符结果.value} />;
    }
    return <span {...rest}>{element.获取名称()}</span>;
  }
  if (element instanceof 二笔) {
    const name = element.获取名称();
    return <span {...rest}>{name}</span>;
  }
  if (element instanceof 字符) {
    return <CharacterDisplay {...rest} character={element} />;
  }
  if (element instanceof 部件 || element instanceof 复合体) {
    return (
      <span {...rest}>
        <GlyphView glyph={element.图形盒子} />
      </span>
    );
  }
  return <span {...rest}>{element.获取名称()}</span>;
};

/**
 * 本机字体能不能把这个字画出来：拿它和一个一定缺字的码位各画一遍，
 * 像素完全一样就说明画的是方框。画布字体跟着全局样式走，判断结果和页面所见一致。
 */
let 缺字画布: HTMLCanvasElement | null = null;
let 缺字字体: string | null = null;
let 方框像素: Uint8ClampedArray | null = null;
const 缺字缓存 = new Map<string, boolean>();
const 字体画不出 = (文本: string): boolean => {
  const 已判 = 缺字缓存.get(文本);
  if (已判 !== undefined) return 已判;
  if (typeof document === "undefined") return false;
  if (!缺字画布) {
    缺字画布 = document.createElement("canvas");
    缺字画布.width = 32;
    缺字画布.height = 32;
  }
  const 上下文 = 缺字画布.getContext("2d", { willReadFrequently: true });
  if (!上下文) return false;
  缺字字体 ??= getComputedStyle(document.body).fontFamily || "sans-serif";
  const 画 = (字: string) => {
    上下文.clearRect(0, 0, 32, 32);
    上下文.font = `24px ${缺字字体}`;
    上下文.fillStyle = "#000";
    上下文.fillText(字, 4, 26);
    return 上下文.getImageData(0, 0, 32, 32).data;
  };
  方框像素 ??= 画("\uFFFE");
  const 本次 = 画(文本);
  let 画不出 = true;
  for (let 位 = 0; 位 < 本次.length; 位++) {
    if (本次[位] !== 方框像素[位]) {
      画不出 = false;
      break;
    }
  }
  缺字缓存.set(文本, 画不出);
  return 画不出;
};

/**
 * 先用文字显示，字体画不出来（显示成方框）时才退回字形。
 * 私用区原来一律直接画字形——那时私用区确实没有字体；现在栈里挂了
 * Yuniversus（U+F400–F8E4 的部件字形），这些码位能直接画出字来，
 * 用字体比用图形清晰、能缩放、能选中，所以让覆盖情况统一决定：
 * 画得出就用字，画不出再退回字形。
 */
export const CharacterDisplay = ({
  character,
  ...rest
}: {
  character: 字符;
} & ComponentProps<"span">) => {
  const 字库 = useAtomValue(字库原子);
  const 图形 = 字库.查询字符的字形(character)?.[0]?.图形盒子;
  const 名称 = character.获取名称();
  const 用字形 = 图形 !== undefined && 字体画不出(名称);
  if (!用字形) {
    return (
      <span {...rest} className={`whitespace-nowrap ${rest.className ?? ""}`}>
        {名称}
      </span>
    );
  }
  return (
    <span {...rest}>
      <GlyphView glyph={图形} />
    </span>
  );
};

export const ElementPositionDisplay = ({
  element,
  index,
}: {
  element: 元素;
  index: number;
}) => {
  const superscripts = "⁰¹²³⁴⁵⁶⁷⁸⁹";
  return (
    <span className="flex flex-nowrap justify-baseline leading-none">
      <ElementDisplay element={element} />
      {index ? superscripts[index] : ""}
    </span>
  );
};

export const CodePositionDisplay = ({
  element,
}: {
  element: 强类型元素位或编码;
}) => {
  if (typeof element === "string") {
    return <span>{element}</span>;
  } else {
    return (
      <ElementPositionDisplay element={element.element} index={element.index} />
    );
  }
};

export const BoxedElementWithTooltip = ({ element }: { element: 元素 }) => {
  const core = (
    <BorderItem
      onClick={() => navigator.clipboard.writeText(element.获取名称())}
    >
      <ElementDisplay element={element} />
    </BorderItem>
  );
  if (element instanceof 字符 && element.是私用区())
    return <Tooltip title={element.获取名称()}>{core}</Tooltip>;
  if (element instanceof 部件 || element instanceof 复合体)
    return <Tooltip title={element.获取名称()}>{core}</Tooltip>;
  return core;
};

export const CharacterWithTooltip = ({
  element,
  可拖拽,
}: {
  element: 元素;
  /** 元素页左侧的字根框：按住可直接拖到右侧映射区，松手就落到那一行的键上。 */
  可拖拽?: boolean;
}) => {
  const keyboard = useAtomValue(键盘原子);
  const { mapping } = keyboard;
  const [currentElement, setElement] = useAtom(当前元素原子);
  const type =
    element === currentElement
      ? "primary"
      : mapping[element.获取名称()]
        ? "link"
        : "default";
  let title: React.ReactNode;
  let text: React.ReactNode;
  if (element instanceof 字符) {
    text = <CharacterDisplay character={element} />;
    title = element.是私用区()
      ? `${element.获取名称()} ${element.十六进制()}`
      : element.十六进制();
  } else if (element instanceof 笔画) {
    /* 池子里的单笔卡片：1–6 是方案内部的笔画编号，显示成那一笔的形状。 */
    text = <ElementDisplay element={element} />;
    title = `笔画 ${element.获取名称()}`;
  } else if (element instanceof 部件 || element instanceof 复合体) {
    text = (
      <span>
        <GlyphView glyph={element.图形盒子} />
      </span>
    );
    title = element.获取名称();
  } else if (typeof element === "string") {
    text = element;
  } else {
    text = element.获取名称();
  }
  const core = (
    <Item
      onClick={() => {
        // 拖完浏览器会补一个 click，别顺手把选中项改了
        if (可拖拽 && 刚拖完()) return;
        setElement(element === currentElement ? undefined : element);
      }}
      onPointerDown={
        可拖拽
          ? (event) => {
              if (event.button !== 0) return;
              开始池拖拽(element, event.nativeEvent);
            }
          : undefined
      }
      style={可拖拽 ? { cursor: "grab", touchAction: "none" } : undefined}
      type={type}
    >
      {text}
    </Item>
  );
  if (!title) return core;
  return <Tooltip title={title}>{core}</Tooltip>;
};

export const Box = ({ children }: { children?: React.ReactNode }) => (
  <div className="border border-black aspect-square min-w-100 min-h-100 max-w-100 max-h-100 text-[348px] leading-none relative z-0">
    {children}
  </div>
);
