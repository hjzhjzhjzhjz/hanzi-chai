import { SearchOutlined } from "@ant-design/icons";
import {
  Button,
  Checkbox,
  Flex,
  Input,
  Modal,
  Pagination,
  Select,
  Typography,
} from "antd";
import { type 元素, 复合体, 字符, 笔画, 解析字形ID, 部件 } from "hanzi-chai";
import { atomWithStorage } from "jotai/utils";
import { useDeferredValue, useMemo, useState } from "react";
import {
  useAtom,
  useAtomValue,
  字库原子,
  字形字符映射原子,
  配置原子,
} from "~/atoms";
import Classifier from "./Classifier";
import { CharacterWithTooltip } from "./Utils";

const 使用康熙部首原子 = atomWithStorage("使用康熙部首", false);
const 使用部首补充原子 = atomWithStorage("使用部首补充", false);
/** 「推荐相似字根」开关：控制 ElementAdder 里 RootRecommendation 的确认气泡是否弹出。
 *  开关本体在元素池的显示选项里，但生效点在编码页的添加按钮——两处共用这一个原子。 */
export const 相似字根推荐原子 = atomWithStorage("相似字根推荐", true);
const 隐藏旧版私用区原子 = atomWithStorage("隐藏旧版私用区", true);

const 字符字形偏好列表 = [
  "显示字符和字形",
  "显示字符和不能被字符唯一对应的字形",
  "仅显示字形",
] as const;

type 字符字形偏好 = (typeof 字符字形偏好列表)[number];

/** 池子项的预计算索引：只跟字库/开关绑定，敲键时不再重算。 */
type 池条目 = 字符池条目 | 字形池条目 | 笔画池条目;
interface 字符池条目 {
  字符: 字符;
  区块: string;
  是私用区: boolean;
  单笔: boolean;
  有数据: boolean;
  /** 在方案 mapping 里占着键：单笔字根用它替代，像 1–6 这种没有字形数据的数字键也要留在池子里。 */
  是映射键: boolean;
  笔顺串: string[];
  名称: string;
}
/** 单笔：1–6 这六个「笔画」元素，卡片上画那一笔的形状，不显示数字。 */
interface 笔画池条目 {
  笔画: 笔画;
  名称: string;
}
interface 字形池条目 {
  字形: 部件 | 复合体;
  单笔: boolean;
  笔顺: string;
  名称: string;
  可被唯一对应: boolean;
}

const 字符字形偏好原子 = atomWithStorage<字符字形偏好>(
  "字符字形偏好",
  "显示字符和不能被字符唯一对应的字形",
);

