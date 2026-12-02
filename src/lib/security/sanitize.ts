import sanitizeHtml from "sanitize-html";

export function sanitizePlainText(input: string): string {
  const stripped = sanitizeHtml(input, {
    allowedTags: [],
    allowedAttributes: {},
    disallowedTagsMode: "discard"
  });
  return stripped.trim();
}

export function sanitizeRichTextHtml(htmlInput: string): string {
  return sanitizeHtml(htmlInput, {
    allowedTags: [
      "p",
      "br",
      "strong",
      "em",
      "code",
      "pre",
      "ul",
      "ol",
      "li",
      "blockquote",
      "h2",
      "h3",
      "a"
    ],
    allowedAttributes: {
      a: ["href", "rel", "target"]
    },
    allowedSchemes: ["https", "http"],
    allowedSchemesByTag: {
      a: ["https", "http"]
    },
    transformTags: {
      a: (_tagName, attribs) => ({
        tagName: "a",
        attribs: {
          href: attribs.href || "#",
          rel: "noopener noreferrer nofollow",
          target: "_blank"
        }
      })
    },
    disallowedTagsMode: "discard"
  });
}
