// Checks that the copies are upright, the right size and hold no private details. It uses made-up pictures, never the library.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";

const here = import.meta.dirname, folder = mkdtempSync(path.join(tmpdir(), "photo-helper-"));
const at = (name) => path.join(folder, name);
try {
  execFileSync(path.join(here, "run.sh"), ["--build"], { stdio: "inherit" });
  const helper = path.join(here, "build/Park Journal Photos.app/Contents/MacOS/photo-helper");
  const copy = (file, ...more) => JSON.parse(execFileSync(helper, ["--copy", at(file), "--album", folder, ...more], { encoding: "utf8" }));

  // A green picture with a red corner at the top left. The camera was turned, so the corner belongs at the top right.
  await sharp({ create: { width: 3000, height: 2000, channels: 3, background: "#22aa66" } })
    .composite([{ input: { create: { width: 600, height: 600, channels: 3, background: "#ee2222" } }, left: 0, top: 0 }])
    .withMetadata({
      orientation: 6,
      exif: { IFD0: { Make: "SECRETCAMERA" }, IFD2: { DateTimeOriginal: "2025:02:15 10:20:30" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "33/1 52/1 0/1", GPSLongitudeRef: "W", GPSLongitude: "115/1 54/1 0/1" } },
    }).jpeg().toFile(at("in.jpg"));
  execFileSync("sips", ["-s", "format", "heic", at("in.jpg"), "--out", at("in.heic")], { stdio: "ignore" });
  const before = (await sharp(at("in.jpg")).metadata()).exif;
  assert(before.includes("SECRETCAMERA") && (before.includes(Buffer.from([0x25, 0x88])) || before.includes(Buffer.from([0x88, 0x25]))), "the made-up picture has a camera and a place");

  for (const file of ["in.jpg", "in.heic"]) {
    const entry = copy(file);
    assert.equal(entry.taken_at, "2025-02-15T10:20:30", "the time on the clock where it was taken");
    for (const [size, side] of [["large", 2048], ["small", 1000], ["tiny", 360]]) {
      const name = at(`${entry.id}-${size}.jpg`), bytes = readFileSync(name), about = await sharp(bytes).metadata();
      assert.equal(about.height, side);
      assert(about.width < about.height, "upright");
      assert(!about.exif && !about.xmp && !about.iptc && !about.icc && !about.orientation, "no details");
      assert(!/SECRET|Exif|GPS|http/.test(bytes.toString("latin1")), "no details anywhere in the file");
      assert.equal(statSync(name).mode & 0o777, 0o600, "only the owner can open it");
      const [r, g] = await sharp(bytes).extract({ left: about.width - 12, top: 8, width: 1, height: 1 }).raw().toBuffer();
      assert(r > 200 && g < 80, "turned the right way");
    }
  }
  assert(copy("in.jpg", "--created", "2024-01-01T12:00:00+0000").taken_at.startsWith("2024-01-01"), "a date corrected in Photos wins");
  console.log("The copies are upright, the right size and hold no private details.");
} finally {
  rmSync(folder, { recursive: true });
}
