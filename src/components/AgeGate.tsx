// DRAFT notices written from what this app really does. They are not legal advice: have a lawyer review them before a public launch.
export function AgeGate({ onYes }: { onYes: () => void }) {
  return (
    <div className="shell"><main className="wrap" aria-labelledby="age-h">
      <h1 id="age-h">Before you start</h1>
      <p>This app is for people aged 13 or older. It writes lessons with an AI model, and your answers are sent to that model's provider to be checked.</p>
      <div className="row">
        <button className="primary" onClick={onYes}>I am 13 or older</button>
        <button onClick={() => { location.href = 'about:blank' }}>I am younger than 13</button>
      </div>
      <p className="muted small">If you are under 13, please do not use this app. Nothing about you is saved until you answer.</p>
    </main></div>
  )
}
