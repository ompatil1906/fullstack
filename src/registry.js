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
    // PROBLEM 2
    this.pool = this.pool + amount;
    return this.pool;
  }

  redeem(holderId, amount) {
    // PROBLEM 2
    const row = findHolder(holderId);
    this.pool = this.pool - amount;
    return { ok: true, pool: this.pool, holder: row.id };
  }
}

module.exports = { Registry, findHolder };
