const issuerStatus = document.getElementById("issuer-status");
const loginBox = document.getElementById("login-box");
const issuerSecretInput = document.getElementById("issuer-secret");
const signInBtn = document.getElementById("sign-in");
const signOutBtn = document.getElementById("sign-out");
const authStatus = document.getElementById("auth-status");
const holderIdInput = document.getElementById("holder-id");
const labelInput = document.getElementById("label");
const allocationInput = document.getElementById("allocation");
const statusInput = document.getElementById("status");
const addStatus = document.getElementById("add-status");
const poolLine = document.getElementById("pool");
const issueAmountInput = document.getElementById("issue-amount");
const issueStatus = document.getElementById("issue-status");
const lookupIdInput = document.getElementById("lookup-id");
const lookupResult = document.getElementById("lookup-result");
const redeemAmountInput = document.getElementById("redeem-amount");
const redeemStatus = document.getElementById("redeem-status");
const rowsEl = document.getElementById("rows");

let statusFilter = "all";
let rows = [];

async function api(action, payload) {
  try {
    const response = await fetch("/api", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(Object.assign({ action: action }, payload || {})),
    });
    const text = await response.text();
    if (!text) {
      return response.ok
        ? null
        : { ok: false, error: "Request failed (" + response.status + ")" };
    }
    try {
      return JSON.parse(text);
    } catch (_parseError) {
      return { ok: false, error: "Invalid server response" };
    }
  } catch (_networkError) {
    return { ok: false, error: "Network error" };
  }
}

function parseNumberInput(inputEl) {
  const raw = inputEl.value.trim();
  if (raw === "") {
    return null;
  }
  const num = Number(raw);
  return Number.isFinite(num) ? num : NaN;
}

async function refresh() {
  const [poolData, listData] = await Promise.all([api("pool"), api("list")]);
  if (poolData && typeof poolData.pool === "number") {
    poolLine.textContent = String(poolData.pool);
  }
  if (Array.isArray(listData)) {
    rows = listData;
    render();
  }
}

function render() {
  const visible =
    statusFilter === "all"
      ? rows
      : rows.filter((holder) => holder.status === statusFilter);
  rowsEl.innerHTML = "";
  visible.forEach((holder) => {
    const item = document.createElement("li");
    const labelEl = document.createElement("strong");
    labelEl.textContent = holder.label;
    item.appendChild(labelEl);
    item.appendChild(
      document.createTextNode(" " + holder.id + " remaining=" + holder.remaining)
    );
    item.addEventListener("click", function () {
      onRedeem(holder.id);
    });
    rowsEl.appendChild(item);
  });

  document.querySelectorAll(".filters button").forEach((button) => {
    button.className = button.getAttribute("data-filter") === statusFilter ? "on" : "";
  });
}

function applySession(session) {
  const authenticated = Boolean(session && session.authenticated);
  issuerStatus.textContent = authenticated
    ? "Signed in as issuer (" + session.issuer + ")"
    : "Not signed in (read-only)";
  loginBox.hidden = authenticated;
  signOutBtn.hidden = !authenticated;
}

async function refreshSession() {
  const session = await api("session");
  applySession(session && session.authenticated ? session : { authenticated: false, issuer: null });
}

async function signIn() {
  authStatus.textContent = "";
  const result = await api("login", { secret: issuerSecretInput.value });
  if (!result || result.ok === false) {
    authStatus.textContent = (result && result.error) || "Sign in failed";
    return;
  }
  issuerSecretInput.value = "";
  addStatus.textContent = "";
  await refreshSession();
}

async function signOut() {
  authStatus.textContent = "";
  const result = await api("logout");
  if (result && result.ok === false) {
    authStatus.textContent = result.error || "Sign out failed";
    return;
  }
  await refreshSession();
}

async function addHolder() {
  addStatus.textContent = "";
  const parsedAlloc = parseNumberInput(allocationInput);
  if (Number.isNaN(parsedAlloc) || (parsedAlloc !== null && parsedAlloc < 0)) {
    addStatus.textContent = "Allocation must be 0 or greater";
    return;
  }
  const result = await api("add", {
    holder: holderIdInput.value,
    allocation: parsedAlloc === null ? 100 : parsedAlloc,
    label: labelInput.value,
    status: statusInput.value,
  });
  if (!result || result.ok === false) {
    addStatus.textContent = (result && result.error) || "Failed to add holder";
    return;
  }
  addStatus.textContent = "Added " + holderIdInput.value.trim();
  holderIdInput.value = "";
  labelInput.value = "";
  refresh();
}

async function issue() {
  issueStatus.textContent = "";
  const parsed = parseNumberInput(issueAmountInput);
  const amount = Number.isFinite(parsed) ? parsed : null;
  const result = await api("issue", { amount });
  if (!result || result.ok === false) {
    issueStatus.textContent = (result && result.error) || "Failed to issue";
    return;
  }
  issueStatus.textContent = "Issued " + amount + " (pool=" + result.pool + ")";
  issueAmountInput.value = "";
  refresh();
}

async function onRedeem(id) {
  redeemStatus.textContent = "";
  const parsed = parseNumberInput(redeemAmountInput);
  const amount = Number.isFinite(parsed) ? parsed : null;
  const result = await api("redeem", { holder: id, amount });
  if (!result || result.ok === false) {
    redeemStatus.textContent = (result && result.error) || "Redeem failed";
    return;
  }
  redeemStatus.textContent = "Redeemed " + amount + " from " + result.holder;
  refresh();
}

async function lookup() {
  const result = await api("remaining", { holder: lookupIdInput.value });
  if (!result || result.ok === false) {
    lookupResult.textContent = (result && result.error) || "holder not found";
    return;
  }
  lookupResult.textContent = "remaining=" + result.remaining;
}

signInBtn.addEventListener("click", signIn);
signOutBtn.addEventListener("click", signOut);
document.getElementById("add").addEventListener("click", addHolder);
document.getElementById("issue").addEventListener("click", issue);
document.getElementById("lookup").addEventListener("click", lookup);
document.querySelectorAll(".filters button").forEach((button) => {
  button.addEventListener("click", function () {
    statusFilter = button.getAttribute("data-filter");
    render();
  });
});

refreshSession();
refresh();
