"use client";

import { history, defaultKeymap, historyKeymap } from "@codemirror/commands";
import { Annotation, Compartment, EditorState } from "@codemirror/state";
import { EditorView, keymap, placeholder as placeholderText } from "@codemirror/view";
import { useEffect, useMemo, useRef, useState } from "react";

import { getLineChanges, mergeLines } from "@/utils/lineMerge";
import { TrackRef } from "@/utils/trackNotes";
import { Person } from "@/utils/types";
import {
  currentAccountFacet,
  livePreview,
  TimestampOptions,
  timestampsFacet,
  timestampsOnly,
  trackIdsFacet,
} from "./livePreview";
import { markdownLanguage } from "./markdown";
import { mentionMenu, peopleFacet } from "./mentionMenu";
import { markdownHighlighting, noteEditorTheme, plainModeClass, sourceMode } from "./theme";

// "preview" and "source" edit markdown. "plain" edits text that is not
// markdown, such as chords, where the spaces line chords up over words.
export type NoteEditorMode = "preview" | "source" | "plain";

type NoteEditorProps = {
  // The editor's name for screen readers, such as "Note for Intro"
  ariaLabel: string;
  className?: string;
  // The current user's account id. In preview, their tags are highlighted.
  currentAccountId?: string;
  // "preview" hides markdown marks except on the cursor's line. "source"
  // shows the text as it is. "plain" shows the text as it is in a
  // monospace font, without markdown colors, and scrolls long lines
  // sideways instead of wrapping them. Timestamps can be clicked in
  // "preview" and "plain".
  mode?: NoteEditorMode;
  onBlur?: (text: string) => void;
  onChange?: (text: string) => void;
  onFocus?: () => void;
  // Makes timestamps such as "1:20" clickable in preview. Gets the time and,
  // with `tracks`, the track whose section the timestamp is in.
  onTimestampClick?: (ms: number, trackId: string | null) => void;
  // The people that typing "@" lists, in preview and source mode
  people?: readonly Person[];
  placeholder?: string;
  readOnly?: boolean;
  // The playlist's tracks, for a text with a section per track. In preview,
  // a track comment for any other track gets a "Not in this playlist" label,
  // and only timestamps in these tracks' sections can be clicked. Without
  // it, every track comment is hidden, and every timestamp can be clicked.
  tracks?: TrackRef[];
  value: string;
};

function getTrackIds(tracks: TrackRef[] | undefined) {
  return tracks ? new Set(tracks.map((track) => track.id)) : null;
}

/**
 * The timestamp settings for the editor. The click goes to the latest
 * onTimestampClick, so a new callback does not change the settings.
 */
function getTimestampOptions(
  propsRef: { current: Pick<NoteEditorProps, "onTimestampClick"> },
  tracks: TrackRef[] | undefined
): TimestampOptions | null {
  if (!propsRef.current.onTimestampClick) return null;
  return {
    onClick: (ms, trackId) => propsRef.current.onTimestampClick?.(ms, trackId),
    tracks: tracks ?? null,
  };
}

// Marks a change that came from the `value` prop, so it is not reported back
// through onChange
const fromProps = Annotation.define<boolean>();

/**
 * Shows `value` in the editor. Without focus, replaces the text. Not
 * reported through onChange.
 *
 * With focus, the user may be typing, so it changes only the lines that
 * changed from `previous` (the value before) to `value`, such as someone
 * else's edits merged in by a save. Where the user changed the same lines,
 * it keeps their text. Then a value that only tidies what the user typed,
 * such as a note with its blank lines trimmed, changes nothing.
 */
function syncWithValue(view: EditorView, value: string, previous?: string) {
  const text = view.state.doc.toString();
  // The editor was removed, or it already shows the value
  if (!view.dom.isConnected || text === value) return;

  if (!view.hasFocus) {
    view.dispatch({
      annotations: fromProps.of(true),
      changes: { from: 0, insert: value, to: view.state.doc.length },
    });
    return;
  }

  if (previous === undefined) return;
  const merged = mergeLines(previous, text, value);
  if (merged === text) return;

  view.dispatch({
    // Reports a result that keeps some of the user's text, so the notes
    // have what the editor shows
    annotations: fromProps.of(merged === value),
    changes: getLineChanges(text, merged),
  });
}

// The same empty list each render, so the editor keeps its settings
const NO_PEOPLE: readonly Person[] = [];

function modeExtension(mode: NoteEditorMode) {
  if (mode === "plain") return [plainModeClass, timestampsOnly];

  return [
    markdownLanguage,
    markdownHighlighting,
    EditorView.lineWrapping,
    mentionMenu,
    mode === "source" ? sourceMode : livePreview,
  ];
}

/**
 * A markdown editor for a note or lyrics, with Obsidian-style live preview,
 * or a plain text editor for chords.
 * It edits the text itself, so a save changes only what the user typed.
 * A new `value` replaces the text unless the editor has focus, so an update
 * from elsewhere does not move the cursor while the user types.
 */
