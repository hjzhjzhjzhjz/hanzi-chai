import { Flex, Skeleton, Typography } from "antd";
import { Suspense } from "react";
import { Navigate } from "react-router";

/**
 * 原「统计一」页已并入「统计二」，这里只留一条重定向，
 * 让旧书签和外部链接仍能落到同一个页面上。
 */
export default function StatisticsRedirect() {
  return (
    <Flex vertical gap="middle">
      <Typography.Paragraph>
        统计一已并入统计页，正在跳转……
      </Typography.Paragraph>
      <Suspense fallback={<Skeleton active />}>
        <Navigate to="../statistics2" replace />
      </Suspense>
    </Flex>
  );
}
