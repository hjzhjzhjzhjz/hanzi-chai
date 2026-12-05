/**
 * Error doundary page for Analysis & Elment router path.
 */

import { Result } from "antd";
import React from "react";
import { useRouteError } from "react-router";
import ConfigManager from "./ConfigManager";

function BacsErrorResult() {
  return (
    <Result
      status="500"
      title="数据异常"
      subTitle="点击下方的导出按钮，把您的配置反馈给我们。"
      extra={<ConfigManager />}
    />
  );
}

export default function ErrorResult(props: any) {
  const error = useRouteError() as any;
  const 出错 = error ?? props.error;
  if (出错) {
    // 生产构建是压缩过的，光看 message 没法定位；把栈前几行折起来挂着，
    // 反馈时点开截图就能看到是哪个 chunk 哪一行抛的。
    const 栈 = typeof 出错.stack === "string" ? 出错.stack : "";
    return (
      <>
        <p className="text-center">
          捕获到错误：
          <span className="text-red-500"> {出错.message}</span>
        </p>
        {栈 ? (
          <details className="mx-auto max-w-3xl px-4">
            <summary className="cursor-pointer text-xs text-gray-500">
              详细堆栈（反馈问题时请附上）
            </summary>
            <pre className="mt-2 whitespace-pre-wrap break-all text-xs text-gray-500">
              {栈.split("\n").slice(0, 6).join("\n")}
            </pre>
          </details>
        ) : null}
        <BacsErrorResult />
      </>
    );
  }
  return <BacsErrorResult />;
}

export class ErrorBoundary extends React.Component<any, any> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(_error: any) {
    return { hasError: true };
  }

  componentDidCatch(error: any, errorInfo: any) {
    this.setState({ error });
    console.error(error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return <ErrorResult {...this.state} />;
    }
    return this.props.children;
  }
}
