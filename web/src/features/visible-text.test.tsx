import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ChannelCard } from "../components/console-panels";
import type { AdminChannelBundle } from "../types";
import { Step1Identity } from "./admin-channel-editor";
import { Step2Pipeline, Step3Publishing } from "./admin-channel-publish-steps";

const noop = () => {};
const bundle = {
  channel: { id: "demo", slug: "demo", name: "Demo", description: "", status: "active", logoPath: null, watermarkText: "", channelType: "cuts" },
  profile: { videoLimit: 1, minShortDuration: 15, maxShortDuration: 59, targetShorts: null, videoQuery: null, sortByViews: false, aiProvider: "ollama", aiModel: "" },
  focuses: [{ id: "f", key: "musica", label: "Música" }],
  sources: [{ id: "s", kind: "youtube_channel", value: "UC1", label: "Fonte" }],
  publishingAccounts: [],
} as unknown as AdminChannelBundle;

afterEach(cleanup);

describe("code comments stay out of the screen", () => {
  it.each([
    ["channel card", <ChannelCard bundle={bundle} selected={false} onClick={noop} />],
    ["identity step", <Step1Identity draft={bundle} setDraft={noop} />],
    ["pipeline step", <Step2Pipeline draft={bundle} setDraft={noop} />],
    ["publishing step", <Step3Publishing draft={bundle} setDraft={noop} />],
  ])("%s", (_name, screen) => {
    const { container } = render(screen);
    expect(container.textContent).not.toMatch(/v8 ignore|\/\*/);
  });
});
