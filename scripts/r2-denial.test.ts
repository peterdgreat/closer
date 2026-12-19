import { expect, it } from "vitest";
import { unsignedReadDenied } from "./r2-denial.mjs";

const denial = '<?xml version="1.0" encoding="UTF-8"?><Error><Code>InvalidArgument</Code><Message>Authorization</Message></Error>';
const xml = (status: number, body = denial) => new Response(body, { status, headers: { "Content-Type": "application/xml" } });

it.each([400, 401, 403])("recognizes an unsigned R2 denial (%i)", async status => {
  expect(await unsignedReadDenied(xml(status))).toBe(true);
});

it.each([200, 404, 429, 500])("rejects unrelated statuses (%i)", async status => {
  expect(await unsignedReadDenied(xml(status))).toBe(false);
});

it("rejects non-XML, malformed and unrelated bad requests", async () => {
  expect(await unsignedReadDenied(new Response(denial, { status: 400 }))).toBe(false);
  expect(await unsignedReadDenied(xml(400, denial.replace("Authorization", "Bucket")))).toBe(false);
  expect(await unsignedReadDenied(xml(400, denial.replace("InvalidArgument", "InvalidRequest")))).toBe(false);
  expect(await unsignedReadDenied(xml(400, denial + "extra"))).toBe(false);
});
