import { Fragment, type ReactNode } from 'react'
import { inlineSpans, type MdBlock, type InlineStyle } from '../core/markdown'

export function Inline({ text }: { text: string }) {
  const spans = inlineSpans(text)
  return <>{spans.map((s, i) => <Fragment key={i}>{styled(s.text, s.styles)}</Fragment>)}</>
}

function styled(text: string, styles: InlineStyle[]): ReactNode {
  let node: ReactNode = text
  for (let i = styles.length - 1; i >= 0; i--) {
    const st = styles[i]
    if (st === 'bold') node = <strong>{node}</strong>
    else if (st === 'italic') node = <em>{node}</em>
    else if (st === 'strike') node = <s>{node}</s>
    else if (st === 'code') node = <code className="inline-code">{node}</code>
    else if (st === 'math') node = <span className="math">{node}</span>
    else node = <a href={st.link} target="_blank" rel="noreferrer noopener">{node}</a>
  }
  return node
}

/** 多行文字（題目、解析）：保留換行，行內套 Markdown 樣式 */
export function RichText({ text, className }: { text: string; className?: string }) {
  const lines = text.split('\n')
  return <div className={className}>{lines.map((l, i) => <Fragment key={i}>{i > 0 && <br />}<Inline text={l} /></Fragment>)}</div>
}

export function Block({ b, id, quiz }: { b: MdBlock; id?: string; quiz?: (raw: string) => ReactNode }) {
  switch (b.k) {
    case 'heading': {
      const H = `h${Math.min(b.level + 1, 6)}` as 'h2'
      return <H id={id} className={`md-h md-h${b.level}`}><Inline text={b.text} /></H>
    }
    case 'paragraph': return <RichText className="md-p" text={b.text} />
    case 'list':
      return (
        <div className="md-li" style={{ paddingLeft: `${b.depth * 1.25 + 1.5}em` }}>
          <span className="md-bullet" aria-hidden>{b.checked !== null ? (b.checked ? '☑' : '☐') : b.marker ?? '•'}</span>
          <Inline text={b.text} />
        </div>
      )
    case 'quote': return <blockquote className="md-quote"><RichText text={b.text} /></blockquote>
    case 'code': return <pre className="md-code"><code>{b.code}</code></pre>
    case 'math': return <div className="md-math math">{b.text}</div>
    case 'table':
      return (
        <div className="md-table-wrap">
          <table className="md-table">
            <thead><tr>{b.header.map((h, i) => <th key={i}><Inline text={h} /></th>)}</tr></thead>
            <tbody>{b.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}><Inline text={c} /></td>)}</tr>)}</tbody>
          </table>
        </div>
      )
    case 'rule': return <hr className="md-hr" />
    case 'image': return <figure className="md-img"><img src={b.src} alt={b.alt} loading="lazy" />{b.alt && <figcaption>{b.alt}</figcaption>}</figure>
    case 'quiz': return <>{quiz?.(b.raw)}</>
  }
}
