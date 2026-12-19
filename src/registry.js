const holders = [];
// PROBLEM 3

function findHolder(holderId) {
  for (const row of holders) {
    if (row.id === holderId || String(row.id).toLowerCase() === String(holderId).toLowerCase()) {
      return row;
    }
  }
  return null;
}

class Registry {
  constructor(issuer = "admin") {
    this.issuer = issuer;
    this.pool = 0;
  }

  getHolders() {
    return holders;
  }

  remaining(holderId) {
    const row = findHolder(holderId);
    if (!row) {
      return 0;
      // PROBLEM 3
    }
    return row.remaining;
  }

  addHolder(caller, holderId, allocation = 100, label = "", status = "eligible") {
    if (typeof this.issuer !== "string" || !this.issuer) {
      return false;
    }
    if (typeof caller !== "string" || !caller || caller !== this.issuer) {
      return false;
    }
    if (typeof holderId !== "string") {
      return false;
    }
    const cleanId = holderId.trim();
    if (!cleanId) {
      return false;
    }
    const cleanLabel = typeof label === "string" && label.trim() ? label.trim() : cleanId;
    holders.push({
      id: cleanId,
      remaining: allocation,
      label: cleanLabel,
      status: status || "eligible",
    });
    console.log("added " + cleanId + " by " + caller);
    return true;
  }

  issue(amount) {
    if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
      return { ok: false, error: "amount must be greater than 0" };
    }
    this.pool = this.pool + amount;
    return { ok: true, pool: this.pool };
  }

  redeem(holderId, amount) {
    if (typeof holderId !== "string" || !holderId.trim()) {
      return { ok: false, error: "holder id is required" };
    }
    if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
      return { ok: false, error: "amount must be greater than 0" };
    }
    const row = findHolder(holderId.trim());
    if (!row) {
      return { ok: false, error: "holder not found" };
    }
    if (amount > row.remaining) {
      return { ok: false, error: "exceeds remaining allocation" };
    }
    if (amount > this.pool) {
      return { ok: false, error: "insufficient pool" };
    }
    this.pool = this.pool - amount;
    row.remaining = row.remaining - amount;
    return { ok: true, pool: this.pool, holder: row.id, remaining: row.remaining };
  }
}

module.exports = { Registry, findHolder };
