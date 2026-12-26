const find = id => document.getElementById(id);
let current = {};
let service = "";
let connecting = false;
let restricted = false;

function normalizeAddress(value) {
  const raw = String(value ?? "").trim();
  if (!raw) throw new Error("请填写记忆库地址（Hindsight 服务地址）。");
  let url;
  try { url = new URL(raw); } catch { throw new Error("记忆库地址不是有效的 URL，例如 https://api.hindsight.ai。"); }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash)
    throw new Error("记忆库地址只能是 http/https 根地址，不能包含账号、查询参数或片段。");
  url.pathname = url.pathname.replace(/\/+$/, "");
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (!loopback && url.protocol === "http:")
    throw new Error("远端记忆库地址请使用 HTTPS（例如 https://api.hindsight.ai）。");
  return { api: url.toString().replace(/\/$/, ""), remote: !loopback };
}

function normalizeBank(value) {
  const bank = String(value ?? "").trim();
  if (!bank) throw new Error("请填写记忆库名称（bank ID）。");
  if (bank.length > 128 || bank === "." || bank === ".." || /[/?#\x00-\x1f\x7f]/.test(bank))
    throw new Error("记忆库名称无效：长度不超过 128，且不能包含 / ? # 或控制字符。");
  return bank;
}

function normalizeKey(value) {
  const apiKey = String(value ?? "").trim();
  if (apiKey.length > 1024 || /[\x00-\x1f\x7f\s]/.test(apiKey))
    throw new Error("API Key 不能包含空白字符，且长度不能超过 1024。");
  return apiKey;
}

function storedReady() {
  try {
    normalizeAddress(current.hindsight_api);
    normalizeBank(current.bank);
    normalizeKey(current.api_key ?? "");
    return true;
  } catch {
    return false;
  }
}
window.addEventListener?.("securitypolicyviolation", event => {
  if (event.effectiveDirective === "connect-src") restricted = true;
});
async function launch() {
  if (connecting) return;
  if (!storedReady()) {
    find("status").textContent = "请先填写记忆库地址和记忆库名称，保存配置后再打开工作台。";
    find("open").disabled = false;
    return;
  }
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
    find("save-port").disabled = find("open").disabled = find("save-config").disabled = false;
  }
}

find("open").addEventListener("click", launch);
find("save-config").addEventListener("click", async () => {
  let form;
  try {
    const address = normalizeAddress(find("hindsight-api").value);
    form = { address, bank: normalizeBank(find("bank").value), apiKey: normalizeKey(find("api-key").value) };
  } catch (error) {
    find("status").textContent = error.message;
    return;
  }
  find("save-config").disabled = find("open").disabled = true;
  try {
    current = await magpie.options.get() || {};
    const next = {
      ...current,
      hindsight_api: form.address.api,
      bank: form.bank,
      api_key: form.apiKey,
      allowRemote: form.address.remote || current.allowRemote === true
    };
    await magpie.options.set(next);
    current = next;
    await launch();
  } catch {
    find("status").textContent = "保存配置失败，请从 Magpie 重新打开插件。";
    find("save-config").disabled = find("open").disabled = false;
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
  find("hindsight-api").value = current.hindsight_api ?? "";
  find("bank").value = current.bank ?? "";
  find("api-key").value = current.api_key ?? "";
  find("save-port").disabled = false;
  find("save-config").disabled = false;
  find("open").disabled = false;
  const returning = globalThis.performance?.getEntriesByType("navigation")[0]?.type === "back_forward";
  if (!storedReady()) {
    find("status").textContent = "请填写记忆库地址和记忆库名称，保存后打开工作台。";
  } else if (!returning && !new URLSearchParams(location.search).has("recovery")) {
    launch();
  } else {
    find("status").textContent = "配置已读取。";
  }
}).catch(() => { find("status").textContent = "无法读取插件配置，请从 Magpie 重新打开。"; });
