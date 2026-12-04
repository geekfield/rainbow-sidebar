/**
 * Zero-dependency, XSS-safe Markdown-to-HTML renderer for inline AI replies.
 * Escapes all raw HTML first, then formats fenced code blocks, inline code,
 * headings, bold/italic, safe http(s) links, blockquotes, and lists.
 */

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderInlineMarkdown(escapedLine) {
  const codeTokens = [];
  let s = escapedLine.replace(/`([^`]+)`/g, (_m, code) => {
    const idx = codeTokens.length;
    codeTokens.push(`<code>${code}</code>`);
    return `\u0000CODE${idx}\u0000`;
  });

  // Safe external links: [label](https://...)
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/gi, (_m, label, url) => {
    return `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  });

  // Bold & italic
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");

  // Restore inline code tokens
  s = s.replace(/\u0000CODE(\d+)\u0000/g, (_m, idx) => codeTokens[Number(idx)] || "");
  return s;
}

export function renderSafeMarkdown(rawText) {
  if (!rawText || typeof rawText !== "string") return "";

  const normalized = rawText.replace(/\r\n/g, "\n").trim();
  if (!normalized) return "";

  // Extract fenced code blocks before line-by-line parsing
  const blocks = [];
  const withPlaceholders = normalized.replace(/```([a-z0-9_+-]*)\n?([\s\S]*?)```/gi, (_m, _lang, body) => {
    const idx = blocks.length;
    blocks.push(`<pre><code>${escapeHtml(body.replace(/\n$/, ""))}</code></pre>`);
    return `\n\u0000FENCE${idx}\u0000\n`;
  });

  const lines = withPlaceholders.split("\n");
  const out = [];
  let listType = null; // "ul" | "ol" | null

  const closeList = () => {
    if (listType) {
      out.push(`</${listType}>`);
      listType = null;
    }
  };

  for (const rawLine of lines) {
    const fenceMatch = /^\u0000FENCE(\d+)\u0000$/.exec(rawLine.trim());
    if (fenceMatch) {
      closeList();
      out.push(blocks[Number(fenceMatch[1])] || "");
      continue;
    }

    const trimmed = rawLine.trim();
    if (!trimmed) {
      closeList();
      continue;
    }

    const escaped = escapeHtml(trimmed);

    if (/^---+$/.test(trimmed)) {
      closeList();
      out.push("<hr />");
      continue;
    }

    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(escaped);
    if (headingMatch) {
      closeList();
      const level = Math.min(4, Math.max(2, headingMatch[1].length + 1));
      out.push(`<h${level}>${renderInlineMarkdown(headingMatch[2])}</h${level}>`);
      continue;
    }

    if (trimmed.startsWith(">")) {
      closeList();
      const quoteBody = escapeHtml(trimmed.replace(/^>\s?/, ""));
      out.push(`<blockquote>${renderInlineMarkdown(quoteBody)}</blockquote>`);
      continue;
    }

    const ulMatch = /^[-*•]\s+(.+)$/.exec(trimmed);
    if (ulMatch) {
      if (listType !== "ul") {
        closeList();
        listType = "ul";
        out.push("<ul>");
      }
      out.push(`<li>${renderInlineMarkdown(escapeHtml(ulMatch[1]))}</li>`);
      continue;
    }

    const olMatch = /^\d+\.\s+(.+)$/.exec(trimmed);
    if (olMatch) {
      if (listType !== "ol") {
        closeList();
        listType = "ol";
        out.push("<ol>");
      }
      out.push(`<li>${renderInlineMarkdown(escapeHtml(olMatch[1]))}</li>`);
      continue;
    }

    closeList();
    out.push(`<p>${renderInlineMarkdown(escaped)}</p>`);
  }

  closeList();
  return out.join("\n");
}
