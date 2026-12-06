"use client";

// Animated introduction (first visit, or "How it works"). Like Varsity's opening, the words of a worker's
// problem fly in and gather around one big line. Then a small live demo acts out what Hakku does:
// it scans a contract and stamps it, counts up the pay you're owed, and writes the report that flies off.

import { useEffect, useRef, useState } from "react";
import HakkuLogo from "./HakkuLogo";

type L = "en" | "ms";

const WORDS: { w: string; x: number; y: number; tone: "w" | "s" | "b" | "d" }[] = [
  { w: "GAJI", x: 12, y: 14, tone: "w" },
  { w: "OVERTIME", x: 72, y: 10, tone: "s" },
  { w: "KONTRAK", x: 88, y: 26, tone: "w" },
  { w: "CUTI SAKIT", x: 7, y: 36, tone: "b" },
  { w: "KWSP", x: 30, y: 7, tone: "d" },
  { w: "加班费", x: 52, y: 5, tone: "w" },
  { w: "NOTIS", x: 92, y: 50, tone: "d" },
  { w: "PERKESO", x: 6, y: 60, tone: "s" },
  { w: "SLIP GAJI", x: 88, y: 72, tone: "b" },
  { w: "合约", x: 14, y: 84, tone: "w" },
  { w: "ADUAN JTKSM", x: 36, y: 93, tone: "s" },
  { w: "POTONG GAJI", x: 64, y: 92, tone: "w" },
  { w: "MINIMUM WAGE", x: 90, y: 92, tone: "d" },
  { w: "PROBATION", x: 5, y: 92, tone: "b" },
];

type Copy = {
  h: string;
  sub: string;
  tabs: [string, string, string];
  contract: { title: string; lines: [string, "bad" | "ok"][]; stamp: string };
  pay: { label: string; rows: [string, string][]; total: string };
  report: { to: string; text: string; sent: string };
  go: string;
  skip: string;
};

const COPY: Record<L, Copy> = {
  en: {
    h: "Not sure your boss is treating you fairly?",
    sub: "Hakku is your work rights helper. Talk or type in any language. It checks Malaysian law for you.",
    tabs: ["Checks your contract", "Works out your pay", "Writes the report"],
    contract: {
      title: "Offer letter",
      lines: [
        ["Basic salary RM1,600", "bad"],
        ["9 hours a day, 6 days", "bad"],
        ["Sick leave 14 days", "ok"],
        ["RM30 fine if late", "bad"],
      ],
      stamp: "Don't sign yet",
    },
    pay: { label: "Overtime not paid", rows: [["Hourly rate", "RM9.62"], ["× 1.5 × 20 hours", "RM288.60"]], total: "You're owed" },
    report: { to: "To: Labour Department (JTKSM)", text: "I would like to report unpaid overtime of RM288.60 for November…", sent: "Ready to send" },
    go: "Start talking to Hakku",
    skip: "Skip",
  },
  ms: {
    h: "Tak pasti majikan layan anda dengan adil?",
    sub: "Hakku pembantu hak pekerja anda. Bercakap atau taip dalam apa-apa bahasa. Hakku semak undang-undang Malaysia untuk anda.",
    tabs: ["Semak kontrak", "Kira gaji anda", "Tulis laporan"],
    contract: {
      title: "Surat tawaran",
      lines: [
        ["Gaji pokok RM1,600", "bad"],
        ["9 jam sehari, 6 hari", "bad"],
        ["Cuti sakit 14 hari", "ok"],
        ["Denda RM30 jika lewat", "bad"],
      ],
      stamp: "Jangan tandatangan dulu",
    },
    pay: { label: "Kerja lebih masa tak dibayar", rows: [["Kadar sejam", "RM9.62"], ["× 1.5 × 20 jam", "RM288.60"]], total: "Anda patut terima" },
    report: { to: "Kepada: Jabatan Tenaga Kerja (JTKSM)", text: "Saya ingin melaporkan kerja lebih masa tidak dibayar sebanyak RM288.60 bagi November…", sent: "Sedia dihantar" },
    go: "Mula bercakap dengan Hakku",
    skip: "Langkau",
  },
};

const SCENE_MS = 3400;

function useReduced() {
  const [r, setR] = useState(false);
  useEffect(() => setR(!!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches), []);
  return r;
}

/** Counts up to `to` (RM) while the scene is showing. */
function Count({ to, run }: { to: number; run: boolean }) {
  const [v, setV] = useState(run ? 0 : to);
  useEffect(() => {
    if (!run) return setV(to);
    let raf = 0;
    const t0 = performance.now() + 500;
    const tick = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - t0) / 1400));
      setV(to * (1 - Math.pow(1 - k, 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, run]);
  return <>RM{v.toFixed(2)}</>;
}

