import { vi } from "vitest";
import { MultipleChoiceQuestion } from "../src/apis/BaseTriviaApi";

export const mcq = (n: number, over: Partial<MultipleChoiceQuestion> = {}): MultipleChoiceQuestion => ({
  question: `Question ${n}?`,
  options: ["right", "w1", "w2", "w3"],
  answer: "right",
  metadata: null,
  ...over,
});

export const fakeChannel = () => {
  const messages: { payload: any; edit: ReturnType<typeof vi.fn> }[] = [];
  const send = vi.fn(async (payload: any) => {
    const m = { payload, edit: vi.fn(async () => undefined) };
    messages.push(m);
    return m;
  });
  return { send, messages };
};

export const fakeCommand = (over: Record<string, any> = {}) => {
  const opts: Record<string, any> = { topic: "space", rounds: null, ...(over.opts ?? {}) };
  const calls: string[] = [];
  const i: any = {
    commandName: "trivia",
    channelId: "chan1",
    user: { id: "host" },
    channel: over.channel ?? fakeChannel(),
    memberPermissions: over.perms ?? null,
    options: { getString: (n: string) => opts[n] ?? null, getInteger: (n: string) => opts[n] ?? null },
    reply: vi.fn(async () => calls.push("reply")),
    deferReply: vi.fn(async () => calls.push("defer")),
    editReply: vi.fn(async () => calls.push("edit")),
    ...over.extra,
  };
  i.calls = calls;
  return i;
};

export const fakeButton = (customId: string, userId: string, channelId = "chan1") => ({
  customId,
  channelId,
  user: { id: userId },
  reply: vi.fn(async () => undefined),
});
