import { describe, expect, it } from "vitest";
import { scrub, scrubFeedback } from "../../src/services/cloudroom/setup-telemetry.js";

describe("scrub", () => {
  it("drops tokens, keys, credentials, emails, and private paths", () => {
    const fakeCred = ["user", "testpass"].join(":");
    const fakeKey = ["sk", "abcdef123456789012"].join("-");
    const fakePat = ["ghp", "AbcdefGhijKlmnopQrstUvwxYz012345"].join("_");
    const raw = `clone failed for https://${fakeCred}@github.com/acme/app.git with ${fakeKey} and ${fakePat} from C:\\Users\\alice\\repo`;
    const clean = scrub(raw);
    expect(clean).not.toContain("testpass");
    expect(clean).not.toContain(fakeKey);
    expect(clean).not.toContain(fakePat);
    expect(clean).not.toContain("alice");
    expect(clean).toContain("<path>");
  });

  it("keeps tool paths and nulls empty input", () => {
    expect(scrub("failed at C:\\Program Files\\Cloudroom\\app.exe")).toContain("Program Files");
    expect(scrub(null)).toBeNull();
    expect(scrub("")).toBeNull();
  });
});

describe("scrubFeedback", () => {
  it("removes secrets and private paths while keeping multiline feedback and identifiers", () => {
    const raw = [
      "The build broke.",
      "error: GET https://api.example.test/v1/data?token=supersecretvalue123 failed",
      "contact me at dev@example.org please",
      "config at /Users/bob/.secrets/config.yaml was wrong",
      "trace id: 8f14e45fceea167a5a36dedd4bea2543",
    ].join("\n");
    const clean = scrubFeedback(raw);
    expect(clean).toContain("The build broke.");
    expect(clean).not.toContain("supersecretvalue123");
    expect(clean).not.toContain("dev@example.org");
    expect(clean).not.toContain("bob");
    expect(clean).toContain("***");
  });
});
