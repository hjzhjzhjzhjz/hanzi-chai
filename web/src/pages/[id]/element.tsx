import { Flex } from "antd";
import ElementPicker from "~/components/ElementPicker";
import Mapping from "~/components/Mapping";
import { useChaifenTitle } from "~/utils";

export default function Element() {
  useChaifenTitle("元素");
  return (
    // 两列顶对齐：右列顶部原来是「标题 + 一整条被拉宽的透视按钮」，
    // 加上 align="flex-start" 后左列的筛选面板和右列标题在同一基线上。
    <Flex gap="large" align="flex-start">
      <ElementPicker />
      <Flex vertical className="min-w-0 flex-1">
        <Mapping />
      </Flex>
    </Flex>
  );
}
