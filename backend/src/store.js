const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

class LeadStore {
  constructor(filePath) {
    this.filePath = path.resolve(filePath);
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    try {
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
      this.leads = Array.isArray(parsed) ? parsed : [];
    } catch {
      this.leads = [];
      this.persist();
    }
  }

  list() {
    return [...this.leads].sort((a, b) => new Date(b.createdTime) - new Date(a.createdTime));
  }

  add(input) {
    // Meta may retry a notification; avoid inserting the same real lead twice.
    if (input.leadId) {
      const existing = this.leads.find((lead) => lead.leadId === input.leadId);
      if (existing) return existing;
    }
    const lead = { id: randomUUID(), ...input, createdTime: input.createdTime || new Date().toISOString() };
    this.leads.unshift(lead);
    this.persist();
    return lead;
  }

  removeSimulated() {
    const before = this.leads.length;
    this.leads = this.leads.filter((lead) => lead.source !== 'simulation');
    const removed = before - this.leads.length;
    if (removed > 0) this.persist();
    return removed;
  }

  persist() {
    fs.writeFileSync(this.filePath, JSON.stringify(this.leads, null, 2), 'utf8');
  }
}

module.exports = { LeadStore };
