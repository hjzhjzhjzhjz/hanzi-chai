import { Button, Space } from "antd";
import type { 元素 } from "hanzi-chai";
import { atom, useAtomValue, useSetAtom } from "jotai";
import {
  ElementInsightsDialog,
  type 洞察类型,
  洞察类型们,
} from "./ElementInsights";

/** 现在要弹出洞察的字根与入口页签；空表示没弹。 */
export const 洞察目标原子 = atom<{ 元素: 元素; 类型: 洞察类型 } | null>(null);

/** 「编辑决策」气泡里的三个入口：选重 / 手感 / 预测。 */
export const 洞察按钮组 = ({ 元素 }: { 元素: 元素 }) => {
  const 设 = useSetAtom(洞察目标原子);
  return (
    <Space size={4}>
      {洞察类型们.map((类型) => (
        <Button key={类型} size="small" onClick={() => 设({ 元素, 类型 })}>
          {类型}
        </Button>
      ))}
    </Space>
  );
};

/**
 * 弹窗挂在页面这一层，而不是跟着「编辑决策」气泡走：
 * 弹窗盖在页面上，点弹窗里的东西时气泡会认为自己被点到了外面而关闭，
 * 挂在气泡里的弹窗就会跟着一起消失。
 */
export const 洞察弹窗宿主 = () => {
  const 目标 = useAtomValue(洞察目标原子);
  const 设 = useSetAtom(洞察目标原子);
  if (!目标) return null;
  return (
    <ElementInsightsDialog
      // 换字根就重新挂载，别让上一份结果留在窗口里；
      // 只换入口（选重/手感/预测）不重挂，弹窗里选的口径才不会被重置
      key={目标.元素.获取名称()}
      element={目标.元素}
      类型={目标.类型}
      onClose={() => 设(null)}
    />
  );
};
