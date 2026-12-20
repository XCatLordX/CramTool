import { Header, Empty } from '../common'
import { go, lib, useLib, startQuiz, toast } from '../store'
import { QuestionDisclosure } from './BankView'

export function WrongBookView() {
  const l = useLib()
  const qs = l.wrongQuestions
  const groups = new Map<number, typeof qs>()
  qs.forEach(q => groups.set(q.bankId, [...(groups.get(q.bankId) ?? []), q]))
  return (
    <div className="page">
      <Header title="錯題本" sub={qs.length ? `${qs.length} 題` : undefined}
        actions={qs.length > 0 && <button className="btn primary sm" onClick={() => startQuiz({ title: '錯題複習', questionIds: qs.map(q => q.id), isReview: true })}>全部複習</button>} />
      <div className="container narrow">
        {qs.length === 0 ? (
          <Empty icon="🎯" title="錯題本是空的">
            <p className="muted">刷題答錯的題目會自動收進來；之後連續答對 {l.settings.masteryThreshold} 次就會自動移出。</p>
            <button className="btn" onClick={() => go('')}>去刷題</button>
          </Empty>
        ) : [...groups].map(([bankId, list]) => (
          <section key={bankId}>
            <div className="section-head">
              <h2 className="section-title">{l.bank(bankId)?.name ?? '題庫'} <span className="muted">· {list.length}</span></h2>
              <button className="link-btn" onClick={() => startQuiz({ title: `${l.bank(bankId)?.name ?? ''} 錯題`, questionIds: list.map(q => q.id), isReview: true })}>複習這些</button>
            </div>
            <div className="stack">
              {list.map(q => (
                <QuestionDisclosure key={q.id} q={q} extra={
                  <div className="btn-row">
                    <span className="muted">連續答對 {q.reviewStreak} / {l.settings.masteryThreshold}</span>
                    <button className="btn sm" onClick={() => { lib.setInWrongBook(q.id, false); toast('已移出錯題本') }}>我會了，移出</button>
                  </div>
                } />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}
