import {
  CodeMismatchException, type CognitoIdentityProviderClient, GlobalSignOutCommand, InitiateAuthCommand, InternalErrorException, NotAuthorizedException,
  RespondToAuthChallengeCommand, RevokeTokenCommand, UserNotFoundException,
} from "@aws-sdk/client-cognito-identity-provider";
import { ConditionalCheckFailedException, DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { BatchWriteCommand, DynamoDBDocumentClient, QueryCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import type { JournalRecord } from "@parks/core/journal";
import { describe, expect, it, vi } from "vitest";

import { awsHome } from "@/lib/server/aws";

const settings = { table: "family", userPool: "us-east-1_Example", client: "client" };
const about = { message: "", $metadata: {} };
type Answer = (command: { input: Record<string, unknown> }) => unknown;

function set(cognito: Answer, dynamo: Answer = () => ({}), claims: () => Promise<{ sub: string; "custom:family"?: string }> = async () => ({ sub: "s1", "custom:family": "f1" })) {
  const accounts = vi.fn(async (command) => cognito(command));
  // A real client, so the library's own paging code runs, with only the sending replaced.
  const table = DynamoDBDocumentClient.from(new DynamoDBClient({ region: "us-east-1" }));
  const stored = vi.spyOn(table, "send").mockImplementation((async (command: never) => dynamo(command)) as never);
  return { home: awsHome(settings, { send: accounts } as unknown as CognitoIdentityProviderClient, table, claims), accounts, stored };
}
const wish = (n: number): JournalRecord => ({ type: "wishlist_item", id: `w${n}`, park_id: "zion", member_id: "m1", note: null });

describe("Cognito", () => {
  it("asks for an email code and checks it", async () => {
    const { home, accounts } = set((command) => (command instanceof InitiateAuthCommand
      ? { ChallengeName: "EMAIL_OTP", Session: "request" } : { AuthenticationResult: { IdToken: "id", RefreshToken: "refresh" } }));
    expect(await home.sendCode("a@park.test")).toBe("request");
    expect(accounts.mock.calls[0]![0].input).toEqual({ AuthFlow: "USER_AUTH", ClientId: "client", AuthParameters: { USERNAME: "a@park.test", PREFERRED_CHALLENGE: "EMAIL_OTP" } });
    expect(await home.checkCode("a@park.test", "request", "12345678")).toEqual({ pass: "id", renew: "refresh" });
    expect(accounts.mock.calls[1]![0]).toBeInstanceOf(RespondToAuthChallengeCommand);
    expect(accounts.mock.calls[1]![0].input).toMatchObject({ Session: "request", ChallengeResponses: { USERNAME: "a@park.test", EMAIL_OTP_CODE: "12345678" } });
  });
  it("answers the same for an address it does not know", async () => {
    for (const answer of [() => { throw new UserNotFoundException(about); }, () => ({ ChallengeName: "PASSWORD", Session: "request" })]) {
      const { home, accounts } = set(answer);
      const request = await home.sendCode("stranger@park.test");
      expect(await home.checkCode("stranger@park.test", request, "123456")).toBeNull();
      expect(accounts).toHaveBeenCalledTimes(1);
    }
  });
  it("tells a refused ticket from a service that is not working", async () => {
    const refused = set(() => { throw new NotAuthorizedException(about); });
    expect(await refused.home.renew("old")).toBeNull();
    const wrong = set(() => { throw new CodeMismatchException(about); });
    expect(await wrong.home.checkCode("a@park.test", "request", "000000")).toBeNull();
    const broken = set(() => { throw new InternalErrorException(about); });
    await expect(broken.home.renew("good")).rejects.toThrow();
    await expect(broken.home.sendCode("a@park.test")).rejects.toThrow();
  });
  it("lets nobody in who has no family", async () => {
    expect(await set(() => ({})).home.who("id")).toEqual({ loginId: "s1", familyId: "f1" });
    expect(await set(() => ({}), undefined, async () => ({ sub: "s1" })).home.who("id")).toBeNull();
  });
  it("does not trust a ticket it cannot read", async () => {
    expect(await awsHome(settings).who("not-a-ticket")).toBeNull();
  });
  it("ends one device's sign-in, or all of them", async () => {
    const { home, accounts } = set(() => ({ AuthenticationResult: { AccessToken: "access" } }));
    await home.signOut("refresh", false);
    expect(accounts.mock.calls[0]![0]).toBeInstanceOf(RevokeTokenCommand);
    await home.signOut("refresh", true);
    expect(accounts.mock.calls.at(-1)![0]).toBeInstanceOf(GlobalSignOutCommand);
  });
});

describe("DynamoDB", () => {
  it("writes 25 at a time, sends each record once, and tries again with what was left over", async () => {
    let first = true;
    const { home, stored } = set(() => ({}), (command) => {
      const left = first ? { family: (command.input.RequestItems as { family: unknown[] }).family.slice(0, 2) } : {};
      first = false;
      return { UnprocessedItems: left };
    });
    await home.write("f1", [...Array.from({ length: 30 }, (_, n) => ({ save: wish(n) })), { remove: { type: "wishlist_item", id: "w3" } }]);
    const sizes = stored.mock.calls.map(([command]) => { expect(command).toBeInstanceOf(BatchWriteCommand); return (command as BatchWriteCommand).input.RequestItems!.family!.length; });
    expect(sizes).toEqual([25, 2, 5]);
    const last = (stored.mock.calls.at(-1)![0] as BatchWriteCommand).input.RequestItems!.family!.at(-1);
    expect(last).toEqual({ DeleteRequest: { Key: { pk: "FAMILY#f1", sk: "wishlist_item#w3" } } });
  });
  it("reads only this family's shared records, page by page, and gives back no keys", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { home, stored } = set(() => ({}), ({ input }) => {
      const { ":pk": pk, ":sk": sk } = input.ExpressionAttributeValues as Record<string, string>;
      if (pk !== "FAMILY#f1" || sk !== "wishlist_item#") return { Items: [] };
      const item = (n: number) => ({ pk, sk: `${sk}w${n}`, ...wish(n) });
      return input.ExclusiveStartKey ? { Items: [item(2), { pk, sk: "wishlist_item#bad", type: "wishlist_item" }] } : { Items: [item(1)], LastEvaluatedKey: { pk, sk: "wishlist_item#w1" } };
    });
    expect(await home.read("f1")).toEqual([wish(1), wish(2)]);
    expect(stored.mock.calls.every(([command]) => command instanceof QueryCommand && command.input.ConsistentRead)).toBe(true);
  });
});

describe("counting questions", () => {
  /** One row, which checks conditions as DynamoDB does for the two that are used. */
  const counter = (row: { day?: string; times?: number } = {}) => set(() => ({}), (command) => {
    const { UpdateExpression, ExpressionAttributeValues: values, Key } = command.input as { UpdateExpression: string; ExpressionAttributeValues: { ":day": string; ":most": number }; Key: object };
    expect(command).toBeInstanceOf(UpdateCommand);
    expect(Key).toEqual({ pk: "FAMILY#f1", sk: "asked" });
    const good = UpdateExpression.startsWith("ADD") ? row.day === values[":day"] && row.times! < values[":most"] : row.day !== values[":day"];
    if (!good) throw new ConditionalCheckFailedException(about);
    row.times = UpdateExpression.startsWith("ADD") ? row.times! + 1 : 1;
    row.day = values[":day"];
    return {};
  }).home;
  it("lets a family ask so often a day", async () => {
    const home = counter({ day: "2020-01-01", times: 99 });
    expect([await home.mayAsk("f1", 2), await home.mayAsk("f1", 2), await home.mayAsk("f1", 2)]).toEqual([true, true, false]);
  });
  it("starts with a family that never asked", async () => { expect(await counter().mayAsk("f1", 1)).toBe(true); });
  it("does not take a broken table for a yes", async () => {
    await expect(set(() => ({}), () => { throw new InternalErrorException(about); }).home.mayAsk("f1", 1)).rejects.toThrow();
  });
});
