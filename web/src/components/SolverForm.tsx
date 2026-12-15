import type { ProFormRef } from "@ant-design/pro-components";
import {
  ProForm,
  ProFormDependency,
  ProFormDigit,
  ProFormGroup,
} from "@ant-design/pro-components";
import { Form, Switch } from "antd";
import type { 求解器配置 } from "hanzi-chai";
import { useRef } from "react";
import { useAtom, 求解器原子 } from "~/atoms";

export default function SolverForm() {
  const [metaheuristic, setMetaheuristic] = useAtom(求解器原子);
  // pro-components 3 把表单 ref 类型改名为 ProFormRef
  const formRef = useRef<ProFormRef<求解器配置>>(undefined);
  const defaultParams = {
    t_max: 1.0,
    t_min: 1.0e-6,
    steps: 10000,
  };
  const defaultSerachMethod: NonNullable<求解器配置["search_method"]> = {
    random_move: 0.9,
    random_swap: 0.09,
    random_full_key_swap: 0.01,
  };
  /** 表单不再放「算法」下拉（只有退火一种，放了也换不了），
   *  但 `求解器配置.algorithm` 是必填字段，提交时补回去。 */
  const 提交 = (values: 求解器配置) =>
    setMetaheuristic({ ...values, algorithm: "SimulatedAnnealing" });
  return (
    <ProForm<求解器配置>
      title="求解算法"
      formRef={formRef}
      initialValues={metaheuristic}
      onFinish={async (values) => 提交(values)}
      layout="horizontal"
      onValuesChange={(_, values) => 提交(values)}
      submitter={false}
    >
      <ProFormGroup>
        <ProFormDigit label="保存进度" name="report_after" width="xs" />
        <ProFormDigit label="更新间隔" name="update_interval" width="xs" />
        <ProFormDependency name={["parameters"]}>
          {({ parameters }) => (
            <Form.Item label="自动调参">
              <Switch
                checked={parameters === undefined}
                onChange={(value) => {
                  formRef?.current?.setFieldValue(
                    "parameters",
                    value ? undefined : defaultParams,
                  );
                  formRef?.current?.submit();
                }}
              />
            </Form.Item>
          )}
        </ProFormDependency>
      </ProFormGroup>
      <ProFormDependency name={["parameters"]}>
        {({ parameters }) =>
          parameters !== undefined && (
            <ProFormGroup title="参数">
              <ProFormDigit
                label="最高温"
                name={["parameters", "t_max"]}
                width="xs"
                rules={[{ required: true }]}
              />
              <ProFormDigit
                label="最低温"
                name={["parameters", "t_min"]}
                width="xs"
                rules={[{ required: true }]}
              />
              <ProFormDigit
                label="步数"
                name={["parameters", "steps"]}
                width="xs"
                rules={[{ required: true }]}
              />
            </ProFormGroup>
          )
        }
      </ProFormDependency>
      <ProFormDependency name={["search_method"]}>
        {({ search_method }) => (
          <>
            <Form.Item label="自动移动">
              <Switch
                checked={search_method === undefined}
                onChange={(value) => {
                  formRef?.current?.setFieldValue(
                    "search_method",
                    value ? undefined : defaultSerachMethod,
                  );
                  formRef?.current?.submit();
                }}
              />
            </Form.Item>
            {search_method !== undefined ? (
              <ProFormGroup title="移动方式">
                <ProFormDigit
                  label="随机移动"
                  name={["search_method", "random_move"]}
                  width="xs"
                  rules={[{ required: true }]}
                />
                <ProFormDigit
                  label="随机交换"
                  name={["search_method", "random_swap"]}
                  width="xs"
                  rules={[{ required: true }]}
                />
                <ProFormDigit
                  label="随机整键交换"
                  name={["search_method", "random_full_key_swap"]}
                  width="xs"
                  rules={[{ required: true }]}
                />
              </ProFormGroup>
            ) : null}
          </>
        )}
      </ProFormDependency>
    </ProForm>
  );
}
