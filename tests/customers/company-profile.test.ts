import assert from "node:assert/strict";
import { test } from "node:test";
import { AccountProfileSchema } from "@/lib/validations/company-profile";
import { partySchema } from "@/lib/fiscal/core/party";

const company = {
  legalName: " Empresa Ficticia SRL ",
  rnc: "0-00-00000-1",
  email: "Pagos@Ficticia.example",
  address: "Calle 1, Santo Domingo",
};
const parse = (changes: object) =>
  AccountProfileSchema.safeParse({
    accountType: "company",
    company: { ...company, ...changes },
  });

test("a company is stored clean and fits a fiscal document", () => {
  const parsed = parse({});
  assert.ok(parsed.success && parsed.data.accountType === "company");
  const saved = parsed.data.company;
  assert.deepEqual(saved, {
    legalName: "Empresa Ficticia SRL",
    rnc: "000000001",
    email: "pagos@ficticia.example",
    address: "Calle 1, Santo Domingo",
  });
  partySchema.parse({
    taxId: saved.rnc,
    legalName: saved.legalName,
    address: saved.address,
  });
});

test("every company field is required and the RNC has 9 digits", () => {
  for (const rnc of ["", "12345678", "12345678901", "12345678a"]) {
    assert.equal(parse({ rnc }).success, false, rnc);
  }
  for (const field of ["legalName", "email", "address"]) {
    assert.equal(parse({ [field]: " " }).success, false, field);
  }
});

test("an individual carries no company, and no other type exists yet", () => {
  assert.deepEqual(
    AccountProfileSchema.parse({ accountType: "individual", company }),
    { accountType: "individual" },
  );
  assert.equal(
    AccountProfileSchema.safeParse({ accountType: "state", company }).success,
    false,
  );
});
