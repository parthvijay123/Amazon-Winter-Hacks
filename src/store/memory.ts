import { manifest, type StoredShift } from "../domain/commands.js";
import { startShift } from "../domain/shift.js";

// One map per preview server or test. There is no automatic fallback from DynamoDB.
export class MemoryStore {
  private shifts = new Map<string, StoredShift>();

  async create(id: string, now = Date.now()) {
    if (this.shifts.has(id)) throw new Error("Duplicate shift");
    const shift = { ...startShift(id, now), receipts: [] };
    this.shifts.set(id, shift);
    return shift;
  }

  async read(id: string) {
    return this.shifts.get(id);
  }

  async record(id: string, version: number) {
    const shift = this.shifts.get(id);
    return shift && manifest(shift, version);
  }

  async replace(next: StoredShift, expectedVersion: number) {
    if (this.shifts.get(next.id)?.version !== expectedVersion) return false;
    this.shifts.set(next.id, next);
    return true;
  }
}
