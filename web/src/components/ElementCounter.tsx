import { Flex, Typography } from "antd";
import {
  二笔,
  type 元素,
  拼音元素,
  是强类型归并,
  笔画,
  结构符元素,
  自定义元素,
} from "hanzi-chai";
import { useAtomValueUnwrapped, 强类型决策原子 } from "~/atoms";

interface Count {
  笔画: number;
  二笔: number;
  字根: number;
  结构: number;
  拼音: number;
}

const 类别列表: (keyof Count)[] = ["笔画", "二笔", "字根", "结构", "拼音"];

function categorizeElement(element: 元素): keyof Count {
  if (element instanceof 笔画) return "笔画";
  if (element instanceof 二笔) return "二笔";
  if (element instanceof 结构符元素) return "结构";
  if (element instanceof 拼音元素 || element instanceof 自定义元素)
    return "拼音";
  return "字根";
}

function countElements(elements: 元素[]): Count {
  const count: Count = { 笔画: 0, 二笔: 0, 字根: 0, 结构: 0, 拼音: 0 };
  for (const element of elements) {
    count[categorizeElement(element)]++;
  }
  return count;
}

export default function ElementCounter() {
  const mapping = useAtomValueUnwrapped(强类型决策原子);
  const allElements = [...mapping.keys()];
  const mainElements = allElements.filter(
    (e) => !是强类型归并(mapping.get(e)!),
  );
  const 主要 = countElements(mainElements);
  const 全部 = countElements(allElements);
  return (
    <Flex vertical gap="small" className="w-full">
      <Typography.Title level={3} className="m-0!">
        元素数量
      </Typography.Title>
      {/* 一张两列表：原来是「主要元素 / 全部元素」各一张居中的 Statistic 卡，
           标签在左、数字飘到别处，两段之间还空了大半屏。 */}
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="text-[#8c8c8c]">
            <th className="pb-1 text-left font-normal">类别</th>
            <th className="pb-1 text-right font-normal">主要</th>
            <th className="pb-1 text-right font-normal">全部</th>
          </tr>
        </thead>
        <tbody>
          {类别列表.map((类别) => (
            <tr key={类别} className="border-t border-[#f0f0f0]">
              <td className="py-1">{类别}</td>
              <td className="py-1 text-right tabular-nums">
                <span className={主要[类别] ? "" : "text-[#bfbfbf]"}>
                  {主要[类别]}
                </span>
              </td>
              <td className="py-1 text-right tabular-nums">
                <span className={全部[类别] ? "" : "text-[#bfbfbf]"}>
                  {全部[类别]}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Flex>
  );
}
