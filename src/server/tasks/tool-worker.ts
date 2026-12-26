import { getQuickJS } from "quickjs-emscripten";
import { parentPort, workerData } from "node:worker_threads";

const vm = (await getQuickJS()).newContext();
try {
  vm.runtime.setMemoryLimit(8 * 1024 * 1024);
  vm.runtime.setMaxStackSize(256 * 1024);
  const deadline = Date.now() + 500;
  vm.runtime.setInterruptHandler(() => Date.now() >= deadline);
  const input = vm.newString(workerData.input);
  vm.setProp(vm.global, "girdi", input);
  input.dispose();
  const result = vm.evalCode(workerData.code, "gorev.js", { type: "global" });
  if (result.error) {
    result.error.dispose();
    parentPort!.postMessage(null);
  } else {
    const value = result.value;
    try {
      const text = vm.typeof(value) === "string" ? vm.getString(value) : null;
      parentPort!.postMessage(text && text.length <= 100_000 ? text : null);
    } finally { value.dispose(); }
  }
} finally { vm.dispose(); }
