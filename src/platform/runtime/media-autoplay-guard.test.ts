import { describe, expect, it } from "vitest";
import { createAutoplayPolicy, USER_PLAY_INTENT_MS } from "./media-autoplay-guard";

type FakeNode = { matches: string[]; parent: FakeNode | null; closest(selector: string): FakeNode | null; contains(other: FakeNode): boolean };

function node(parent: FakeNode | null, ...matches: string[]): FakeNode {
  const self: FakeNode = {
    matches,
    parent,
    closest(selector) {
      const wanted = selector.split(",").map((part) => part.trim());
      for (let current: FakeNode | null = self; current; current = current.parent) {
        if (current.matches.some((match) => wanted.includes(match))) return current;
      }
      return null;
    },
    contains(other) {
      for (let current: FakeNode | null = other; current; current = current.parent) if (current === self) return true;
      return false;
    },
  };
  return self;
}

function timeline() {
  const root = node(null);
  const player = node(node(root, 'article[data-testid="tweet"]'), '[data-testid="videoPlayer"]');
  const video = node(player, "video");
  const otherVideo = node(node(node(root), '[data-testid="videoPlayer"]'), "video");
  return { root, player, video, otherVideo, playButton: node(player) };
}

describe("media autoplay policy", () => {
  it("blocks plays nobody asked for", () => {
    const { video } = timeline();
    expect(createAutoplayPolicy(() => 0).allows(video as never)).toBe(false);
  });

  it("allows a play started by pressing that video's player, and keeps allowing it", () => {
    let time = 0;
    const policy = createAutoplayPolicy(() => time);
    const { video, playButton } = timeline();
    policy.noteGesture(playButton as never);
    time = 200;
    expect(policy.allows(video as never)).toBe(true);
    time = 60_000;
    expect(policy.allows(video as never)).toBe(true);
  });

  it("does not let a press on one player start a different video", () => {
    const policy = createAutoplayPolicy(() => 0);
    const { playButton, otherVideo } = timeline();
    policy.noteGesture(playButton as never);
    expect(policy.allows(otherVideo as never)).toBe(false);
  });

  it("ignores presses outside media and stale intent", () => {
    let time = 0;
    const policy = createAutoplayPolicy(() => time);
    const { root, video, playButton } = timeline();
    policy.noteGesture(node(root) as never);
    expect(policy.allows(video as never)).toBe(false);
    policy.noteGesture(playButton as never);
    time = USER_PLAY_INTENT_MS + 1;
    expect(policy.allows(video as never)).toBe(false);
  });

  it("requires a separate gesture in an unrelated viewer", () => {
    const policy = createAutoplayPolicy(() => 0);
    const { root, playButton } = timeline();
    const dialogVideo = node(node(root, '[role="dialog"]'), "video");
    expect(policy.allows(dialogVideo as never)).toBe(false);
    policy.noteGesture(playButton as never);
    expect(policy.allows(dialogVideo as never)).toBe(false);
    policy.noteGesture(dialogVideo as never);
    expect(policy.allows(dialogVideo as never)).toBe(true);
  });

  it("revokes playback when a virtualized cell changes source", () => {
    const policy = createAutoplayPolicy(() => 0);
    const { video, playButton } = timeline();
    const media = Object.assign(video, { currentSrc: "first" });
    policy.noteGesture(playButton as never);
    expect(policy.allows(media as never)).toBe(true);
    media.currentSrc = "next";
    expect(policy.allows(media as never)).toBe(false);
  });

  it("leaves milXdy's own media alone", () => {
    const { root } = timeline();
    const own = node(node(root, '[id^="milxdy-"]'), "video");
    expect(createAutoplayPolicy(() => 0).allows(own as never)).toBe(true);
  });
});
