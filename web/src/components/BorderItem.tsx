import { Button } from "antd";
import type { ComponentProps } from "react";

/** 带边框的小键位按钮。React 19 起 ref 是普通 prop，不再需要 forwardRef。 */
const BorderItem = ({ className, ...props }: ComponentProps<typeof Button>) => (
  <Button className={`min-w-8! h-8! px-2! ${className ?? ""}`} {...props} />
);

export default BorderItem as typeof Button;
