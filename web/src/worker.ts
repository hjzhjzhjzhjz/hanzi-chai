import { 编码评估 } from "hanzi-chai/evaluation";
import init, { Web } from "libchai";

export interface WorkerInput {
  type: "sync" | "encode" | "evaluate" | "optimize";
  data: any;
}

export type WorkerOutput =
  | { type: "success"; result: any }
  | { type: "error"; error: Error }
  | {
      type: "better_solution";
      config: string;
      metric: string;
      score: number;
      index?: number;
    }
  | {
      type: "progress";
      config: string;
      metric: string;
      score: number;
      steps: number;
      temperature: number;
    }
  | { type: "parameters"; t_max?: number; t_min?: number; steps?: number }
  | { type: "elapsed"; time: number }
  | { type: "trial_max"; temperature: number; accept_rate: number }
  | { type: "trial_min"; temperature: number; improve_rate: number };

await init();

// 本 fork 只做纯静态部署：编码与优化全部走本地 wasm。
// 原 CLIENT 模式经 /api 转发到本地进程并用 SSE 监听进度的路径已删除。
self.onmessage = async (event: MessageEvent<WorkerInput>) => {
  const port = event.ports[0]!;
  const data = event.data.data;
  const webInterface = Web.new(port.postMessage.bind(port));
  let result: any;
  try {
    switch (event.data.type) {
      case "encode":
        result = 编码评估(webInterface, data[0], data[1]);
        port.postMessage({ type: "success", result });
        break;
      case "optimize":
        webInterface.sync(data[0]);
        result = webInterface.optimize();
        port.postMessage({ type: "success", result });
        break;
    }
  } catch (error) {
    console.error("Worker处理错误:", error);
    port.postMessage({ type: "error", error });
  } finally {
    webInterface.free();
  }
};
