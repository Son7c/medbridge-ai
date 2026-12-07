import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const BINARY_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".ico",
  ".pdf",
  ".mp3",
  ".webm",
  ".woff",
  ".woff2",
  ".ttf",
  ".eot",
]);

const SECRET_RULES = [
  {
    name: "Google API key",
    regex: new RegExp(`${"AI"}${"za"}[0-9A-Za-z_-]{35}`, "g"),
  },
  {
    name: "Private key block",
    regex: new RegExp(
      `-----BEGIN\\s+(?:[A-Z0-9-]+\\s+)?${"PRIVATE"} ${"KEY"}-----`,
      "g"
    ),
  },
  {
    name: "Bearer token",
    regex: /\bBearer\s+[A-Za-z0-9\-._~+/]{20,}=*/g,
  },
];

function getTrackedFiles() {
  const output = execFileSync("git", ["ls-files", "-z"], {
    encoding: "utf8",
  });
  return output
    .split("\0")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0 && entry !== ".env.local");
}

function main() {
  const files = getTrackedFiles();
  const findings = [];

  for (const relativePath of files) {
    if (
      !existsSync(relativePath) ||
      BINARY_EXTENSIONS.has(path.extname(relativePath).toLowerCase())
    ) {
      continue;
    }

    let content;
    try {
      content = readFileSync(relativePath, "utf8");
    } catch {
      continue;
    }

    const lines = content.split(/\r?\n/);
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index] ?? "";
      for (const rule of SECRET_RULES) {
        rule.regex.lastIndex = 0;
        if (rule.regex.test(line)) {
          findings.push(`${relativePath}:${index + 1} [${rule.name}]`);
        }
      }
    }
  }

  if (findings.length > 0) {
    console.error("Secret scan failed. Potential secrets detected:");
    for (const finding of findings) {
      console.error(`  - ${finding}`);
    }
    process.exit(1);
  }

  console.log(`Secret scan passed (${files.length} tracked files checked).`);
}

main();
