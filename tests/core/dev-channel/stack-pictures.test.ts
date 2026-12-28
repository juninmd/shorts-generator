import { beforeEach, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ probe: vi.fn(), ffmpeg: vi.fn() }));
vi.mock("../../../src/core/ffmpeg-bin.js", () => ({ probeVideoStream: m.probe }));
vi.mock("../../../src/core/ffmpeg-run.js", () => ({ runFfmpeg: m.ffmpeg }));

import { stackPictures } from "../../../src/core/dev-channel/stack-pictures.js";

beforeEach(() => vi.clearAllMocks());

it("keeps the first picture whole and fills the rest with the second", async () => {
  m.probe.mockResolvedValue({ width: 1200, height: 600 });
  expect(await stackPictures("/card.png", "/shot.png", "/d/pair.png")).toBe("/d/pair.png");
  const graph = m.ffmpeg.mock.calls[0]![0].join(" ");
  expect(graph).toContain("[0:v]scale=1080:540");
  expect(graph).toContain("crop=1080:996");
});

it("refuses a tall or unreadable first picture, which leaves no useful room", async () => {
  for (const stream of [{ width: 1000, height: 1200 }, {}]) {
    m.probe.mockResolvedValue(stream);
    expect(await stackPictures("/a.png", "/b.png", "/o.png")).toBeNull();
  }
  expect(m.ffmpeg).not.toHaveBeenCalled();
});
