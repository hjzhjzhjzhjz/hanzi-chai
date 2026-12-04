import { Flex, Skeleton } from "antd";
import { Suspense } from "react";
import { ErrorBoundary } from "~/components/Error";
import MetricTable from "~/components/MetricTable";
import { useChaifenTitle } from "~/utils";

/**
 * 三个指标统计表独立成页：编码页不再加载 S2 表格与详情预计算，
 * 进入本页时才按需加载对应的异步 chunk。
 */
export default function Metrics() {
  useChaifenTitle("统计");
  return (
    <Flex vertical gap="middle">
      <ErrorBoundary>
        <Suspense fallback={<Skeleton active />}>
          <MetricTable />
        </Suspense>
      </ErrorBoundary>
    </Flex>
  );
}
