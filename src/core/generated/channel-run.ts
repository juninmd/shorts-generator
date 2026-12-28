import path from "node:path";
import { deliverVideo, type Delivery } from "../approval/deliver-video.js";
import type { GeneratedVideo } from "../approval/approval-types.js";
import type { PipelineConfig } from "../../types.js";
import { devFlow } from "../dev-channel/dev-flow.js";
import { gameFlow } from "../game-story/game-flow.js";
import { radarFlow } from "../radar/radar-flow.js";
import { withoutTopic, type ContentHistory } from "./content-history.js";
import type { Flow, FlowContext } from "./flow-types.js";

export const FLOWS: Record<Flow["name"], Flow> = { dev: devFlow, achados: radarFlow, game: gameFlow };

export interface ChannelRunOptions extends Omit<FlowContext, "config" | "history" | "now"> {
  readonly now?: Date;
}

/** Arguments that make another take of the same subject. A free-topic video gets a new topic instead. */
function redoArgs(flow: Flow, channelId: string, format: string, topic: string): string[] {
  const subject = flow.name === "dev" && format === "practice" ? [] : ["--topic", topic];
  return ["--flow", flow.name, "--managed-channel", channelId, "--format", format, ...subject];
}

export interface ChannelVideo {
  readonly video: GeneratedVideo;
  /** Call after the delivery: an ordered flow only moves on once the video reached the owner. */
  readonly delivered: () => Promise<void>;
}

/** Generates one video of a channel. Except in an ordered flow, a crash after this never repeats the subject. */
export async function generateForChannel(
  flow: Flow,
  config: PipelineConfig,
  history: ContentHistory,
  options: ChannelRunOptions,
): Promise<ChannelVideo> {
  const { video, format, topic } = await flow.run({ ...options, config, history: options.topic ? withoutTopic(history, options.topic) : history, now: options.now ?? new Date() });
  const channelId = config.managedRun?.channelId ?? "local";
  const remember = () => history.add(`${flow.name}:${format}`, topic, video.title);
  if (!flow.ordered) await remember();
  const made: GeneratedVideo = {
    ...video,
    videoPath: path.resolve(video.videoPath),
    channelId,
    channelName: config.managedRun?.channelName,
    flow: flow.name,
    redo: redoArgs(flow, channelId, format, topic),
  };
  return { video: made, delivered: async () => { if (flow.ordered) await remember(); } };
}

export const deliverChannelVideo = (flow: Flow, video: GeneratedVideo, config: PipelineConfig): Promise<Delivery> =>
  deliverVideo(video, config, flow.idleAfterHours);
