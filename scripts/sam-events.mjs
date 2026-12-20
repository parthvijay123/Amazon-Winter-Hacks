import { execFileSync } from "node:child_process";
import { handler } from "../.aws-sam/build/ShiftApi/index.cjs";
import { ensureTable } from "../dist/src/store/dynamo.js";

await ensureTable();
console.log("SAM-generated HTTP API events → built handler in Node → DynamoDB Local");

// Invoke the packaged code directly. The HTTP check runs separately against port 5173.
export async function invoke(path, input) {
  const event = execFileSync("sam", [
    "local", "generate-event", "apigateway", "http-api-proxy",
    "--method", input ? "POST" : "GET",
    "--path", "api/shifts" + path,
    "--body", JSON.stringify(input ?? {}),
  ], { encoding: "utf8", timeout: 25_000 });
  const result = await handler(JSON.parse(event));
  return new Response(result.body, { status: result.statusCode, headers: result.headers });
}
