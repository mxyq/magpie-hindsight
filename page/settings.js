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

const bankErrors = {
  unauthorized: "API Key 无效或没有读取记忆库的权限",
  "not-found": "记忆库地址不存在或接口不可用",
  unavailable: "无法连接记忆库地址",
  timeout: "请求超时",
  "rate-limited": "请求过于频繁，请稍后重试",
  "invalid-options": "地址、API Key 或配置无效",
  "unsupported-host": "自动拉取仅支持官方云端 https://api.hindsight.ai 和本机地址，其他地址请手动填写记忆库名称"
};
let loadingBanks = false;
let bankFetchSeq = 0;
let fetchedBanks = [];

function workbenchBase() {
  return (service || "http://127.0.0.1:" + (current.port ?? 3482)).replace(/\/+$/, "");
}

function canFetchBanks() {
  try {
    const address = normalizeAddress(find("hindsight-api").value);
    const apiKey = normalizeKey(find("api-key").value);
    return Boolean(apiKey) || !address.remote;
  } catch {
    return false;
  }
}

function updateBankControls() {
  const button = find("fetch-banks");
  if (button) button.disabled = loadingBanks || !canFetchBanks();
}

function showBankHint(text) {
  find("bank-hint").textContent = text;
}

async function loadBanks() {
  if (loadingBanks) return;
  let form;
  try {
    const address = normalizeAddress(find("hindsight-api").value);
    const apiKey = normalizeKey(find("api-key").value);
    if (!apiKey && address.remote) throw new Error("请先填写 API Key，才能拉取官方云端的记忆库列表。");
    form = { address, apiKey };
  } catch (error) {
    showBankHint(error.message);
    updateBankControls();
    return;
  }
  const seq = ++bankFetchSeq;
  loadingBanks = true;
  updateBankControls();
  showBankHint("正在从 Hindsight 拉取记忆库列表…");
  try {
    const response = await fetch(workbenchBase() + "/launcher/banks", {
      method: "POST", credentials: "omit", cache: "no-store", redirect: "error",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ options: { ...current,
        hindsight_api: form.address.api,
        api_key: form.apiKey,
        allowRemote: form.address.remote || current.allowRemote === true,
        allowInsecureHttp: current.allowInsecureHttp === true } }),
      signal: AbortSignal.timeout(9000)
    });
    if (!response.ok) throw Object.assign(new Error("本地服务不可用"), { code: "unavailable" });
    const data = await response.json();
    if (seq !== bankFetchSeq) return;
    if (!Array.isArray(data.banks)) {
      const code = typeof data.error === "string" ? data.error : "unavailable";
      showBankHint("拉取记忆库失败：" + (bankErrors[code] || bankErrors.unavailable) + "。仍可手动填写记忆库名称。");
      return;
    }
    fetchedBanks = data.banks.filter(bank => bank && typeof bank.id === "string" && bank.id);
    const select = find("bank-select");
    if (!fetchedBanks.length) {
      select.hidden = true;
      select.replaceChildren();
      showBankHint("已连接，但该 API Key 下没有可见的记忆库。请确认 Key 权限或手动填写记忆库名称。");
      return;
    }
    const typed = find("bank").value.trim();
    const choices = [new Option("选择记忆库（共 " + fetchedBanks.length + " 个）", "")];
    for (const bank of fetchedBanks) {
      const label = bank.name && bank.name !== bank.id ? bank.name + "（" + bank.id + "）" : bank.id;
      choices.push(new Option(label, bank.id));
    }
    select.replaceChildren(...choices);
    select.hidden = false;
    const known = fetchedBanks.some(bank => bank.id === typed);
    if (!typed && fetchedBanks.length === 1) {
      find("bank").value = fetchedBanks[0].id;
      select.value = fetchedBanks[0].id;
      showBankHint("已自动填入唯一可用的记忆库：" + fetchedBanks[0].id + "。也可以手动修改。");
    } else if (known) {
      select.value = typed;
      showBankHint("已拉取 " + fetchedBanks.length + " 个记忆库，当前记忆库在列表中。");
    } else if (typed) {
      select.value = "";
      showBankHint("已拉取 " + fetchedBanks.length + " 个记忆库，但当前填写的 " + typed + " 不在列表中，请核对或从下拉框选择。");
    } else {
      select.value = "";
      showBankHint("已拉取 " + fetchedBanks.length + " 个记忆库，请从下拉框选择，或手动填写记忆库名称。");
    }
  } catch (error) {
    if (seq !== bankFetchSeq) return;
    const timedOut = error?.name === "TimeoutError" || error?.name === "AbortError";
    const message = timedOut ? bankErrors.timeout :
      error?.code === "unavailable" ? error.message : bankErrors.unavailable;
    showBankHint("拉取记忆库失败：" + message + "。仍可手动填写记忆库名称。");
  } finally {
    loadingBanks = false;
    updateBankControls();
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
    updateBankControls();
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
find("fetch-banks").addEventListener("click", () => void loadBanks());
find("bank-select").addEventListener("change", () => {
  const value = find("bank-select").value;
  if (!value) return;
  find("bank").value = value;
  showBankHint("已选择记忆库：" + value + "。");
  updateBankControls();
});
for (const id of ["hindsight-api", "api-key"]) {
  find(id).addEventListener("change", () => {
    updateBankControls();
    if (canFetchBanks()) void loadBanks();
  });
}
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
  updateBankControls();
  const returning = globalThis.performance?.getEntriesByType("navigation")[0]?.type === "back_forward";
  if (!storedReady()) {
    find("status").textContent = "请填写记忆库地址和记忆库名称，保存后打开工作台。";
    if (canFetchBanks()) void loadBanks();
  } else if (!returning && !new URLSearchParams(location.search).has("recovery")) {
    launch();
  } else {
    find("status").textContent = "配置已读取。";
  }
}).catch(() => { find("status").textContent = "无法读取插件配置，请从 Magpie 重新打开。"; });
