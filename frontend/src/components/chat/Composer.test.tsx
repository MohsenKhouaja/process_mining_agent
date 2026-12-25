import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatState } from "@/lib/useObserveChat";
import { Composer } from "./Composer";

const state = (over: Partial<ChatState> = {}) => ({ dataset: null, running: false, draft: null, clearDraft: vi.fn(), send: vi.fn(async () => {}), cancel: vi.fn(), ...over }) as unknown as ChatState;
const box = () => screen.getByRole<HTMLTextAreaElement>("textbox");
const type = (value: string) => fireEvent.change(box(), { target: { value } });

beforeEach(() => vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} })));
afterEach(() => {
  if (screen.queryByRole("textbox")) type("");
  cleanup();
});

describe("the question box", () => {
  it("sends on Enter and empties; Shift+Enter and an unfinished word do not send", () => {
    const chat = state();
    render(<Composer chat={chat} />);
    type("Where do orders wait?");
    fireEvent.keyDown(box(), { key: "Enter", shiftKey: true });
    fireEvent.keyDown(box(), { key: "Enter", isComposing: true });
    expect(chat.send).not.toHaveBeenCalled();
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(chat.send).toHaveBeenCalledExactlyOnceWith("Where do orders wait?");
    expect(box().value).toBe("");
  });

  it("does not send blanks, and while an answer runs keeps the text and offers Stop", () => {
    const chat = state();
    const { rerender } = render(<Composer chat={chat} />);
    type("   ");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Send" }).disabled).toBe(true);
    fireEvent.keyDown(box(), { key: "Enter" });
    const busy = state({ running: true });
    rerender(<Composer chat={busy} />);
    type("next one");
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(chat.send).not.toHaveBeenCalled();
    expect(busy.send).not.toHaveBeenCalled();
    expect(box().value).toBe("next one");
    fireEvent.click(screen.getByRole("button", { name: "Stop answering" }));
    fireEvent.keyDown(box(), { key: "Escape" });
    expect(busy.cancel).toHaveBeenCalledTimes(2);
  });

  it("keeps unsent text when the box is replaced, and takes a question from a link", () => {
    const first = render(<Composer chat={state()} />);
    type("half a thought");
    first.unmount();
    const second = render(<Composer chat={state()} />);
    expect(box().value).toBe("half a thought");
    const linked = state({ draft: "From a link" });
    second.rerender(<Composer chat={linked} />);
    expect(box().value).toBe("From a link");
    expect(linked.clearDraft).toHaveBeenCalled();
    expect(linked.send).not.toHaveBeenCalled();
  });
});
