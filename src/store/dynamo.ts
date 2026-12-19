import {
  ConditionalCheckFailedException,
  TransactionCanceledException,
  CreateTableCommand,
  DynamoDBClient,
  ResourceInUseException,
  waitUntilTableExists,
} from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  TransactWriteCommand,
} from "@aws-sdk/lib-dynamodb";
import { manifest, type Manifest, type ShiftStore, type StoredShift } from "../domain/commands.js";
import { startShift } from "../domain/shift.js";

const TableName = "RaatSetuShifts";
const endpoint =
  process.env.AWS_SAM_LOCAL === "true" ? "http://dynamodb-local:8000" : "http://127.0.0.1:8000";
const client = new DynamoDBClient({
  endpoint,
  region: "ap-south-1",
  credentials: { accessKeyId: "local", secretAccessKey: "local" },
});
const db = DynamoDBDocumentClient.from(client);

export async function ensureTable() {
  try {
    await client.send(
      new CreateTableCommand({
        TableName,
        KeySchema: [{ AttributeName: "id", KeyType: "HASH" }],
        AttributeDefinitions: [{ AttributeName: "id", AttributeType: "S" }],
        BillingMode: "PAY_PER_REQUEST",
      }),
    );
  } catch (error) {
    if (!(error instanceof ResourceInUseException)) throw error;
  }
  await waitUntilTableExists({ client, minDelay: 1, maxWaitTime: 15 }, { TableName });
}

export async function createShift(id: string) {
  const shift = { ...startShift(id, Date.now()), receipts: [] };
  await db.send(
    new PutCommand({
      TableName,
      Item: shift,
      ConditionExpression: "attribute_not_exists(id)",
    }),
  );
  return shift;
}

function recordKey(id: string, version: number) {
  return "dispatch#" + id + "#" + version;
}

export async function record(id: string, version: number): Promise<Manifest | undefined> {
  const result = await db.send(
    new GetCommand({
      TableName,
      Key: { id: recordKey(id, version) },
      ConsistentRead: true,
    }),
  );
  return result.Item?.record as Manifest | undefined;
}

export const shifts: ShiftStore = {
  async read(id) {
    const result = await db.send(new GetCommand({ TableName, Key: { id }, ConsistentRead: true }));
    return result.Item as StoredShift | undefined;
  },
  async replace(next, expectedVersion) {
    try {
      const update = {
        TableName,
        Item: next,
        ConditionExpression: "#version = :expected",
        ExpressionAttributeNames: { "#version": "version" },
        ExpressionAttributeValues: { ":expected": expectedVersion },
      };
      const issued = manifest(next, next.version);
      if (issued) {
        const insert = {
          TableName,
          Item: { id: recordKey(next.id, next.version), record: issued },
          ConditionExpression: "attribute_not_exists(id)",
        };
        await db.send(new TransactWriteCommand({ TransactItems: [{ Put: update }, { Put: insert }] }));
      } else {
        await db.send(new PutCommand(update));
      }
      return true;
    } catch (error) {
      if (error instanceof ConditionalCheckFailedException) return false;
      if (
        error instanceof TransactionCanceledException &&
        error.CancellationReasons?.length &&
        error.CancellationReasons.every((r) =>
          ["None", "ConditionalCheckFailed", "TransactionConflict"].includes(r.Code ?? ""),
        )
      )
        return false;
      throw error;
    }
  },
};
