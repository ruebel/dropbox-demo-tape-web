import {
  defineLanguageFacet,
  Language,
  languageDataProp,
} from "@codemirror/language";
import { Tag } from "@lezer/highlight";
import { GFM, MarkdownConfig, parser as baseParser } from "@lezer/markdown";

import { readMentionAt } from "@/utils/mentions";

/*
 * Markdown for CodeMirror, built from @lezer/markdown with GitHub's additions
 * (task lists, strikethrough, tables). @codemirror/lang-markdown would also
 * load the HTML, CSS and JavaScript grammars for code blocks, which more than
 * doubles the editor's size.
 */

const data = defineLanguageFacet({
  commentTokens: { block: { close: "-->", open: "<!--" } },
});

// The highlight tag of a tag of a person, for its color in source mode
export const mentionTag = Tag.define();

const AT_SIGN = "@".charCodeAt(0);

/**
 * Reads a tag of a person, such as "@[Sam Lee](dbid:AAH4f…)", as one
 * "Mention" node. It runs at the "@", so the link rule never sees the
 * "[Sam Lee](dbid:…)" part.
 */
const mentions: MarkdownConfig = {
  defineNodes: [{ name: "Mention", style: mentionTag }],
  parseInline: [
    {
      name: "Mention",
      parse(cx, next, pos) {
        if (next !== AT_SIGN) return -1;
        const mention = readMentionAt(cx.slice(pos, cx.end), 0);
        if (!mention) return -1;
        return cx.addElement(cx.elt("Mention", pos, pos + mention.to));
      },
    },
  ],
};

const parser = baseParser.configure([
  GFM,
  mentions,
  { props: [languageDataProp.add({ Document: data })] },
]);

export const markdownLanguage = new Language(data, parser, [], "markdown");
