import { memo, useState, type ComponentProps } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { openExternal } from '../lib/native';

/**
 * Model output is untrusted: raw HTML is never rendered (no rehype-raw),
 * links open in the system browser only for https URLs, images are not
 * loaded (they could be used to exfiltrate data through URLs).
 */
function CodeBlock(props: ComponentProps<'pre'>) {
  const [copied, setCopied] = useState(false);
  const copy = (e: React.MouseEvent<HTMLButtonElement>) => {
    const text = e.currentTarget.parentElement?.querySelector('code')?.innerText ?? '';
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    });
  };
  return (
    <div className="codeblock">
      <button type="button" className="codeblock__copy" onClick={copy}>{copied ? 'Copié' : 'Copier'}</button>
      <pre {...props} />
    </div>
  );
}

export const Markdown = memo(function Markdown({ text }: { text: string }) {
  return (
    <div className="md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[[rehypeHighlight, { detect: true, ignoreMissing: true }]]}
        components={{
          pre: CodeBlock,
          a: ({ href, children }) => (
            <a
              href={href}
              onClick={e => {
                e.preventDefault();
                if (href) void openExternal(href);
              }}
              title={href}
            >
              {children}
            </a>
          ),
          img: ({ alt, src }) => <span className="md__img-blocked" title={src ?? ''}>[image non chargée{alt ? ` : ${alt}` : ''}]</span>,
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
});
