import assert from "node:assert/strict";
import test from "node:test";
import { splitWord } from "@/lib/pdf/hyphenation";

test("a label's words are never cut; only a very long code may be", () => {
  for (const word of ["vencimiento", "Aranceles", "importación", "Parcialmente"]) {
    assert.deepEqual(splitWord(word), [word]);
  }
  const address = "una.direccion.de.correo.muy.larga@ejemplo.com";
  assert.ok(splitWord(address).length > 1);
  assert.equal(splitWord(address).join(""), address);
});
