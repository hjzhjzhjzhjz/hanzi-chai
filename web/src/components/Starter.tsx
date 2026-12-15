import {
  ModalForm,
  ProFormSelect,
  ProFormText,
} from "@ant-design/pro-components";
import { Button } from "antd";
import type { 配置 } from "hanzi-chai";
import { nanoid } from "nanoid";
import { useEffect, useState } from "react";
import { type StarterType, 创建模板 } from "~/templates";

export default function Starter({
  addConfig,
}: {
  addConfig: (id: string, config: 配置) => void;
}) {
  // 模板工厂按需异步加载（示例 YAML 不再进公共 chunk）；打开弹窗时通常已就绪。
  const [工厂, 设工厂] = useState<Awaited<ReturnType<typeof 创建模板>> | null>(
    null,
  );
  useEffect(() => {
    创建模板().then(设工厂);
  }, []);
  const required = [{ required: true }];
  const makeOptions = (types: readonly string[] = []) =>
    types.map((x) => ({ value: x, label: x }));
  return (
    <ModalForm<StarterType>
      layout="horizontal"
      trigger={<Button type="primary">新建</Button>}
      title="方案模板"
      onFinish={async (values) => {
        const f = 工厂 ?? (await 创建模板());
        const config = f.createConfig(values);
        const id = nanoid(9);
        addConfig(id, config);
        return true;
      }}
    >
      <ProFormText name="name" label="方案名称" rules={required} />
      <ProFormSelect
        name="data"
        label="笔画分类预设"
        rules={required}
        options={makeOptions(工厂?.classifierTypes)}
      />
      <ProFormSelect
        name="keyboard"
        label="键盘布局预设"
        rules={required}
        options={makeOptions(工厂?.keyboardTypes)}
      />
      <ProFormSelect
        name="encoder"
        label="编码规则预设"
        rules={required}
        options={makeOptions(工厂?.encoderTypes)}
      />
    </ModalForm>
  );
}