/** Types the text out letter by letter. */
function Typed({ text, run }: { text: string; run: boolean }) {
  const [n, setN] = useState(run ? 0 : text.length);
  useEffect(() => {
    if (!run) return setN(text.length);
    setN(0);
    const id = window.setInterval(() => setN((x) => (x >= text.length ? x : x + 2)), 28);
    return () => clearInterval(id);
  }, [text, run]);
  return (
    <>
      {text.slice(0, n)}
      {n < text.length && <i className="caret" />}
    </>
  );
}

export default function Intro({ lang, onDone }: { lang: L; onDone: () => void }) {
  const reduced = useReduced();
  const [phase, setPhase] = useState(0); // 0 words fly in · 1 words gather + headline · 2 demo + button
  const [scene, setScene] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const paused = useRef(false);
  const c = COPY[lang];

  useEffect(() => {
    if (reduced) {
      setPhase(2);
      return;
    }
    const ts = [setTimeout(() => setPhase(1), 1000), setTimeout(() => setPhase(2), 2300)];
    return () => ts.forEach(clearTimeout);
  }, [reduced]);

  // Auto-play the three scenes on a loop (pauses while the pointer is over the demo).
  useEffect(() => {
    if (phase < 2 || reduced) return;
    const id = window.setInterval(() => {
      if (!paused.current) setScene((s) => (s + 1) % 3);
    }, SCENE_MS);
    return () => clearInterval(id);
  }, [phase, reduced]);

  const close = () => {
    setLeaving(true);
    window.setTimeout(onDone, 450);
  };

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const run = !reduced;

  return (
    <div className={`hkd-intro p${phase}${leaving ? " out" : ""}`} role="dialog" aria-modal="true" aria-labelledby="hkd-intro-h">
      <div className="iwords" aria-hidden="true">
        {WORDS.map((w, i) => (
          <span
            key={w.w}
            className={`iw ${w.tone}${w.y < 84 ? " mid" : ""}`}
            style={{ left: `${w.x}%`, top: `${w.y}%`, ["--d" as string]: `${i * 60}ms`, ["--gx" as string]: `${(50 - w.x) * 0.35}vw`, ["--gy" as string]: `${(50 - w.y) * 0.3}vh` }}
          >
            {w.w}
          </span>
        ))}
      </div>
      <button type="button" className="iskip" onClick={close}>
        {c.skip}
      </button>

      <div className="icore">
        <div className="ilogo">
          <span className="ilogo-mark">
            <HakkuLogo size={44} />
          </span>
          Hakku
        </div>
        <h1 id="hkd-intro-h">
          {c.h.split(" ").map((w, i) => (
            <span key={i}>
              <span className="hw" style={{ ["--i" as string]: i }}>
                {w}
              </span>{" "}
            </span>
          ))}
        </h1>
        <p className="isub">{c.sub}</p>

        <div className="idemo" onMouseEnter={() => (paused.current = true)} onMouseLeave={() => (paused.current = false)}>
          <div className="itabs" role="tablist">
            {c.tabs.map((tb, i) => (
              <button key={tb} type="button" role="tab" aria-selected={scene === i} className={scene === i ? "on" : ""} onClick={() => setScene(i)}>
                <span className="n">{i + 1}</span>
                {tb}
                {scene === i && run && <span className="bar" style={{ animationDuration: `${SCENE_MS}ms` }} />}
              </button>
            ))}
          </div>

          <div className="istage" aria-live="polite">
            {scene === 0 && (
              <div key="s0" className="sc sc0">
                <div className="paper">
                  <b>{c.contract.title}</b>
                  {c.contract.lines.map(([t, k], i) => (
                    <div key={t} className={`ln ${k}`} style={{ ["--i" as string]: i }}>
                      <span className="mk">{k === "bad" ? "✕" : "✓"}</span>
                      {t}
                    </div>
                  ))}
                  {run && <span className="scan" />}
                  <span className="stamp">{c.contract.stamp}</span>
                </div>
              </div>
            )}
            {scene === 1 && (
              <div key="s1" className="sc sc1">
                <div className="calc">
                  <span className="lb">{c.pay.label}</span>
                  {c.pay.rows.map(([a, b], i) => (
                    <div key={a} className="row" style={{ ["--i" as string]: i }}>
                      <span>{a}</span>
                      <b>{b}</b>
                    </div>
                  ))}
                  <div className="tot">
                    <span>{c.pay.total}</span>
                    <b>
                      <Count to={288.6} run={run} />
                    </b>
                  </div>
                  <span className="coins" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                </div>
              </div>
            )}
            {scene === 2 && (
              <div key="s2" className="sc sc2">
                <div className="letter">
                  <span className="to">{c.report.to}</span>
                  <p>
                    <Typed text={c.report.text} run={run} />
                  </p>
                  <span className="ok">✓ {c.report.sent}</span>
                </div>
                <svg className="plane" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M2 11l20-8-7 18-3-7-10-3z" fill="#fff" />
                  <path d="M12 14l10-11" stroke="#1f4fd8" strokeWidth="1.4" />
                </svg>
              </div>
            )}
          </div>
        </div>

        <button type="button" className="igo" onClick={close}>
          {c.go}
        </button>
      </div>
    </div>
  );
}
