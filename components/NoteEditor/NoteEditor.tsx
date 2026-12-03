"use client";

import { history, defaultKeymap, historyKeymap } from "@codemirror/commands";
import { Annotation, Compartment, EditorState } from "@codemirror/state";
import { EditorView, keymap, placeholder as placeholderText } from "@codemirror/view";
import { useEffect, useMemo, useRef, useState } from "react";

import { TrackRef } from "@/utils/trackNotes";
import {
  livePreview,
  TimestampOptions,
  timestampsFacet,
  trackIdsFacet,
} from "./livePreview";
import { markdownLanguage } from "./markdown";
import { noteEditorTheme, sourceMode } from "./theme";

export type NoteEditorMode = "preview" | "source";

type NoteEditorProps = {
  // The editor's name for screen readers, such as "Note for Intro"
  ariaLabel: string;
  className?: string;
  // "preview" hides markdown marks except on the cursor's line. "source"
  // shows the text as it is.
  mode?: NoteEditorMode;
  onBlur?: (text: string) => void;
  onChange?: (text: string) => void;
  onFocus?: () => void;
  // Makes timestamps such as "1:20" clickable in preview. Gets the time and,
  // with `tracks`, the track whose section the timestamp is in.
  onTimestampClick?: (ms: number, trackId: string | null) => void;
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
 * Replaces the editor's text with `value`, unless the user is typing in it
 * or it already shows it. Not reported through onChange.
 */
function syncWithValue(view: EditorView, value: string) {
  // The editor was removed, or the user is typing, or it already shows it
  if (!view.dom.isConnected || view.hasFocus || view.state.doc.toString() === value) {
    return;
  }

  view.dispatch({
    annotations: fromProps.of(true),
    changes: { from: 0, insert: value, to: view.state.doc.length },
  });
}

function modeExtension(mode: NoteEditorMode) {
  return mode === "source" ? sourceMode : livePreview;
}

/**
 * A markdown editor for a note or lyrics, with Obsidian-style live preview.
 * It edits the text itself, so a save changes only what the user typed.
 * A new `value` replaces the text unless the editor has focus, so an update
 * from elsewhere does not move the cursor while the user types.
 */
export function NoteEditor({
  ariaLabel,
  className,
  mode = "preview",
  onBlur,
  onChange,
  onFocus,
  onTimestampClick,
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
    mode: new Compartment(),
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
    mode,
    onBlur,
    onChange,
    onFocus,
    onTimestampClick,
    placeholder,
    readOnly,
    tracks,
    value,
  });

  useEffect(() => {
    propsRef.current = {
      ariaLabel,
      mode,
      onBlur,
      onChange,
      onFocus,
      onTimestampClick,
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
          markdownLanguage,
          noteEditorTheme,
          EditorView.lineWrapping,
          compartments.mode.of(modeExtension(props.mode)),
          compartments.readOnly.of(EditorView.editable.of(!props.readOnly)),
          compartments.placeholder.of(placeholderText(props.placeholder)),
          compartments.ariaLabel.of(
            EditorView.contentAttributes.of({ "aria-label": props.ariaLabel })
          ),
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

  useEffect(() => {
    if (viewRef.current) syncWithValue(viewRef.current, value);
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
