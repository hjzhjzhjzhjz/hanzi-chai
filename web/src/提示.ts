import { App, message as 静态消息, notification as 静态通知 } from "antd";
import type { MessageInstance } from "antd/es/message/interface";
import type { NotificationInstance } from "antd/es/notification/interface";

/**
 * 全局提示。
 *
 * antd 6 的 `message.xxx` / `notification.xxx` 静态方法不读 ConfigProvider 的上下文，
 * 主题、层级都按默认值来，弹窗和气泡里的提示还可能被压住；官方建议用
 * `App.useApp()` 拿实例。但调用点散在组件外（`utils.ts`、各种回调和事件处理）里，
 * 挨个取 hook 不现实，所以桥一层：`<提示挂载 />` 挂在 `<App>` 下面把实例记下来，
 * 其他地方照旧写 `消息.success(...)` / `通知.error({ title, description })`。
 *
 * 万一本组件没挂上（比如单独渲染某个页面的测试），退回静态方法，提示不会丢。
 */
let 消息实例: MessageInstance | null = null;
let 通知实例: NotificationInstance | null = null;

export const 提示挂载 = () => {
  const { message, notification } = App.useApp();
  消息实例 = message;
  通知实例 = notification;
  return null;
};

export const 消息: MessageInstance = {
  info: (...args) => (消息实例 ?? 静态消息).info(...args),
  success: (...args) => (消息实例 ?? 静态消息).success(...args),
  error: (...args) => (消息实例 ?? 静态消息).error(...args),
  warning: (...args) => (消息实例 ?? 静态消息).warning(...args),
  loading: (...args) => (消息实例 ?? 静态消息).loading(...args),
  open: (args) => (消息实例 ?? 静态消息).open(args),
  destroy: (key) => (消息实例 ?? 静态消息).destroy(key),
};

export const 通知: NotificationInstance = {
  success: (...args) => (通知实例 ?? 静态通知).success(...args),
  error: (...args) => (通知实例 ?? 静态通知).error(...args),
  info: (...args) => (通知实例 ?? 静态通知).info(...args),
  warning: (...args) => (通知实例 ?? 静态通知).warning(...args),
  open: (...args) => (通知实例 ?? 静态通知).open(...args),
  destroy: (key) => (通知实例 ?? 静态通知).destroy(key),
};
