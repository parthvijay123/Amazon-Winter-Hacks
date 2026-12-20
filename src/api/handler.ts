import { randomUUID } from "node:crypto";
import { validQueue } from "../domain/rush.js";
import { execute } from "../domain/commands.js";
import type { Command, ShiftStore, StoredShift } from "../domain/commands.js";
import { createShift, record, shifts as dynamo } from "../store/dynamo.js";

interface Event {
  rawPath: string;
  requestContext: { http: { method: string } };
  body?: string;
  isBase64Encoded?: boolean;
}

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

// HTTP API v2 may encode the request body. Apply the same byte budget either way.
function commandBody({ body, isBase64Encoded }: Event) {
  const limit = 2048;
  if (typeof body !== "string" || !body) return;
  if (!isBase64Encoded) return Buffer.byteLength(body) <= limit ? body : undefined;
  if (body.length > 4 * Math.ceil(limit / 3)) return;
  const bytes = Buffer.from(body, "base64");
  // Buffer.from tolerates stray characters and missing padding.
  if (bytes.length > limit || bytes.toString("base64") !== body) return;
  return bytes.toString("utf8");
}

export function parseCommand(body: string): Command | undefined {
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    return;
  }
  if (!data || typeof data !== "object") return;
  const { requestId, action, shelterId, team, people, holdId, role } = data as Record<string, unknown>;
  if (typeof requestId !== "string" || !uuid.test(requestId)) return;
  const validHold = typeof holdId === "string" && /^[a-z]+-[1-9]\d?(?:-[1-6])?$/.test(holdId);
  if (role === "desk" && action === "arrive" && validHold) {
    return { action, holdId, requestId };
  }
  if (
    role === "desk" &&
    action === "release" &&
    validHold &&
    typeof team === "string" &&
    /^Van [1-6]$/.test(team)
  ) {
    return { action, team, holdId, requestId };
  }
  if (role === "desk" && action === "dispatch") {
    const { sizes, destinations, expectedVersion } = data as Record<string, unknown>;
    if (
      typeof expectedVersion !== "number" ||
      !Number.isSafeInteger(expectedVersion) ||
      expectedVersion < 0
    )
      return;
    if (
      !validQueue(sizes) ||
      !Array.isArray(destinations) ||
      sizes.length !== destinations.length ||
      !destinations.every((id) => typeof id === "string" && /^[a-z]{1,24}$/.test(id))
    )
      return;
    return { action, requestId, sizes, destinations, expectedVersion };
  }
  const validSite = typeof shelterId === "string" && /^[a-z]{1,24}$/.test(shelterId);
  if (role === "desk" && action === "report" && validSite) {
    const { places, expectedVersion } = data as Record<string, unknown>;
    if (typeof places !== "number" || !Number.isSafeInteger(places) || places < 0) return;
    if (
      typeof expectedVersion !== "number" ||
      !Number.isSafeInteger(expectedVersion) ||
      expectedVersion < 0
    )
      return;
    return { action, requestId, shelterId, places, expectedVersion };
  }
  if (role !== team || (team !== "A" && team !== "B")) return;
  if (action === "release" && validHold) return { action, team, holdId, requestId };
  if (
    action === "hold" &&
    validSite &&
    typeof people === "number" &&
    Number.isSafeInteger(people) &&
    people >= 1 &&
    people <= 12
  ) {
    return { action, requestId, team, shelterId, people };
  }
}

// Expose only the public events. Request IDs and original payloads stay in the store.
function snapshot({ id, version, shelters, holds, receipts }: StoredShift) {
  const activity = receipts.map(({ recordedAt, command, holdId }, index) => {
    const event = { recordedAt, version: index + 1 };
    if (command.action === "dispatch") {
      return {
        ...event,
        action: command.action,
        vans: command.sizes.length,
        people: command.sizes.reduce((a, b) => a + b, 0),
      };
    }
    if (command.action === "report") {
      return { ...event, action: command.action, shelterId: command.shelterId, places: command.places };
    }
    const hold = holds.find((h) => h.id === holdId);
    if (!hold) throw new Error("Missing hold for receipt");
    return {
      ...event,
      action: command.action,
      shelterId: hold.shelterId,
      team: hold.team,
      people: hold.people,
    };
  });
  return { id, version, shelters, holds, activity };
}

export type ShiftView = ReturnType<typeof snapshot>;

function reply(statusCode: number, data: object) {
  return {
    statusCode,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
    body: JSON.stringify({ ...data, now: Date.now() }),
  };
}

interface Repository extends ShiftStore {
  record: typeof record;
  create(id: string): Promise<StoredShift>;
}

export const handler = createHandler({ ...dynamo, record, create: createShift });

export function createHandler(shifts: Repository) {
  return async function handle(event: Event) {
    const method = event.requestContext.http.method;
    const path = event.rawPath;
    try {
      if (method === "POST" && path === "/api/shifts") {
        return reply(201, { shift: snapshot(await shifts.create(randomUUID())) });
      }
      const route = /^\/api\/shifts\/([^/]+)(\/commands|\/dispatch\/([1-9]\d?))?$/.exec(path);
      const id = route?.[1];
      if (!id || !uuid.test(id)) return reply(404, { error: "unknown_route" });
      if (route?.[3]) {
        if (method !== "GET") return reply(405, { error: "wrong_method" });
        const issued = await shifts.record(id, Number(route[3]));
        if (!issued) return reply(404, { error: "unknown_dispatch" });
        return {
          statusCode: 200,
          headers: { "content-type": "application/json", "cache-control": "no-store" },
          body: JSON.stringify(issued),
        };
      }
      if (method === "GET" && !route?.[2]) {
        const shift = await shifts.read(id);
        return shift ? reply(200, { shift: snapshot(shift) }) : reply(404, { error: "unknown_shift" });
      }
      if (method !== "POST" || !route?.[2]) return reply(405, { error: "wrong_method" });
      const body = commandBody(event);
      if (!body) return reply(400, { error: "invalid_body" });
      const command = parseCommand(body);
      if (!command) return reply(400, { error: "invalid_command" });
      const result = await execute(shifts, id, command);
      console.info(
        JSON.stringify({
          requestId: command.requestId,
          action: command.action,
          version: result.shift?.version,
          outcome: result.error ?? (result.replay ? "replay" : "accepted"),
        }),
      );
      if (!result.shift) return reply(404, { error: "unknown_shift" });
      return reply(result.error ? 409 : 200, {
        ...result,
        shift: snapshot(result.shift),
        requestId: command.requestId,
      });
    } catch (error) {
      console.error("Shift operation failed", error instanceof Error ? error.name : "unknown");
      return reply(503, { error: "store_unavailable" });
    }
  };
}
