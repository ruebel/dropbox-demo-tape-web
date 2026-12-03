import {
  defineLanguageFacet,
  Language,
  languageDataProp,
} from "@codemirror/language";
import { GFM, parser as baseParser } from "@lezer/markdown";

/*
 * Markdown for CodeMirror, built from @lezer/markdown with GitHub's additions
 * (task lists, strikethrough, tables). @codemirror/lang-markdown would also
 * load the HTML, CSS and JavaScript grammars for code blocks, which more than
 * doubles the editor's size.
 */

const data = defineLanguageFacet({
  commentTokens: { block: { close: "-->", open: "<!--" } },
});

const parser = baseParser.configure([
  GFM,
  { props: [languageDataProp.add({ Document: data })] },
]);

export const markdownLanguage = new Language(data, parser, [], "markdown");
