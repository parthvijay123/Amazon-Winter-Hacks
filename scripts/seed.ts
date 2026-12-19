import { randomUUID } from "node:crypto";
import { createShift, ensureTable } from "../src/store/dynamo.js";

await ensureTable();
const shift = await createShift(randomUUID());
console.log("Shift ID:", shift.id);