export function NoteEditor({
  ariaLabel,
  className,
  currentAccountId,
  mode = "preview",
  onBlur,
  onChange,
  onFocus,
  onTimestampClick,
  people = NO_PEOPLE,
  placeholder = "",
  readOnly = false,
  tracks,
  value,
}: NoteEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  // Each setting that can change after the editor starts has a compartment,
  // so it changes without making a new editor
  const [compartments] = useState(() => ({
    ariaLabel: new Compartment(),
    currentAccount: new Compartment(),
    mode: new Compartment(),
    people: new Compartment(),
    placeholder: new Compartment(),
    readOnly: new Compartment(),
    timestamps: new Compartment(),
    trackIds: new Compartment(),
  }));
  const trackIds = useMemo(() => getTrackIds(tracks), [tracks]);
  const hasTimestamps = !!onTimestampClick;
  // The latest props, for the editor's listeners and its first state
  const propsRef = useRef({
    ariaLabel,
    currentAccountId,
    mode,
    onBlur,
    onChange,
    onFocus,
    onTimestampClick,
    people,
    placeholder,
    readOnly,
    tracks,
    value,
  });

  useEffect(() => {
    propsRef.current = {
      ariaLabel,
      currentAccountId,
      mode,
      onBlur,
      onChange,
      onFocus,
      onTimestampClick,
      people,
      placeholder,
      readOnly,
      tracks,
      value,
    };
  });

  useEffect(() => {
    const props = propsRef.current;
    const view = new EditorView({
      parent: containerRef.current as HTMLDivElement,
      state: EditorState.create({
        doc: props.value,
        extensions: [
          history(),
          keymap.of([...defaultKeymap, ...historyKeymap]),
          noteEditorTheme,
          compartments.mode.of(modeExtension(props.mode)),
          compartments.readOnly.of(EditorView.editable.of(!props.readOnly)),
          compartments.placeholder.of(placeholderText(props.placeholder)),
          compartments.ariaLabel.of(
            EditorView.contentAttributes.of({ "aria-label": props.ariaLabel })
          ),
          compartments.currentAccount.of(
            currentAccountFacet.of(props.currentAccountId ?? null)
          ),
          compartments.people.of(peopleFacet.of(props.people)),
          compartments.trackIds.of(trackIdsFacet.of(getTrackIds(props.tracks))),
          compartments.timestamps.of(
            timestampsFacet.of(getTimestampOptions(propsRef, props.tracks))
          ),
          EditorView.updateListener.of((update) => {
            const { onBlur, onChange, onFocus } = propsRef.current;
            const isFromProps = update.transactions.some((tr) =>
              tr.annotation(fromProps)
            );
            if (update.docChanged && !isFromProps) {
              onChange?.(update.state.doc.toString());
            }
            if (update.focusChanged) {
              if (update.view.hasFocus) {
                onFocus?.();
              } else {
                onBlur?.(update.state.doc.toString());
                // The value can differ from what the user typed, such as a
                // note with its blank lines trimmed. Show it once they are
                // done. Waits, because an update cannot start another.
                queueMicrotask(() =>
                  syncWithValue(update.view, propsRef.current.value)
                );
              }
            }
          }),
        ],
      }),
    });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, [compartments]);

  // The value from the render before, for merging a new value while the user
  // types
  const previousValueRef = useRef(value);

  useEffect(() => {
    const previous = previousValueRef.current;
    previousValueRef.current = value;
    if (viewRef.current) syncWithValue(viewRef.current, value, previous);
  }, [value]);

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: compartments.mode.reconfigure(modeExtension(mode)),
    });
  }, [compartments, mode]);

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: compartments.readOnly.reconfigure(EditorView.editable.of(!readOnly)),
    });
  }, [compartments, readOnly]);

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: compartments.placeholder.reconfigure(placeholderText(placeholder)),
    });
  }, [compartments, placeholder]);

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: compartments.ariaLabel.reconfigure(
        EditorView.contentAttributes.of({ "aria-label": ariaLabel })
      ),
    });
  }, [ariaLabel, compartments]);

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: compartments.currentAccount.reconfigure(
        currentAccountFacet.of(currentAccountId ?? null)
      ),
    });
  }, [compartments, currentAccountId]);

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: compartments.people.reconfigure(peopleFacet.of(people)),
    });
  }, [compartments, people]);

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: compartments.trackIds.reconfigure(trackIdsFacet.of(trackIds)),
    });
  }, [compartments, trackIds]);

  useEffect(() => {
    // Runs after the first effect, so propsRef has the latest onTimestampClick
    viewRef.current?.dispatch({
      effects: compartments.timestamps.reconfigure(
        timestampsFacet.of(getTimestampOptions(propsRef, tracks))
      ),
    });
  }, [compartments, hasTimestamps, tracks]);

  return <div className={className} ref={containerRef} />;
}
