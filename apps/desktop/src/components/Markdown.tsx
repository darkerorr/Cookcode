import { Children, isValidElement, memo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { openExternal } from '../lib/native';

/**
 * Model output is untrusted: raw HTML is never rendered (no rehype-raw),
 * links open in the system browser only for https URLs, images are not
 * loaded (they could be used to exfiltrate data through URLs).
 */
function languageOf(children: ReactNode): string | null {
  const child = Children.toArray(children)[0];
  if (!isValidElement<{ className?: string }>(child)) return null;
  const m = /(?:^|\s)language-([\w+#.-]+)/.exec(child.props.className ?? '');
  return m ? m[1]! : null;
}

function CodeBlock(props: ComponentProps<'pre'>) {
  const [copied, setCopied] = useState(false);
  const [wrap, setWrap] = useState(false);
  const ref = useRef<HTMLPreElement>(null);
  const lang = languageOf(props.children);
  const copy = () => {
    const text = ref.current?.querySelector('code')?.innerText ?? '';
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    });
  };
  return (
    <div className={`codeblock ${wrap ? 'is-wrapped' : ''}`}>
      <div className="codeblock__bar">
        <span className="codeblock__lang">{lang ?? 'texte'}</span>
        <span className="spacer" />
        <button type="button" className="codeblock__btn" aria-pressed={wrap} onClick={() => setWrap(w => !w)}>Retour à la ligne</button>
        <button type="button" className="codeblock__btn" onClick={copy}>{copied ? 'Copié' : 'Copier'}</button>
      </div>
      <pre ref={ref} {...props} />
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
