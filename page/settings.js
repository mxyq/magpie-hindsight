const find = id => document.getElementById(id);
let current = {};
let service = "";
let connecting = false;
let restricted = false;
window.addEventListener?.("securitypolicyviolation", event => {
  if (event.effectiveDirective === "connect-src") restricted = true;
});
async function launch() {
  if (connecting) return;
  const port = current.port ?? 3482;
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    find("status").textContent = "已保存的工作台端口无效，请更换端口。";
    find("recovery").open = true;
    return;
  }
  connecting = true;
  find("save-port").disabled = find("open").disabled = true;
  const base = (service || "http://127.0.0.1:" + port).replace(/\/+$/, "");
  find("status").textContent = "正在等待本地工作台 " + base + " …";
  try {
    for (let attempt = 0; attempt < 30; attempt++) {
      try {
        const response = await fetch(base + "/ready", {
          credentials: "omit", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(800)
        });
        if (response.status === 204 && response.headers.get("x-hindsight-workbench") === "ready") {
          location.assign(base + "/workbench");
          return;
        }
      } catch { /* Magpie restarts the plugin host after a settings change. */ }
      await new Promise(resolve => setTimeout(resolve, 400));
      // Some Magpie launchers have connect-src 'none'. Navigation to the
      // declared service still works there. Let plugin handoff settle first.
      if (restricted && attempt >= 4) {
        location.assign(base + "/workbench");
        return;
      }
    }
    find("status").textContent = "工作台 " + base + " 未就绪。请重试，或更换工作台端口。此处不需要填写 API 或 Web 端口。";
    find("recovery").open = true;
    find("direct").hidden = false;
    find("open").textContent = "重试连接";
  } finally {
    connecting = false;
    find("save-port").disabled = find("open").disabled = find("save-key").disabled = false;
  }
}

find("open").addEventListener("click", launch);
find("save-key").addEventListener("click", async () => {
  const apiKey = find("api-key").value.trim();
  if (apiKey.length > 1024 || /\s/.test(apiKey)) {
    find("status").textContent = "API Key 不能包含空白字符，且长度不能超过 1024。";
    return;
  }
  find("save-key").disabled = find("open").disabled = true;
  try {
    current = await magpie.options.get() || {};
    await magpie.options.set({ ...current, api_key: apiKey });
    current.api_key = apiKey;
    await launch();
  } catch {
    find("status").textContent = "保存 API Key 失败，请从 Magpie 重新打开插件。";
    find("save-key").disabled = find("open").disabled = false;
  }
});
find("direct").addEventListener("click", () => {
  const port = current.port ?? 3482;
  if (Number.isInteger(port) && port >= 1024 && port <= 65535)
    location.assign((service || "http://127.0.0.1:" + port).replace(/\/+$/, "") + "/workbench");
});
find("save-port").addEventListener("click", async () => {
  const port = find("port").valueAsNumber;
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    find("status").textContent = "请输入 1024–65535 之间的整数。";
    return;
  }
  find("save-port").disabled = find("open").disabled = true;
  try {
    current = await magpie.options.get() || {};
    await magpie.options.set({ ...current, port });
    current.port = port;
    service = "";
    find("status").textContent = "端口已保存。";
    await launch();
  } catch {
    find("status").textContent = "保存端口失败，请从 Magpie 重新打开插件。";
  } finally {
    find("save-port").disabled = find("open").disabled = false;
  }
});

window.magpie?.ready.then(async () => {
  service = magpie.service;
  current = await magpie.options.get() || {};
  find("port").value = current.port ?? 3482;
  find("api-key").value = current.api_key ?? "";
  find("save-port").disabled = false;
  find("save-key").disabled = false;
  find("open").disabled = false;
  find("status").textContent = "配置已读取。";
  const returning = globalThis.performance?.getEntriesByType("navigation")[0]?.type === "back_forward";
  if (!returning && !new URLSearchParams(location.search).has("recovery")) launch();
}).catch(() => { find("status").textContent = "无法读取插件配置，请从 Magpie 重新打开。"; });