export default function ElementPool({
  type,
  content,
}: {
  type: string;
  content: 元素[];
}) {
  const [page, setPage] = useState(1);
  const pageSize = 100;
  const [input, setInput] = useState("");
  const 字库 = useAtomValue(字库原子);
  const [isOpen, setOpen] = useState(false);
  /* 十几万个元素过一次筛要三四百毫秒。输入的紧急更新先出字，筛选用延迟值跑：
     键盘回显不再等过滤，筛完再刷新池子。 */
  const 延迟输入 = useDeferredValue(input);
  const 搜索文本 = 延迟输入.trim();
  const 搜索字形ID = /^(?:(?:字形-|0x)[0-9a-f]{1,5}|[0-9a-f]{5})$/i.test(
    搜索文本,
  )
    ? 解析字形ID(搜索文本)
    : undefined;
  const [显示康熙部首, 设置康熙部首] = useAtom(使用康熙部首原子);
  const [显示部首补充, 设置部首补充] = useAtom(使用部首补充原子);
  const [推荐相似字根, 设置推荐相似字根] = useAtom(相似字根推荐原子);
  const [隐藏旧版私用区, 设置隐藏旧版私用区] = useAtom(隐藏旧版私用区原子);
  const [字符字形偏好, 设置字符字形偏好] = useAtom(字符字形偏好原子);
  const 字形字符映射 = useAtomValue(字形字符映射原子);
  const 配置 = useAtomValue(配置原子);
  /* mapping 的键就是方案真正用到的元素。1–6（fi/us/gp/kd/yi/ei）是数字字符，字库里没有
     字形数据，原来和单笔字根一起被过滤掉，键盘上那六个键在池子里根本没有对应的牌。 */
  const 映射键集合 = useMemo(
    () => new Set(Object.keys(配置?.form?.mapping ?? {})),
    [配置],
  );
  /* 过滤只在真正影响结果的东西变了才重算：敲键走延迟值，勾选项、偏好、字库各是一个依赖。
     十几万条池子项里能在「敲键」时变的东西，只有搜索词；其余（区块、私用区、单笔、
     笔顺串、名称、「能否被字符唯一对应」）都跟字库绑死，一次建好索引直接复用。
     原来每敲一个键，都要为每条重查一遍字库、摊一个 Set 和一个数组。 */
  const 索引 = useMemo(() => {
    if (type !== "字根") return undefined;
    const 条目列表: 池条目[] = [];
    for (const 元素 of content) {
      if (元素 instanceof 字符) {
        const 字形列表 = 字库.查询字符的字形(元素) ?? [];
        const 笔顺串: string[] = [];
        let 单笔 = false;
        for (const 字形 of 字形列表) {
          if (字形.标准笔顺.length === 1) 单笔 = true; // 不允许单笔字根
          笔顺串.push(字形.标准笔顺);
        }
        const 名称 = 元素.获取名称();
        条目列表.push({
          字符: 元素,
          区块: 元素.区块(),
          是私用区: 元素.是私用区(),
          单笔,
          有数据: 字库.查询字符(元素) !== undefined,
          是映射键: 映射键集合.has(名称),
          笔顺串,
          名称,
        });
      } else if (元素 instanceof 笔画) {
        条目列表.push({ 笔画: 元素, 名称: 元素.获取名称() });
      } else if (元素 instanceof 部件 || 元素 instanceof 复合体) {
        /* 「能否被字符唯一对应」只看字库，敲键不会改变；原来每键每项都算一次。 */
        let 可被唯一对应 = false;
        const characters = 字形字符映射.get(元素.id);
        if (characters) {
          for (const x of characters) {
            if (x.是私用区()) continue;
            if (字库.查询字符的字形(x)?.length === 1) {
              可被唯一对应 = true;
              break;
            }
          }
        }
        条目列表.push({
          字形: 元素,
          单笔: 元素.标准笔顺.length === 1,
          笔顺: 元素.标准笔顺,
          名称: 元素.name ?? "",
          可被唯一对应,
        });
      }
    }
    return 条目列表;
  }, [content, type, 字库, 字形字符映射, 映射键集合]);

  const filtered = useMemo(() => {
    if (type !== "字根" || !索引) return content;
    /* 与 字符字形过滤器 同口径：两条条件各自独立，命中任一即保留；
       正则写坏了就当没输入（原来也是 try/catch 掉）。 */
    let 笔顺正则: RegExp | undefined;
    if (延迟输入) {
      try {
        笔顺正则 = new RegExp(延迟输入, "u");
      } catch {}
    }
    const 名称 = 延迟输入;
    /* 输入的是某个汉字时，这个名字也算命中它名下的字形；原来每条字形都要重算一次。 */
    const 命中字形ID = new Set<number>();
    if (名称) {
      const 字符数据 = 字库.校验字符(名称);
      if (字符数据?.character) {
        for (const 字形 of 字库.查询字符的字形(字符数据.character) ?? []) {
          命中字形ID.add(字形.id);
        }
      }
    }
    const 结果: 元素[] = [];
    for (const 条 of 索引) {
      if ("笔画" in 条) {
        /* 单笔没有名字可搜，只按数字键或笔画名匹配；它们本来就该常驻池子。 */
        if (名称 === "" || 条.名称.includes(名称)) 结果.push(条.笔画);
        continue;
      }
      if ("字符" in 条) {
        if (字符字形偏好 === "仅显示字形") continue;
        if (!显示康熙部首 && 条.区块 === "kangxi") continue;
        if (!显示部首补充 && 条.区块 === "radicals-sup") continue;
        if (隐藏旧版私用区 && 条.是私用区) continue;
        /* 单笔字根不再进池子，由 mapping 上占键的 1–6 顶替；
           占键的元素即使没有字形数据（数字键）也要留下。 */
        if (条.单笔 && !条.是映射键) continue;
        if (!条.有数据 && !条.是映射键) continue;
        const 笔顺命中 =
          笔顺正则 === undefined || 条.笔顺串.some((串) => 笔顺正则!.test(串));
        const 名称命中 = 名称 !== "" && 条.名称.includes(名称);
        if (笔顺命中 || 名称命中) 结果.push(条.字符);
      } else {
        if (条.单笔) continue;
        // 明确指定 ID 时显示该字形，即使它可被字符唯一对应。
        if (条.字形.id === 搜索字形ID) {
          结果.push(条.字形);
          continue;
        }
        if (
          字符字形偏好 === "显示字符和不能被字符唯一对应的字形" &&
          条.可被唯一对应
        ) {
          continue;
        }
        const 笔顺命中 = 笔顺正则 === undefined || 笔顺正则.test(条.笔顺);
        const 名称命中 =
          名称 !== "" && (条.名称.includes(名称) || 命中字形ID.has(条.字形.id));
        if (笔顺命中 || 名称命中) 结果.push(条.字形);
      }
    }
    return 结果;
  }, [
    索引,
    content,
    type,
    延迟输入,
    字符字形偏好,
    显示康熙部首,
    显示部首补充,
    隐藏旧版私用区,
    搜索字形ID,
    字库,
  ]);
  const range = filtered.slice((page - 1) * pageSize, page * pageSize);
  return (
    <Flex vertical gap="middle" align="center">
      {type === "字根" && (
        <>
          {/* 筛选区收进一块浅底面板：原来是四行居中散排，标签和控件各走各的对齐线，
              换行时「字符字形偏好」还会被挤成两行。 */}
          <Flex
            vertical
            gap="small"
            className="w-full rounded-lg bg-[#fafafa] p-3"
          >
            <div className="grid grid-cols-2 gap-x-4 gap-y-1">
              <Checkbox
                checked={显示康熙部首}
                onChange={(e) => 设置康熙部首(e.target.checked)}
              >
                康熙部首
              </Checkbox>
              <Checkbox
                checked={显示部首补充}
                onChange={(e) => 设置部首补充(e.target.checked)}
              >
                部首补充
              </Checkbox>
              <Checkbox
                checked={推荐相似字根}
                onChange={(e) => 设置推荐相似字根(e.target.checked)}
              >
                推荐相似字根
              </Checkbox>
              <Checkbox
                checked={隐藏旧版私用区}
                onChange={(e) => 设置隐藏旧版私用区(e.target.checked)}
              >
                隐藏旧版私用区
              </Checkbox>
            </div>
            <Flex vertical gap={2}>
              <Typography.Text type="secondary" className="text-xs!">
                字符字形偏好
              </Typography.Text>
              <Select
                className="w-full"
                value={字符字形偏好}
                onChange={(value) => {
                  设置字符字形偏好(value);
                  setPage(1);
                }}
                options={字符字形偏好列表.map((value) => ({
                  value,
                  label: value,
                }))}
              />
            </Flex>
            <Input
              placeholder="输入笔画（12345）、汉字或字形 ID 搜索"
              onChange={(event) => {
                setInput(event.target.value);
                setPage(1);
              }}
              prefix={<SearchOutlined />}
              allowClear
            />
          </Flex>
        </>
      )}
      {type === "笔画" && (
        <>
          <Typography.Text>
            您需要首先将笔画分为若干个类别，然后将代表类别的数字放到键盘上。
          </Typography.Text>
          <Button onClick={() => setOpen(true)}>配置笔画分类</Button>
          <Modal
            open={isOpen}
            title="笔画分类"
            footer={false}
            onCancel={() => setOpen(false)}
          >
            <Classifier />
          </Modal>
        </>
      )}
      {/* 池子固定高度内滚：100 个字根换成别的筛选条件时高度不再跳，
          下面的按键设置和计数也不必跟着上下挪。 */}
      <Flex
        wrap="wrap"
        align="flex-start"
        className="p-2 border border-[#e5e5e5] rounded-lg bg-white w-full max-h-[42vh] overflow-y-auto"
      >
        {range.map((x) => (
          <CharacterWithTooltip key={JSON.stringify(x)} element={x} 可拖拽 />
        ))}
      </Flex>
      {filtered.length > pageSize && (
        <Pagination
          size="small"
          current={page}
          onChange={(page) => {
            setPage(page);
          }}
          showSizeChanger={false}
          total={filtered.length}
          pageSize={pageSize}
        />
      )}
    </Flex>
  );
}
