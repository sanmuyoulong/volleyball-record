import { createRoot } from "react-dom/client";
import { Stage } from "stageshow-stage";

// Stageshow table-edit choreography: target the next cell, press, then commit.
export function mountScoreStrip(host, onAutoPoint) {
  const root = createRoot(host);
  let scores = [18, 17];
  let run = 0;
  let automatic = true;
  let width = Math.max(1, host.clientWidth);
  const cursor = { at: { x: 44, y: 68 }, style: "arrow", idle: 600 };
  async function script(act) {
    await act.wait(1100);
    if (!automatic) return;
    act.mark("next-point");
    await act.move({ at: "next-a", x: .78, y: .76 }, { duration: 650 });
    if (!automatic) return;
    await act.click();
    if (!automatic) return;
    act.mark("recorded");
    onAutoPoint();
    await act.wait(1100);
  }
  function render() {
    root.render(<Stage key={run} width={width} height={80} initial={{}} poster={{}}
      script={script} play="once" cursor={cursor} greys="cool" accent="#205dd0" unframed>
      {() => <div className="stage-rows">{scores.map((score, team) =>
        <div className="demo-line" key={team}><b>{team ? "B" : "A"}</b>
          {Array.from({ length: 8 }, (_, index) => {
            const point = 17 + index;
            const next = point === score + 1;
            const classes = "point-cell" + (next ? " next-point" : point <= score ? " marked" : "");
            return <button key={point} type="button" className={classes} disabled={!next}
              data-target={next && team === 0 ? "next-a" : undefined}
              data-sheet-team={next ? team : undefined}
              aria-label={(team ? "山城队" : "海风队") + "第 " + point + " 分"}>{point}</button>;
          })}
        </div>)}</div>}
    </Stage>);
  }
  const observer = new ResizeObserver(() => {
    if (host.clientWidth && host.clientWidth !== width) { width = host.clientWidth; render(); }
  });
  observer.observe(host);
  return {
    set(points) { scores = [...points]; render(); },
    stop() { automatic = false; host.classList.add("manual-scoring"); },
    replay() { automatic = true; host.classList.remove("manual-scoring"); run++; render(); }
  };
}
