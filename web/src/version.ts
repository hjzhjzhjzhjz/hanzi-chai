/**
 * 应用版本号和路径工具
 * 在构建时通过 Vite 注入
 */

export const APP_VERSION = import.meta.env.APP_VERSION;

/**
 * 获取允许热更新的固定数据资源路径
 */
export function getDataPath(filename: string): string {
  // 使用 BASE_URL，保证部署在子路径（如 GitHub Pages 的 /hanzi-chai/）时也能取到数据
  return `${import.meta.env.BASE_URL}data/${filename}`;
}
