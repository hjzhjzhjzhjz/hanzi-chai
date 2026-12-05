import { describe, expect, it } from "bun:test";
import type { 元素 } from "../src/element.js";
import { 字符, 模拟矢量笔画, 解析原始词典 } from "../src/index.js";
import { 反序列化, 下转换, 序列化, 拼词名 } from "../src/utils.js";

describe("Unicode 方法", () => {
  it("基本区汉字判断", () => {
    const char = 字符.从码位创建(0x4e00);
    expect(char.ok).toBeTruthy();
    if (char.ok) {
      expect(char.value.是基本区汉字()).toBeTruthy();
    }
  });

  it("私用区判断", () => {
    const char = 字符.从码位创建(0xe001);
    expect(char.ok).toBeTruthy();
    if (char.ok) {
      expect(char.value.是私用区()).toBeTruthy();
    }
  });
});

describe("数据工具", () => {
  it("根据笔画名称创建默认矢量笔画", () => {
    expect(模拟矢量笔画("横")).toEqual({
      feature: "横",
      start: [0, 0],
      curveList: [{ command: "h", parameterList: [20] }],
    });
    expect(模拟矢量笔画("竖", [10, 30])).toEqual({
      feature: "竖",
      start: [10, 30],
      curveList: [{ command: "v", parameterList: [20] }],
    });
  });
  it("复用命令匹配的已有笔画绘制", () => {
    const 绘制 = { command: "h" as const, parameterList: [80] as [number] };
    expect(模拟矢量笔画("横", [5, 10], [绘制]).curveList[0]).toBe(绘制);
  });
});

describe("词典解析", () => {
  it("解析词典条目", () => {
    const text = [["的", "de5", "100"]];
    expect(解析原始词典(text)).toEqual([
      { 词: "的", 拼音: ["de5"], 频率: 100 },
    ]);
  });
});

describe("码位序列化容错", () => {
  const 假元素 = { 获取名称: () => "口" } as unknown as 元素;

  it("正常元素位照旧拼成「名称.序号」", () => {
    expect(序列化({ element: 假元素, index: 2 })).toBe("口.2");
    expect(序列化("a")).toBe("a");
    expect(序列化(undefined)).toBe("ε");
  });

  it("元素缺失时占位而不是抛错", () => {
    // 旧方案里删掉的字根、界面把空笔画列表首项写进安排，都会造出这种码位
    const 坏码位 = { element: undefined, index: 3 } as never;
    expect(序列化(坏码位)).toBe("?.3");
    expect(下转换(坏码位)).toEqual({ element: "?", index: 3 });
  });

  it("反序列化遇到不存在的字根名返回错误，而不是带 undefined 成功", () => {
    const 映射 = new Map<string, 元素>([["口", 假元素]]);
    expect(反序列化("口.1", 映射)).toEqual({
      ok: true,
      value: { element: 假元素, index: 1 },
    });
    expect(反序列化("没这个名字.1", 映射).ok).toBe(false);
  });

  it("拼词名遇到缺失字符时按空串处理", () => {
    expect(拼词名([假元素, undefined, 假元素])).toBe("口口");
  });
});

