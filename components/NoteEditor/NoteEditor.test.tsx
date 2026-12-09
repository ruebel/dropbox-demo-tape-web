import {
  acceptCompletion,
  closeCompletion,
  completionStatus,
  currentCompletions,
} from "@codemirror/autocomplete";
import { deleteCharBackward } from "@codemirror/commands";
import { EditorView } from "@codemirror/view";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { NoteEditor } from "@/components/NoteEditor/NoteEditor";

function getView(container: HTMLElement) {
  const editor = container.querySelector(".cm-editor") as HTMLElement;
  return EditorView.findFromDOM(editor) as EditorView;
}

// Types at the end of the text, the way the user would
function typeAtEnd(view: EditorView, text: string) {
  act(() => {
    const end = view.state.doc.length;
    view.dispatch({ changes: { from: end, insert: text }, userEvent: "input.type" });
  });
}

// Types at the end of the text and leaves the cursor after it, for the "@"
// menu, which reads the text before the cursor
function typeWithCursor(view: EditorView, text: string) {
  act(() => {
    const end = view.state.doc.length;
    view.dispatch({
      changes: { from: end, insert: text },
      selection: { anchor: end + text.length },
      userEvent: "input.type",
    });
  });
}

describe("NoteEditor", () => {
  afterEach(() => {
    cleanup();
  });

  it("shows the text and names the editor", () => {
    const { container } = render(
      <NoteEditor ariaLabel="Note for Intro" value="Needs more bass" />
    );

    const content = container.querySelector(".cm-content") as HTMLElement;
    expect(content.textContent).toBe("Needs more bass");
    expect(content.getAttribute("aria-label")).toBe("Note for Intro");
  });

  it("reports what the user types", () => {
    const onChange = vi.fn();
    const { container } = render(
      <NoteEditor ariaLabel="Note" onChange={onChange} value="A" />
    );

    typeAtEnd(getView(container), "B");

    expect(onChange).toHaveBeenCalledWith("AB");
  });

  it("shows a new value without reporting it as a change", () => {
    const onChange = vi.fn();
    const { container, rerender } = render(
      <NoteEditor ariaLabel="Note" onChange={onChange} value="Old" />
    );

    rerender(<NoteEditor ariaLabel="Note" onChange={onChange} value="New" />);

    expect(getView(container).state.doc.toString()).toBe("New");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("keeps the user's text when a new value only tidies it while it has focus", () => {
    const { container, rerender } = render(
      <NoteEditor ariaLabel="Note" value="Typing" />
    );
    const view = getView(container);
    vi.spyOn(view, "hasFocus", "get").mockReturnValue(true);
    typeAtEnd(view, " more\n\n");

    // Like a note saved with its blank lines trimmed while the user types
    rerender(<NoteEditor ariaLabel="Note" value="Typing more" />);

    expect(view.state.doc.toString()).toBe("Typing more\n\n");
  });

  it("shows the latest value once the user is done typing", async () => {
    const onBlur = vi.fn();
    const onFocus = vi.fn();
    const { container, rerender } = render(
      <NoteEditor ariaLabel="Note" onBlur={onBlur} onFocus={onFocus} value="Typing" />
    );
    const view = getView(container);

    act(() => view.focus());
    await waitFor(() => expect(onFocus).toHaveBeenCalled());
    typeAtEnd(view, " more\n\n");
    rerender(
      <NoteEditor ariaLabel="Note" onBlur={onBlur} onFocus={onFocus} value="Typing more" />
    );
    expect(view.state.doc.toString()).toBe("Typing more\n\n");

    act(() => view.contentDOM.blur());

    await waitFor(() => expect(view.state.doc.toString()).toBe("Typing more"));
    expect(onBlur).toHaveBeenCalledWith("Typing more\n\n");
  });

  describe("a new value while the user types", () => {
    // An editor with focus, showing `value`, with the cursor at the end
    function renderFocused(value: string, onChange = vi.fn()) {
      const result = render(<NoteEditor ariaLabel="Note" onChange={onChange} value={value} />);
      const view = getView(result.container);
      vi.spyOn(view, "hasFocus", "get").mockReturnValue(true);
      act(() => view.dispatch({ selection: { anchor: view.state.doc.length } }));
      const rerender = (next: string) =>
        result.rerender(<NoteEditor ariaLabel="Note" onChange={onChange} value={next} />);
      return { onChange, rerender, view };
    }

    it("merges someone else's change and keeps the cursor in place", () => {
      const { onChange, rerender, view } = renderFocused("Verse\nChorus");
      typeAtEnd(view, "!");
      act(() => view.dispatch({ selection: { anchor: view.state.doc.length } }));
      // The notes take what the user typed
      rerender("Verse\nChorus!");
      onChange.mockClear();

      // A save merged in someone else's edit to the first line
      rerender("Verse, theirs\nChorus!");

      expect(view.state.doc.toString()).toBe("Verse, theirs\nChorus!");
      expect(view.state.selection.main.head).toBe(view.state.doc.length);
      expect(onChange).not.toHaveBeenCalled();
    });

    it("shows someone else's text when the user has not typed since", () => {
      const { rerender, view } = renderFocused("Verse");

      rerender("Their verse");

      expect(view.state.doc.toString()).toBe("Their verse");
    });

    it("reports a merged text that keeps some of the user's text", () => {
      const { onChange, rerender, view } = renderFocused("Verse\nChorus");
      // Trimmed from the notes, so the value does not change
      typeAtEnd(view, "\n\n");
      onChange.mockClear();

      rerender("Verse, theirs\nChorus");

      expect(view.state.doc.toString()).toBe("Verse, theirs\nChorus\n\n");
      expect(onChange).toHaveBeenCalledWith("Verse, theirs\nChorus\n\n");
    });
  });

  it("calls the latest onChange after a rerender", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { container, rerender } = render(
      <NoteEditor ariaLabel="Note" onChange={first} value="" />
    );

    rerender(<NoteEditor ariaLabel="Note" onChange={second} value="" />);
    typeAtEnd(getView(container), "A");

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith("A");
  });

  it("switches between preview and source mode", () => {
    const { container, rerender } = render(
      <NoteEditor ariaLabel="Note" value="**bold**" />
    );
    const editor = () => container.querySelector(".cm-editor") as HTMLElement;
    expect(editor().classList.contains("cm-source")).toBe(false);

    rerender(<NoteEditor ariaLabel="Note" mode="source" value="**bold**" />);

    expect(editor().classList.contains("cm-source")).toBe(true);
    expect(container.querySelector(".cm-content")?.textContent).toBe("**bold**");
  });

  it("hides markdown marks in preview mode", () => {
    const { container } = render(<NoteEditor ariaLabel="Note" value="**bold**" />);

    expect(container.querySelector(".cm-content")?.textContent).toBe("bold");
  });

  describe("tags", () => {
    const SAM = "dbid:AAH4f99T0taONIb-OurWxbNQ6ywGRopQngc";
    const TAG = `@[Sam Lee](${SAM})`;

    it("shows a tag as a chip with the person's name", () => {
      const { container } = render(<NoteEditor ariaLabel="Note" value={`Ask ${TAG}`} />);

      const chip = container.querySelector(".cm-lp-mention") as HTMLElement;
      expect(chip.textContent).toBe("@Sam Lee");
      expect(chip.classList.contains("cm-lp-mentionMe")).toBe(false);
      expect(container.querySelector(".cm-content")?.textContent).toBe("Ask @Sam Lee");
    });

    it("highlights a tag of the current user", () => {
      const { container, rerender } = render(
        <NoteEditor ariaLabel="Note" value={TAG} />
      );

      rerender(<NoteEditor ariaLabel="Note" currentAccountId={SAM} value={TAG} />);

      const chip = container.querySelector(".cm-lp-mention") as HTMLElement;
      expect(chip.classList.contains("cm-lp-mentionMe")).toBe(true);
    });

    it("removes the whole tag with one Backspace", () => {
      const onChange = vi.fn();
      const { container } = render(
        <NoteEditor ariaLabel="Note" onChange={onChange} value={`Ask ${TAG}`} />
      );
      const view = getView(container);

      act(() => {
        view.dispatch({ selection: { anchor: view.state.doc.length } });
        deleteCharBackward(view);
      });

      expect(onChange).toHaveBeenCalledWith("Ask ");
    });

    it("shows the token as it is in source mode", () => {
      const { container } = render(
        <NoteEditor ariaLabel="Note" mode="source" value={TAG} />
      );

      expect(container.querySelector(".cm-lp-mention")).toBeNull();
      expect(container.querySelector(".cm-content")?.textContent).toBe(TAG);
    });

    describe("the @ menu", () => {
      const PEOPLE = [
        { accountId: SAM, name: "Sam Lee" },
        { accountId: "dbid:alex", name: "Alex" },
      ];

      it("puts in a tag for the person the user picks", async () => {
        const onChange = vi.fn();
        const { container } = render(
          <NoteEditor ariaLabel="Note" onChange={onChange} people={PEOPLE} value="Ask " />
        );
        const view = getView(container);
        view.focus();

        typeWithCursor(view, "@sa");
        await waitFor(() => {
          expect(currentCompletions(view.state).map((option) => option.label)).toEqual([
            "Sam Lee",
          ]);
        });
        // The menu ignores a pick for a moment after it opens, so a fast
        // Enter does not pick by mistake
        await waitFor(() => {
          let isPicked = false;
          act(() => {
            isPicked = acceptCompletion(view);
          });
          expect(isPicked).toBe(true);
        });

        expect(onChange).toHaveBeenLastCalledWith(`Ask ${TAG} `);
      });

      it("closes with Escape without changing the text", async () => {
        const { container } = render(
          <NoteEditor ariaLabel="Note" people={PEOPLE} value="" />
        );
        const view = getView(container);
        view.focus();

        typeWithCursor(view, "@");
        await waitFor(() => expect(completionStatus(view.state)).toBe("active"));
        act(() => {
          closeCompletion(view);
        });

        expect(completionStatus(view.state)).toBeNull();
        expect(view.state.doc.toString()).toBe("@");
      });

      it("opens nothing in chords mode", async () => {
        const { container } = render(
          <NoteEditor ariaLabel="Chords" mode="plain" people={PEOPLE} value="" />
        );
        const view = getView(container);
        view.focus();

        typeWithCursor(view, "@");
        // The menu waits a moment after typing before it opens
        await new Promise((resolve) => setTimeout(resolve, 150));

        expect(completionStatus(view.state)).toBeNull();
      });
    });
  });

  it("does not let the user edit a read-only editor", () => {
    const { container } = render(
      <NoteEditor ariaLabel="Note" readOnly={true} value="A" />
    );

    const content = container.querySelector(".cm-content") as HTMLElement;
    expect(content.getAttribute("contenteditable")).toBe("false");
  });

  it("toggles a task when the user clicks its checkbox", () => {
    const onChange = vi.fn();
    const { container } = render(
      <NoteEditor ariaLabel="Note" onChange={onChange} value="- [ ] Fix the click" />
    );

    const checkbox = container.querySelector(".cm-lp-check") as HTMLElement;
    act(() => {
      checkbox.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    });

    expect(onChange).toHaveBeenCalledWith("- [x] Fix the click");
  });

  it("does not toggle a task in a read-only editor", () => {
    const onChange = vi.fn();
    const { container } = render(
      <NoteEditor
        ariaLabel="Note"
        onChange={onChange}
        readOnly={true}
        value="- [ ] Fix the click"
      />
    );

    const checkbox = container.querySelector(".cm-lp-check") as HTMLElement;
    act(() => {
      checkbox.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    });

    expect(onChange).not.toHaveBeenCalled();
    expect(getView(container).state.doc.toString()).toBe("- [ ] Fix the click");
  });

  it("labels a track comment for a track not in the playlist", () => {
    const { container } = render(
      <NoteEditor
        ariaLabel="Notes file"
        tracks={[{ id: "id:other", name: "Other.mp3" }]}
        value={"## Old Take\n<!-- track: id:gone -->\nKept"}
      />
    );

    expect(container.querySelector(".cm-lp-trackLabel")?.textContent).toBe(
      "Not in this playlist"
    );
  });

  describe("timestamps", () => {
    function clickTimestamp(container: HTMLElement, text: string) {
      const timestamp = [...container.querySelectorAll(".cm-lp-time")].find(
        (element) => element.textContent === text
      ) as HTMLElement;
      act(() => {
        timestamp.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      });
    }

    it("reports the time of a clicked timestamp", () => {
      const onTimestampClick = vi.fn();
      const { container } = render(
        <NoteEditor
          ariaLabel="Note"
          onTimestampClick={onTimestampClick}
          value="The vocal comes in late at 1:20"
        />
      );

      clickTimestamp(container, "1:20");

      expect(onTimestampClick).toHaveBeenCalledWith(80_000, null);
      expect(getView(container).hasFocus).toBe(false);
    });

    it("reports the track whose section has the timestamp", () => {
      const onTimestampClick = vi.fn();
      const { container } = render(
        <NoteEditor
          ariaLabel="Notes file"
          onTimestampClick={onTimestampClick}
          tracks={[{ id: "id:intro", name: "Intro.mp3" }]}
          value={"## Intro\n<!-- track: id:intro -->\nThe click at 0:04"}
        />
      );

      clickTimestamp(container, "0:04");

      expect(onTimestampClick).toHaveBeenCalledWith(4_000, "id:intro");
    });

    it("calls the latest onTimestampClick after a rerender", () => {
      const first = vi.fn();
      const second = vi.fn();
      const { container, rerender } = render(
        <NoteEditor ariaLabel="Note" onTimestampClick={first} value="At 1:20" />
      );
      rerender(<NoteEditor ariaLabel="Note" onTimestampClick={second} value="At 1:20" />);

      clickTimestamp(container, "1:20");

      expect(first).not.toHaveBeenCalled();
      expect(second).toHaveBeenCalledWith(80_000, null);
    });

    it("leaves timestamps as text without onTimestampClick or in source mode", () => {
      const { container, rerender } = render(
        <NoteEditor ariaLabel="Note" value="At 1:20" />
      );
      expect(container.querySelector(".cm-lp-time")).toBeNull();

      rerender(
        <NoteEditor ariaLabel="Note" mode="source" onTimestampClick={vi.fn()} value="At 1:20" />
      );
      expect(container.querySelector(".cm-lp-time")).toBeNull();
    });
  });

  describe("plain mode", () => {
    const CHORDS = "G       C      **D**\nAmazing grace at 1:20";

    it("shows the text as it is, in a monospace font, without wrapping lines", () => {
      const { container } = render(<NoteEditor ariaLabel="Chords" mode="plain" value={CHORDS} />);

      const editor = container.querySelector(".cm-editor") as HTMLElement;
      expect(editor.classList.contains("cm-plain")).toBe(true);
      expect(getView(container).state.doc.toString()).toBe(CHORDS);
      expect(container.querySelector(".cm-content")?.textContent).toContain("**D**");
      expect(container.querySelector(".cm-lineWrapping")).toBeNull();
    });

    it("does not color markdown, which source mode does", () => {
      const { container, rerender } = render(
        <NoteEditor ariaLabel="Chords" mode="plain" value="# G" />
      );

      expect(container.querySelector(".cm-line span")).toBeNull();

      rerender(<NoteEditor ariaLabel="Chords" mode="source" value="# G" />);

      expect(container.querySelector(".cm-line span")).toBeTruthy();
    });

    it("makes timestamps clickable", () => {
      const onTimestampClick = vi.fn();
      const { container } = render(
        <NoteEditor
          ariaLabel="Chords"
          mode="plain"
          onTimestampClick={onTimestampClick}
          value={CHORDS}
        />
      );

      const timestamp = container.querySelector(".cm-lp-time") as HTMLElement;
      act(() => {
        timestamp.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      });

      expect(onTimestampClick).toHaveBeenCalledWith(80_000, null);
    });

    it("wraps lines again when it changes to preview", () => {
      const { container, rerender } = render(
        <NoteEditor ariaLabel="Chords" mode="plain" value={CHORDS} />
      );

      rerender(<NoteEditor ariaLabel="Chords" mode="preview" value={CHORDS} />);

      expect(container.querySelector(".cm-lineWrapping")).toBeTruthy();
      expect(container.querySelector(".cm-plain")).toBeNull();
    });
  });
});
