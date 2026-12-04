#!/usr/bin/env node
import { readFileSync } from "node:fs";

function readUleb(bytes, start) {
  let value = 0;
  let shift = 0;
  let offset = start;
  while (offset < bytes.length && shift <= 28) {
    const byte = bytes[offset++];
    value |= (byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) return { value, offset };
    shift += 7;
  }
  throw new Error("Malformed WebAssembly LEB128 length.");
}

function extractSchema(bytes) {
  if (
    bytes.length < 16 ||
    bytes.readUInt32BE(0) !== 1 ||
    bytes.readUInt32BE(4) !== bytes.length - 8 ||
    bytes.subarray(8, 12).toString("hex") !== "0061736d" ||
    bytes.subarray(12, 16).toString("hex") !== "01000000"
  ) throw new Error("Expected a Concordium V1 WebAssembly module.");

  let offset = 16;
  while (offset < bytes.length) {
    const sectionId = bytes[offset++];
    const sectionSize = readUleb(bytes, offset);
    offset = sectionSize.offset;
    const sectionEnd = offset + sectionSize.value;
    if (sectionEnd > bytes.length) throw new Error("Malformed WebAssembly section length.");

    if (sectionId === 0) {
      const nameSize = readUleb(bytes, offset);
      const nameStart = nameSize.offset;
      const nameEnd = nameStart + nameSize.value;
      const name = bytes.subarray(nameStart, nameEnd).toString("utf8");
      if (name === "concordium-schema") {
        const schema = bytes.subarray(nameEnd, sectionEnd);
        if (!schema.length) throw new Error("The Concordium schema section is empty.");
        return schema.toString("base64");
      }
    }
    offset = sectionEnd;
  }
  throw new Error("The Wasm module does not contain a concordium-schema custom section.");
}

const path = process.argv[2];
if (!path) {
  process.stderr.write("Usage: node extract-concordium-schema.mjs <module.wasm.v1>\n");
  process.exit(2);
}
try {
  process.stdout.write(extractSchema(readFileSync(path)) + "\n");
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
}
