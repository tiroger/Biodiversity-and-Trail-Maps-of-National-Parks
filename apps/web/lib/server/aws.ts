import "server-only";

import {
  CodeMismatchException, CognitoIdentityProviderClient, ExpiredCodeException, GlobalSignOutCommand, InitiateAuthCommand, NotAuthorizedException,
  RespondToAuthChallengeCommand, RevokeTokenCommand, UserNotFoundException,
} from "@aws-sdk/client-cognito-identity-provider";
import { ConditionalCheckFailedException, DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { S3Client } from "@aws-sdk/client-s3";
import { BatchWriteCommand, type BatchWriteCommandInput, DynamoDBDocumentClient, paginateQuery, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { recordKey, SHARED_TYPES, SharedRecord } from "@parks/core/records";
import { addChanges, type Change } from "@parks/core/sync";
import { CognitoJwtVerifier } from "aws-jwt-verify";
import { JwtInvalidClaimError, JwtInvalidSignatureError, JwtParseError } from "aws-jwt-verify/error";

import type { FamilyHome } from "./family";
import { photoPass, type PhotoSettings } from "./photo-pass";
import { photoStore } from "./photo-store";

type Settings = { table: string; userPool: string; client: string; /** Left out where Terraform has not made the storage. */ photos?: PhotoSettings };
/** What reads a Cognito ID token. Tests pass their own. */
type Reader = (token: string) => Promise<{ sub: string; "custom:family"?: unknown }>;

/** Accounts in Cognito and the journal in DynamoDB. `infrastructure/terraform` makes both. */
export function awsHome(
  { table, userPool, client, photos }: Settings,
  cognito = new CognitoIdentityProviderClient(),
  dynamo = DynamoDBDocumentClient.from(new DynamoDBClient()),
  read: Reader = reader(userPool, client),
  s3 = new S3Client(),
): FamilyHome {
  const renewed = async (renew: string) => {
    try {
      return (await cognito.send(new InitiateAuthCommand({ AuthFlow: "REFRESH_TOKEN_AUTH", ClientId: client, AuthParameters: { REFRESH_TOKEN: renew } }))).AuthenticationResult;
    } catch (error) {
      if (error instanceof NotAuthorizedException || error instanceof UserNotFoundException) return undefined;
      throw error;
    }
  };

  return {
    codesBy: "email",
    secure: true,
    async sendCode(email) {
      try {
        const { ChallengeName, Session } = await cognito.send(new InitiateAuthCommand({
          AuthFlow: "USER_AUTH", ClientId: client, AuthParameters: { USERNAME: email, PREFERRED_CHALLENGE: "EMAIL_OTP" },
        }));
        if (ChallengeName === "EMAIL_OTP" && Session) return Session;
      } catch (error) {
        if (!(error instanceof NotAuthorizedException || error instanceof UserNotFoundException)) throw error;
      }
      // An address Cognito does not know. The person sees what everyone sees, and no code will match.
      return "none";
    },
    async checkCode(email, request, code) {
      if (request === "none") return null;
      try {
        const { AuthenticationResult: result } = await cognito.send(new RespondToAuthChallengeCommand({
          ChallengeName: "EMAIL_OTP", ClientId: client, Session: request, ChallengeResponses: { USERNAME: email, EMAIL_OTP_CODE: code },
        }));
        return result?.IdToken && result.RefreshToken ? { pass: result.IdToken, renew: result.RefreshToken } : null;
      } catch (error) {
        if (error instanceof CodeMismatchException || error instanceof ExpiredCodeException || error instanceof NotAuthorizedException) return null;
        throw error;
      }
    },
    async who(pass) {
      try {
        const claims = await read(pass);
        const familyId = claims["custom:family"];
        return typeof familyId === "string" && familyId ? { loginId: claims.sub, familyId } : null;
      } catch (error) {
        if (error instanceof JwtInvalidClaimError || error instanceof JwtInvalidSignatureError || error instanceof JwtParseError) return null;
        throw error;
      }
    },
    async renew(renew) {
      const pass = (await renewed(renew))?.IdToken;
      return pass ? { pass, renew } : null;
    },
    async signOut(renew, everywhere) {
      const AccessToken = everywhere ? (await renewed(renew))?.AccessToken : undefined;
      if (AccessToken) await cognito.send(new GlobalSignOutCommand({ AccessToken }));
      else await cognito.send(new RevokeTokenCommand({ ClientId: client, Token: renew }));
    },
    async mayAsk(familyId, mostInADay, what = "asked") {
      const day = new Date().toISOString().slice(0, 10);
      const count = async (UpdateExpression: string, ConditionExpression: string, most?: number) => {
        try {
          await dynamo.send(new UpdateCommand({
            TableName: table, Key: { pk: recordKey(familyId, { type: "member", id: "" }).pk, sk: what }, UpdateExpression, ConditionExpression,
            ExpressionAttributeNames: { "#day": "day", "#times": "times" }, ExpressionAttributeValues: { ":day": day, ":one": 1, ...(most && { ":most": most }) },
          }));
          return true;
        } catch (error) {
          if (error instanceof ConditionalCheckFailedException) return false;
          throw error;
        }
      };
      const again = () => count("ADD #times :one", "#day = :day AND #times < :most", mostInADay);
      // The first question of a day starts the count again. Two at the same moment cannot both be the first.
      return await again() || await count("SET #day = :day, #times = :one", "attribute_not_exists(#day) OR #day <> :day") || again();
    },
    album(familyId) {
      if (!photos) return null;
      const store = photoStore({ table, bucket: photos.bucket }, familyId, dynamo, s3);
      // CloudFront shows the pictures, so this server never has one in its hands.
      return { list: store.list, leaveOut: store.leaveOut, picture: async () => null, pass: () => photoPass(photos, familyId) };
    },
    async read(familyId) {
      // One question per kind, because the same partition also holds the list of photo copies, and will hold trips and the home position.
      const kinds = await Promise.all(SHARED_TYPES.map(async (type) => {
        const { pk, sk } = recordKey(familyId, { type, id: "" });
        const items: Record<string, unknown>[] = [];
        for await (const page of paginateQuery({ client: dynamo }, {
          TableName: table, ConsistentRead: true, KeyConditionExpression: "pk = :pk AND begins_with(sk, :sk)", ExpressionAttributeValues: { ":pk": pk, ":sk": sk },
        })) items.push(...(page.Items ?? []));
        return items;
      }));
      return kinds.flat().flatMap((item) => {
        const record = SharedRecord.safeParse(item);
        if (!record.success) console.error("[family] a stored record could not be read", item.sk);
        return record.success ? [record.data] : [];
      });
    },
    async write(familyId, changes) {
      // DynamoDB takes 25 at a time and refuses the same key twice in one request.
      const requests = lastOfEach(changes).map((change) => ("save" in change
        ? { PutRequest: { Item: { ...recordKey(familyId, change.save), ...change.save } } }
        : { DeleteRequest: { Key: recordKey(familyId, change.remove) } }));
      for (let start = 0; start < requests.length; start += 25) {
        let left: BatchWriteCommandInput["RequestItems"] = { [table]: requests.slice(start, start + 25) };
        for (let attempt = 0; left?.[table]?.length; attempt++) {
          if (attempt === 6) throw new Error("DynamoDB is too busy to save the journal");
          if (attempt) await new Promise((resolve) => setTimeout(resolve, 50 * 2 ** attempt));
          left = (await dynamo.send(new BatchWriteCommand({ RequestItems: left }))).UnprocessedItems;
        }
      }
    },
  };
}

const lastOfEach = (changes: Change[]) => changes.reduce<Change[]>((kept, change) => addChanges(kept, [change]), []);

function reader(userPoolId: string, clientId: string): Reader {
  const verifier = CognitoJwtVerifier.create({ userPoolId, clientId, tokenUse: "id" });
  return (token) => verifier.verify(token);
}
