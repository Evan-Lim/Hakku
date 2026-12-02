"use client";
// Generated from the Hakku v5 design (Main.dc.html) by scripts/dc2jsx.py.
// Edit the design source and re-run the script rather than editing this file by hand.
import React from "react";

const cssCache = new Map();
/** Turn an inline CSS string ("a: b; c: d") into a React style object. */
export function css(text) {
  if (text == null || text === "") return undefined;
  if (typeof text === "object") return text;
  const key = String(text);
  if (cssCache.has(key)) return cssCache.get(key);
  const out = {};
  for (const decl of key.split(/;(?![^(]*\))/)) {
    const i = decl.indexOf(":");
    if (i < 0) continue;
    const prop = decl.slice(0, i).trim();
    const val = decl.slice(i + 1).trim();
    if (!prop) continue;
    const name = prop.startsWith("--") ? prop : prop.replace(/^-/, "").replace(/-([a-z])/g, (_, c) => c.toUpperCase()).replace(/^(webkit|moz|ms)(?=[A-Z])/, (p) => (p === "ms" ? p : p[0].toUpperCase() + p.slice(1)));
    out[name] = val;
  }
  cssCache.set(key, out);
  return out;
}

/** Renders the Hakku screens from the values computed by HakkuLogic.renderVals(). */
export function renderHakku(v) {
  return (
    <div className="hk-root">
<div lang={v?.htmlLang} style={css(v?.rootStyle)}>
<header style={{"position": "sticky", "top": "0", "zIndex": "15", "background": "var(--bgA)", "backdropFilter": "blur(10px)", "borderBottom": "1px solid var(--line)"}}>
<div style={{"padding": "8px 14px", "display": "flex", "alignItems": "center", "gap": "8px"}}>
<button className="hk-mob hk-btn" onClick={v?.openNav} aria-label={v?.t?.menu} style={{"width": "44px", "height": "44px", "borderRadius": "12px", "border": "1px solid var(--line)", "background": "var(--card)", "color": "var(--ink)", "display": "flex", "alignItems": "center", "justifyContent": "center", "cursor": "pointer"}}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"></path></svg></button>
{v?.showArrows ? (<><div role="group" aria-label="Step navigation" style={{"display": "flex", "gap": "4px"}}>
<button className="hk-btn" onClick={v?.arrowBack} aria-label={v?.arrowBackLabel} title={v?.arrowBackLabel} aria-disabled={v?.arrowBackOff} style={css(v?.arrowBackStyle)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"></path></svg></button>
<button className="hk-btn" onClick={v?.arrowNext} aria-label={v?.arrowNextLabel} title={v?.arrowNextLabel} aria-disabled={v?.arrowNextOff} style={css(v?.arrowNextStyle)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6"></path></svg></button>
</div></>) : null}
<button onClick={v?.goHome} style={{"font": "inherit", "display": "flex", "alignItems": "center", "gap": "8px", "border": "none", "background": "transparent", "cursor": "pointer", "padding": "0 4px", "minHeight": "44px", "color": "var(--ink)"}}>
<span style={{"width": "30px", "height": "30px", "borderRadius": "8px", "background": "#2563EB", "display": "flex", "alignItems": "center", "justifyContent": "center"}}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"></path><path d="M9 12l2 2 4-4"></path></svg></span>
<span style={{"fontWeight": "700", "fontSize": "18px", "letterSpacing": "-.02em"}}>{"Hakku"}</span>
</button>
<span style={{"flex": "1 1 auto", "fontSize": "13px", "fontWeight": "600", "color": "var(--muted)", "textAlign": "right", "paddingRight": "4px", "whiteSpace": "nowrap", "overflow": "hidden", "textOverflow": "ellipsis"}}>{v?.stepLabel}</span>
<div role="group" aria-label="Language" style={{"display": "flex", "border": "1px solid var(--line)", "borderRadius": "999px", "padding": "3px", "background": "var(--card)"}}>
{(v?.langBtns || []).map((L_lb, $index) => (<React.Fragment key={$index}>
<button onClick={L_lb?.pick} aria-pressed={L_lb?.on} style={css(L_lb?.style)}>{L_lb?.label}</button>
</React.Fragment>))}
</div>
<button className="hk-btn" onClick={v?.toggleTheme} aria-label={v?.themeLabel} title={v?.themeLabel} style={{"width": "44px", "height": "44px", "borderRadius": "12px", "border": "1px solid var(--line)", "background": "var(--card)", "color": "var(--ink)", "display": "flex", "alignItems": "center", "justifyContent": "center", "cursor": "pointer"}}><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={v?.themeIcon}></path></svg></button>
</div>
<div style={{"height": "3px", "background": "var(--line)"}}><div style={css(v?.barStyle)}></div></div>
</header>
<div style={{"display": "flex", "alignItems": "flex-start"}}>
<aside className="hk-side" aria-label={v?.t?.steps} style={{"flex": "0 0 248px", "position": "sticky", "top": "64px", "boxSizing": "border-box", "padding": "18px 12px", "flexDirection": "column", "gap": "4px", "minHeight": "calc(100vh - 64px)", "borderRight": "1px solid var(--line)"}}>
<div style={{"fontSize": "12px", "fontWeight": "700", "color": "var(--muted2)", "letterSpacing": ".06em", "padding": "0 12px 8px"}}>{v?.t?.steps}</div>
{(v?.navItems || []).map((L_n, $index) => (<React.Fragment key={$index}>
<button onClick={L_n?.go} aria-current={L_n?.current} aria-disabled={L_n?.off} title={L_n?.hint} style={css(L_n?.style)}><span style={css(L_n?.dot)}>{L_n?.num}</span><span style={{"flex": "1 1 auto"}}>{L_n?.label}</span></button>
</React.Fragment>))}
<div style={{"height": "1px", "background": "var(--line)", "margin": "10px 8px"}}></div>
<button className="hk-btn" onClick={v?.openAsk} style={{"font": "inherit", "display": "flex", "alignItems": "center", "gap": "10px", "minHeight": "46px", "padding": "0 12px", "borderRadius": "12px", "border": "none", "background": "#0F172A", "color": "#fff", "fontWeight": "600", "cursor": "pointer"}}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>{v?.t?.ask}</button>
<div style={{"marginTop": "14px", "padding": "0 12px", "fontSize": "12px", "color": "var(--muted2)", "lineHeight": "1.5"}}>{v?.t?.noLogin}</div>
</aside>
<main style={{"flex": "1 1 auto", "minWidth": "0", "maxWidth": "640px", "margin": "0 auto", "padding": "28px 20px 120px", "boxSizing": "border-box"}}>
{v?.sWelcome ? (<>
<section style={{"display": "flex", "flexDirection": "column", "alignItems": "center", "textAlign": "center", "paddingTop": "28px"}}>
<div className="hk-pop" style={{"position": "relative", "width": "84px", "height": "84px"}}>
<span className="hk-ring" style={{"position": "absolute", "inset": "0", "borderRadius": "24px", "background": "#BFDBFE"}}></span>
<span style={{"position": "absolute", "inset": "0", "borderRadius": "24px", "background": "#2563EB", "display": "flex", "alignItems": "center", "justifyContent": "center"}}><svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"></path><path className="hk-draw" d="M8.5 12l2.5 2.5 4.5-5"></path></svg></span>
</div>
<h1 className="hk-in d1" style={{"fontSize": "44px", "lineHeight": "1.1", "letterSpacing": "-.03em", "margin": "28px 0 10px"}}>{v?.t?.hello}</h1>
<p className="hk-in d2" style={{"fontSize": "18px", "color": "var(--muted)", "lineHeight": "1.55", "margin": "0 0 28px", "maxWidth": "480px"}}>{v?.t?.tag}</p>
<form className="hk-in d3" onSubmit={v?.askHome} style={{"width": "100%", "background": "var(--card)", "border": "1px solid var(--line)", "borderRadius": "22px", "padding": "14px 14px 10px 18px", "boxSizing": "border-box", "boxShadow": "0 18px 40px -26px rgba(15,23,42,.45)", "display": "flex", "flexDirection": "column", "gap": "8px", "textAlign": "left"}}>
<label htmlFor="hk-home" style={{"position": "absolute", "width": "1px", "height": "1px", "overflow": "hidden", "clip": "rect(0 0 0 0)"}}>{v?.t?.homeLabel}</label>
<textarea id="hk-home" rows="2" value={v?.homeDraft} onChange={v?.typeHome} placeholder={v?.t?.homePh} style={{"font": "inherit", "fontSize": "17px", "border": "none", "outline": "none", "resize": "none", "background": "transparent", "color": "var(--ink)", "padding": "4px 0", "minHeight": "52px"}}></textarea>
<div style={{"display": "flex", "alignItems": "center", "gap": "4px"}}>
<span style={{"fontSize": "12px", "color": "var(--muted2)", "flex": "1 1 auto"}}>{v?.t?.anyLang}</span>
<button type="button" onClick={v?.openAsk} aria-label={v?.t?.attach} style={{"width": "44px", "height": "44px", "border": "none", "background": "transparent", "borderRadius": "999px", "color": "var(--muted)", "display": "flex", "alignItems": "center", "justifyContent": "center", "cursor": "pointer"}}><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 11.5l-8.6 8.6a5 5 0 0 1-7.1-7.1l8.6-8.6a3.3 3.3 0 0 1 4.7 4.7l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9"></path></svg></button>
<button type="button" onClick={v?.openAsk} aria-label={v?.t?.speak} style={{"width": "44px", "height": "44px", "border": "none", "background": "transparent", "borderRadius": "999px", "color": "var(--muted)", "display": "flex", "alignItems": "center", "justifyContent": "center", "cursor": "pointer"}}><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3"></path></svg></button>
<button type="submit" aria-label={v?.t?.send} style={{"width": "44px", "height": "44px", "border": "none", "background": "#2563EB", "borderRadius": "999px", "color": "#fff", "display": "flex", "alignItems": "center", "justifyContent": "center", "cursor": "pointer"}}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"></path></svg></button>
</div>
</form>
<div className="hk-in d3" style={{"display": "flex", "flexWrap": "wrap", "gap": "8px", "justifyContent": "center", "width": "100%", "marginTop": "12px", "fontSize": "13px", "color": "var(--muted)"}}><span style={{"alignSelf": "center"}}>{v?.agTry}</span>
{(v?.agSamples || []).map((L_sm, $index) => (<React.Fragment key={$index}><button className="hk-btn" onClick={L_sm?.pick} style={{"font": "inherit", "minHeight": "40px", "padding": "6px 12px", "borderRadius": "999px", "border": "1px solid var(--line)", "background": "var(--card)", "color": "var(--ink)", "fontSize": "13px", "cursor": "pointer", "maxWidth": "100%", "textAlign": "left"}}>{L_sm?.text}</button></React.Fragment>))}
</div>
<div className="hk-in d4" style={{"display": "flex", "alignItems": "center", "gap": "12px", "width": "100%", "margin": "22px 0 14px", "color": "var(--muted2)", "fontSize": "13px"}}><span style={{"flex": "1 1 auto", "height": "1px", "background": "var(--line)"}}></span>{v?.t?.or}<span style={{"flex": "1 1 auto", "height": "1px", "background": "var(--line)"}}></span></div>
<button className="hk-btn hk-in d4" onClick={v?.start} style={{"font": "inherit", "width": "100%", "minHeight": "56px", "borderRadius": "16px", "border": "2px solid #2563EB", "background": "transparent", "color": "var(--blueInk)", "fontSize": "17px", "fontWeight": "600", "cursor": "pointer"}}>{v?.t?.stepBtn}</button>
<div className="hk-in d5" style={{"display": "flex", "gap": "8px 16px", "flexWrap": "wrap", "justifyContent": "center", "marginTop": "22px", "fontSize": "13px", "color": "var(--muted)"}}>
<span>{"✓ "}{v?.t?.noLoginShort}</span><span>{"✓ "}{v?.t?.trust1}</span><span>{"✓ "}{v?.t?.trust2}</span>
</div>
</section>
</>) : null}
{v?.sDash ? (<>
<section>
<h1 className="hk-in" style={{"fontSize": "30px", "letterSpacing": "-.02em", "margin": "0 0 4px"}}>{v?.dashHello}</h1>
<p className="hk-in d1" style={{"fontSize": "16px", "color": "var(--muted)", "margin": "0 0 20px"}}>{v?.dashSub}</p>
<div style={{"display": "grid", "gridTemplateColumns": "repeat(3, minmax(0, 1fr))", "gap": "10px"}}>
<div className="hk-in d1" style={{"background": "var(--card)", "border": "1px solid var(--line)", "borderRadius": "18px", "padding": "14px"}}><div style={{"fontSize": "12px", "color": "var(--muted)"}}>{v?.dashA}</div><div style={css(`font-size: 20px; font-weight: 700; color: ${v?.dashAColor ?? ''}; margin-top: 4px`)}>{v?.dashAVal}</div></div>
<div className="hk-in d2" style={{"background": "var(--card)", "border": "1px solid var(--line)", "borderRadius": "18px", "padding": "14px"}}><div style={{"fontSize": "12px", "color": "var(--muted)"}}>{v?.dashB}</div><div style={{"fontSize": "20px", "fontWeight": "700", "color": "#16A34A", "marginTop": "4px"}}>{"RM0.00"}</div></div>
<div className="hk-in d3" style={{"background": "var(--card)", "border": "1px solid var(--line)", "borderRadius": "18px", "padding": "14px"}}><div style={{"fontSize": "12px", "color": "var(--muted)"}}>{v?.t?.active}</div><div style={{"fontSize": "20px", "fontWeight": "700", "marginTop": "4px"}}>{v?.caseCount}</div></div>
</div>
{v?.hasCase ? (<>
<div className="hk-in d3" style={{"background": "var(--card)", "border": "1px solid var(--line)", "borderRadius": "18px", "padding": "18px", "marginTop": "12px"}}>
<div style={{"display": "flex", "justifyContent": "space-between", "gap": "10px", "alignItems": "baseline"}}><span style={{"fontWeight": "600"}}>{v?.d?.caseTitle}</span><span style={{"fontSize": "12px", "fontWeight": "700", "color": "var(--blueInk)", "background": "var(--blueSoft)", "borderRadius": "6px", "padding": "2px 8px"}}>{v?.t?.tracking}</span></div>
<div style={{"display": "grid", "gridTemplateColumns": "repeat(6, minmax(0, 1fr))", "gap": "4px", "marginTop": "14px"}}><span style={{"height": "6px", "borderRadius": "99px", "background": "#2563EB"}}></span><span style={{"height": "6px", "borderRadius": "99px", "background": "#2563EB"}}></span><span style={{"height": "6px", "borderRadius": "99px", "background": "#2563EB"}}></span><span style={{"height": "6px", "borderRadius": "99px", "background": "#2563EB"}}></span><span style={{"height": "6px", "borderRadius": "99px", "background": "#93C5FD"}}></span><span style={{"height": "6px", "borderRadius": "99px", "background": "var(--line)"}}></span></div>
<div style={{"fontSize": "13px", "color": "var(--muted)", "marginTop": "10px"}}>{v?.d?.reminder}</div>
</div>
</>) : null}
{v?.noCase ? (<>
<div className="hk-in d4" style={{"marginTop": "14px", "border": "2px dashed var(--line2)", "borderRadius": "20px", "padding": "28px 20px", "display": "flex", "flexDirection": "column", "alignItems": "center", "textAlign": "center", "gap": "10px"}}>
<div className="hk-bob" style={{"width": "60px", "height": "60px", "borderRadius": "18px", "background": "var(--blueSoft)", "color": "var(--blueInk)", "display": "flex", "alignItems": "center", "justifyContent": "center"}}><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 7h18v13H3zM8 7V4h8v3M3 12h18"></path></svg></div>
<div style={{"fontWeight": "700", "fontSize": "17px"}}>{v?.t?.noCases}</div>
<div style={{"fontSize": "14px", "color": "var(--muted)", "maxWidth": "340px", "lineHeight": "1.5"}}>{v?.t?.noCasesSub}</div>
</div>
</>) : null}
<button className="hk-btn hk-in d5" onClick={v?.newCheck} style={{"font": "inherit", "marginTop": "22px", "width": "100%", "minHeight": "58px", "borderRadius": "16px", "border": "none", "background": "#2563EB", "color": "#fff", "fontSize": "17px", "fontWeight": "600", "cursor": "pointer", "boxShadow": "0 10px 24px -12px rgba(37,99,235,.8)"}}>{v?.newCheckLabel}</button>
</section>
</>) : null}
{v?.sWho ? (<>
<section>
<div className="hk-in" style={{"fontSize": "14px", "fontWeight": "600", "color": "var(--blueInk)"}}>{v?.t?.step1}</div>
<h1 className="hk-in d1" style={{"fontSize": "30px", "letterSpacing": "-.02em", "margin": "6px 0 6px"}}>{v?.t?.whoTitle}</h1>
<p className="hk-in d1" style={{"fontSize": "16px", "color": "var(--muted)", "margin": "0 0 20px"}}>{v?.t?.whoSub}</p>
<div style={{"display": "grid", "gridTemplateColumns": "repeat(2, minmax(0, 1fr))", "gap": "12px"}}>
{(v?.personas || []).map((L_p, $index) => (<React.Fragment key={$index}>
<button className={L_p?.cls} onClick={L_p?.pick} style={{"font": "inherit", "textAlign": "left", "display": "flex", "flexDirection": "column", "gap": "8px", "padding": "18px 16px", "borderRadius": "18px", "border": "1px solid var(--line)", "background": "var(--card)", "color": "var(--ink)", "cursor": "pointer", "minHeight": "156px"}}>
<span style={{"width": "46px", "height": "46px", "borderRadius": "14px", "background": "var(--blueSoft)", "color": "var(--blueInk)", "display": "flex", "alignItems": "center", "justifyContent": "center"}}><svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={L_p?.icon}></path></svg></span>
<span style={{"fontWeight": "700", "fontSize": "17px"}}>{L_p?.name}</span>
<span style={{"fontSize": "13px", "color": "var(--muted)", "lineHeight": "1.45"}}>{L_p?.sub}</span>
</button>
</React.Fragment>))}
</div>
<button className="hk-btn hk-card hk-in d5" onClick={v?.pickPartTime} style={{"font": "inherit", "marginTop": "12px", "width": "100%", "textAlign": "left", "display": "flex", "alignItems": "center", "gap": "14px", "padding": "16px", "borderRadius": "18px", "border": "1px solid #FDBA74", "background": "var(--card)", "color": "var(--ink)", "cursor": "pointer"}}>
<span style={{"flex": "0 0 46px", "width": "46px", "height": "46px", "borderRadius": "14px", "background": "#FFEDD5", "color": "#C2410C", "display": "flex", "alignItems": "center", "justifyContent": "center"}}><svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 8h12v5a6 6 0 0 1-12 0zM17 9h2a2 2 0 0 1 0 4h-2M8 3v2M12 3v2"></path></svg></span>
<span style={{"flex": "1 1 auto"}}><span style={{"display": "block", "fontWeight": "700", "fontSize": "16px"}}>{v?.t?.ptTitle}</span><span style={{"display": "block", "fontSize": "13px", "color": "var(--muted)", "lineHeight": "1.45", "marginTop": "3px"}}>{v?.t?.ptSub}</span></span>
<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" style={{"color": "var(--muted2)"}}><path d="M9 6l6 6-6 6"></path></svg>
</button>
<div className="hk-in d5" style={{"marginTop": "12px", "border": "1px solid var(--line)", "borderRadius": "16px", "background": "var(--card)", "overflow": "hidden"}}>
<button onClick={v?.toggleDiff} aria-expanded={v?.diffOpen} style={{"font": "inherit", "width": "100%", "minHeight": "50px", "padding": "0 16px", "display": "flex", "justifyContent": "space-between", "alignItems": "center", "gap": "10px", "border": "none", "background": "transparent", "color": "var(--ink)", "fontSize": "15px", "fontWeight": "600", "cursor": "pointer", "textAlign": "left"}}>{v?.t?.diffQ}<span style={{"fontSize": "20px", "color": "var(--blueInk)"}}>{v?.diffArrow}</span></button>
{v?.diffOpen ? (<><div className="hk-fade" style={{"padding": "0 16px 16px", "display": "flex", "flexDirection": "column", "gap": "10px", "fontSize": "14px", "lineHeight": "1.6", "color": "var(--ink2)"}}><p style={{"margin": "0"}}><b>{"☕ "}</b>{v?.t?.diffPT}</p><p style={{"margin": "0"}}><b>{"💻 "}</b>{v?.t?.diffFL}</p><p style={{"margin": "0", "background": "#FFF7ED", "color": "#7C2D12", "borderRadius": "10px", "padding": "10px 12px"}}>{v?.t?.diffFake}</p></div></>) : null}
</div>
<button className="hk-in d5" onClick={v?.openAsk} style={{"font": "inherit", "marginTop": "14px", "width": "100%", "minHeight": "50px", "borderRadius": "14px", "border": "1px dashed var(--line2)", "background": "transparent", "color": "var(--ink2)", "fontSize": "15px", "fontWeight": "600", "cursor": "pointer"}}>{v?.t?.notSure}</button>
</section>
</>) : null}
{v?.sUpload ? (<>
<section>
<div className="hk-in" style={{"fontSize": "14px", "fontWeight": "600", "color": "var(--blueInk)"}}>{v?.t?.step2}</div>
<h1 className="hk-in d1" style={{"fontSize": "30px", "letterSpacing": "-.02em", "margin": "6px 0 6px"}}>{v?.d?.uploadTitle}</h1>
<p className="hk-in d1" style={{"fontSize": "16px", "color": "var(--muted)", "margin": "0 0 20px"}}>{v?.d?.uploadSub}</p>
<div className="hk-in d2" style={{"background": "var(--card)", "border": "2px dashed #93C5FD", "borderRadius": "24px", "padding": "36px 20px 26px", "display": "flex", "flexDirection": "column", "alignItems": "center", "gap": "20px"}}>
<div className="hk-bob" style={{"position": "relative", "width": "88px", "height": "88px"}}><span className="hk-ring" style={{"position": "absolute", "inset": "0", "borderRadius": "50%", "background": "#BFDBFE"}}></span><span style={{"position": "absolute", "inset": "0", "borderRadius": "50%", "background": "#2563EB", "display": "flex", "alignItems": "center", "justifyContent": "center"}}><svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h3l2-3h6l2 3h3v12H4z"></path><circle cx="12" cy="13" r="3.5"></circle></svg></span></div>
<button className="hk-btn" onClick={v?.upload} style={{"font": "inherit", "width": "100%", "maxWidth": "360px", "minHeight": "58px", "borderRadius": "16px", "border": "none", "background": "#2563EB", "color": "#fff", "fontSize": "17px", "fontWeight": "600", "cursor": "pointer"}}>{v?.d?.uploadBtn}</button>
<div style={{"fontSize": "13px", "color": "var(--muted2)", "textAlign": "center"}}>{v?.t?.fileHint}</div>
</div>
<div className="hk-in d3" style={{"marginTop": "14px", "background": "var(--card)", "border": "1px solid var(--line)", "borderRadius": "20px", "padding": "16px", "display": "flex", "flexDirection": "column", "gap": "10px"}}>
<div style={{"display": "flex", "gap": "12px", "alignItems": "flex-start"}}><span style={{"flex": "0 0 44px", "height": "44px", "borderRadius": "14px", "background": "#DCFCE7", "color": "#15803D", "display": "flex", "alignItems": "center", "justifyContent": "center"}}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 11.5a8.5 8.5 0 0 1-12.6 7.4L3 20l1.2-4.2A8.5 8.5 0 1 1 20 11.5z"></path><path d="M8.5 10h7M8.5 13.5h4.5"></path></svg></span>
<span><span style={{"display": "block", "fontWeight": "700", "fontSize": "16px"}}>{v?.t?.chatTitle}</span><span style={{"display": "block", "fontSize": "14px", "color": "var(--ink2)", "lineHeight": "1.5", "marginTop": "3px"}}>{v?.t?.chatSub}</span></span></div>
<button className="hk-btn" onClick={v?.uploadChat} style={{"font": "inherit", "minHeight": "52px", "borderRadius": "14px", "border": "2px solid #16A34A", "background": "transparent", "color": "#15803D", "fontSize": "16px", "fontWeight": "600", "cursor": "pointer"}}>{v?.t?.chatBtn}</button>
<div style={{"fontSize": "12.5px", "color": "var(--muted)", "lineHeight": "1.5"}}>{v?.t?.chatHow}</div>
</div>
<button className="hk-btn hk-card hk-in d4" onClick={v?.openAsk} style={{"font": "inherit", "marginTop": "14px", "width": "100%", "textAlign": "left", "display": "flex", "alignItems": "center", "gap": "16px", "padding": "18px", "borderRadius": "22px", "border": "none", "background": "linear-gradient(135deg, #1D4ED8, #2563EB 55%, #3B82F6)", "color": "#fff", "cursor": "pointer", "boxShadow": "0 16px 30px -16px rgba(37,99,235,.9)"}}>
<span style={{"position": "relative", "flex": "0 0 60px", "width": "60px", "height": "60px"}}><span className="hk-ring" style={{"position": "absolute", "inset": "0", "borderRadius": "20px", "background": "rgba(255,255,255,.35)"}}></span><span style={{"position": "absolute", "inset": "0", "borderRadius": "20px", "background": "#fff", "color": "#2563EB", "display": "flex", "alignItems": "center", "justifyContent": "center", "gap": "3px"}}><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3"></path></svg></span></span>
<span style={{"flex": "1 1 auto"}}><span style={{"display": "block", "fontWeight": "700", "fontSize": "18px"}}>{v?.t?.talkTitle}</span><span style={{"display": "block", "fontSize": "14px", "opacity": ".9", "lineHeight": "1.5", "marginTop": "3px"}}>{v?.t?.talkSub}</span>
<span style={{"display": "inline-flex", "alignItems": "center", "gap": "4px", "height": "16px", "marginTop": "8px"}}><span className="hk-eq" style={{"width": "3px", "background": "#fff", "borderRadius": "2px"}}></span><span className="hk-eq d2" style={{"width": "3px", "background": "#fff", "borderRadius": "2px"}}></span><span className="hk-eq d4" style={{"width": "3px", "background": "#fff", "borderRadius": "2px"}}></span><span className="hk-eq d1" style={{"width": "3px", "background": "#fff", "borderRadius": "2px"}}></span><span className="hk-eq d3" style={{"width": "3px", "background": "#fff", "borderRadius": "2px"}}></span><span style={{"fontSize": "13px", "fontWeight": "700", "marginLeft": "6px"}}>{v?.t?.talkBtn}{" ›"}</span></span></span>
</button>
</section>
</>) : null}
{v?.sReading ? (<>
<section style={{"display": "flex", "flexDirection": "column", "alignItems": "center", "textAlign": "center", "paddingTop": "20px"}}>
<div className="hk-pop" style={{"position": "relative", "width": "190px", "height": "236px", "background": "#fff", "borderRadius": "14px", "boxShadow": "0 24px 48px -24px rgba(15,23,42,.45)", "padding": "22px", "boxSizing": "border-box", "display": "flex", "flexDirection": "column", "gap": "11px", "overflow": "hidden"}}>
<span style={{"height": "10px", "width": "62%", "background": "#D4D4D8", "borderRadius": "4px"}}></span><span style={{"height": "8px", "width": "90%", "background": "#F4F4F5", "borderRadius": "4px"}}></span><span style={{"height": "8px", "width": "78%", "background": "#18181B", "borderRadius": "4px"}}></span><span style={{"height": "8px", "width": "86%", "background": "#FEF08A", "borderRadius": "4px"}}></span><span style={{"height": "8px", "width": "70%", "background": "#FEF08A", "borderRadius": "4px"}}></span><span style={{"height": "8px", "width": "82%", "background": "#FEF08A", "borderRadius": "4px"}}></span><span style={{"height": "8px", "width": "60%", "background": "#18181B", "borderRadius": "4px"}}></span>
<span className="hk-scan" style={{"position": "absolute", "left": "0", "right": "0", "height": "3px", "background": "#2563EB", "boxShadow": "0 0 18px 5px rgba(37,99,235,.45)"}}></span>
</div>
<h1 className="hk-in d1" style={{"fontSize": "26px", "margin": "28px 0 14px"}}>{v?.t?.reading}</h1>
<div style={{"display": "flex", "flexDirection": "column", "gap": "10px", "fontSize": "15px", "color": "var(--ink2)", "textAlign": "left"}}>
<div className="hk-in d2" style={{"display": "flex", "gap": "10px", "alignItems": "center"}}><span style={{"color": "#16A34A", "fontWeight": "700"}}>{"✓"}</span>{v?.d?.detected}</div>
<div className="hk-in d4" style={{"display": "flex", "gap": "10px", "alignItems": "center"}}><span style={{"color": "#16A34A", "fontWeight": "700"}}>{"✓"}</span>{v?.t?.hidIc}</div>
<div className="hk-in d5" style={{"display": "flex", "gap": "10px", "alignItems": "center"}}><span className="hk-spin" style={{"width": "14px", "height": "14px", "border": "2px solid #BFDBFE", "borderTopColor": "#2563EB", "borderRadius": "50%"}}></span>{v?.t?.picking}</div>
</div>
</section>
</>) : null}
{v?.sConfirm ? (<>
<section>
<div className="hk-in" style={{"fontSize": "14px", "fontWeight": "600", "color": "var(--blueInk)"}}>{v?.t?.step3}</div>
<h1 className="hk-in d1" style={{"fontSize": "30px", "letterSpacing": "-.02em", "margin": "6px 0 6px"}}>{v?.t?.confirmTitle}</h1>
<p className="hk-in d1" style={{"fontSize": "15px", "color": "var(--muted)", "margin": "0 0 16px"}}>{v?.confirmSub}</p>
{v?.showPreview ? (<>
<div className="hk-in d2" style={{"background": "var(--soft)", "borderRadius": "18px", "padding": "14px", "marginBottom": "14px"}}>
<div style={{"display": "flex", "justifyContent": "space-between", "alignItems": "center", "gap": "8px", "flexWrap": "wrap", "marginBottom": "10px"}}>
<span style={{"fontSize": "13px", "fontWeight": "700", "color": "var(--ink2)"}}>{v?.t?.yourDoc}</span>
<span style={{"display": "inline-flex", "alignItems": "center", "gap": "6px", "fontSize": "12px", "fontWeight": "700", "color": "#15803D", "background": "#DCFCE7", "borderRadius": "999px", "padding": "4px 10px"}}><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"></path></svg>{v?.t?.badge}</span>
</div>
<div style={{"background": "#fff", "color": "#27272A", "borderRadius": "8px", "padding": "14px 16px", "fontFamily": "ui-monospace, Menlo, Consolas, monospace", "fontSize": "12.5px", "lineHeight": "1.85", "boxShadow": "0 6px 18px -12px rgba(0,0,0,.4)"}}>
<div style={{"fontWeight": "700"}}>{v?.docHead}</div><div style={{"color": "#71717A"}}>{v?.docSub}</div>
<div style={{"height": "1px", "background": "#E4E4E7", "margin": "8px 0"}}></div>
{(v?.docLines || []).map((L_dl, $index) => (<React.Fragment key={$index}>
{L_dl?.isEditing ? (<><form onSubmit={L_dl?.save} style={{"display": "flex", "alignItems": "center", "gap": "8px", "padding": "4px 0"}}><span style={{"flex": "0 0 auto"}}>{L_dl?.k}</span><input aria-label={L_dl?.k} value={L_dl?.draft} onChange={L_dl?.type} style={{"font": "inherit", "flex": "1 1 auto", "minWidth": "0", "minHeight": "38px", "padding": "0 8px", "border": "2px solid #2563EB", "borderRadius": "8px", "background": "#fff", "color": "#18181B", "textAlign": "right"}} /><button type="submit" style={{"font": "inherit", "fontFamily": "Inter, system-ui, sans-serif", "minHeight": "38px", "padding": "0 12px", "border": "none", "borderRadius": "8px", "background": "#2563EB", "color": "#fff", "fontWeight": "600", "cursor": "pointer"}}>{v?.t?.save1}</button></form></>) : null}
{L_dl?.editable ? (<><button onClick={L_dl?.tap} style={css(L_dl?.rowStyle)}><span>{L_dl?.k}</span><span style={{"display": "inline-flex", "alignItems": "center", "gap": "6px"}}><span style={css(L_dl?.vStyle)}>{L_dl?.v}</span><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#2563EB" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4"></path></svg></span></button></>) : null}
{L_dl?.locked ? (<><div title={v?.t?.lockedLine} style={css(L_dl?.rowStyle)}><span>{L_dl?.k}</span><span style={css(L_dl?.vStyle)}>{L_dl?.v}</span></div></>) : null}
</React.Fragment>))}
</div>
<div style={{"fontSize": "13px", "color": "var(--blueInk)", "fontWeight": "600", "marginTop": "10px"}}>{"✎ "}{v?.t?.editHint}</div>
<div style={{"fontSize": "12px", "color": "var(--muted)", "marginTop": "6px", "display": "flex", "alignItems": "center", "gap": "6px"}}><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4"></path></svg>{v?.t?.masked}</div>
</div>
</>) : null}
<div style={{"background": "var(--card)", "border": "1px solid var(--line)", "borderRadius": "18px", "padding": "4px 16px"}}>
{(v?.fields || []).map((L_f, $index) => (<React.Fragment key={$index}>
<div className="hk-in" style={css(L_f?.rowStyle)}>
<span style={{"fontSize": "15px", "color": "var(--muted)"}}>{L_f?.label}</span>
{v?.editing ? (<><input aria-label={L_f?.label} value={L_f?.value} onChange={L_f?.onEdit} style={{"font": "inherit", "fontSize": "15px", "fontWeight": "600", "textAlign": "right", "width": "170px", "minHeight": "40px", "padding": "0 10px", "border": "1px solid #93C5FD", "borderRadius": "10px", "background": "var(--card)", "color": "var(--ink)"}} /></>) : null}
{v?.notEditing ? (<><span style={{"textAlign": "right"}}><span style={{"display": "block", "fontSize": "15px", "fontWeight": "700"}}>{L_f?.value}</span>{L_f?.changed ? (<><span style={{"display": "block", "fontSize": "11px", "fontWeight": "700", "color": "#B45309"}}>{v?.t?.editedTag}</span></>) : null}</span></>) : null}
</div>
</React.Fragment>))}
</div>
<button className="hk-btn hk-in d4" onClick={v?.confirm} style={{"font": "inherit", "marginTop": "20px", "width": "100%", "minHeight": "58px", "borderRadius": "16px", "border": "none", "background": "#2563EB", "color": "#fff", "fontSize": "17px", "fontWeight": "600", "cursor": "pointer"}}>{v?.confirmLabel}</button>
<button className="hk-in d5" onClick={v?.toggleEdit} style={{"font": "inherit", "marginTop": "6px", "width": "100%", "minHeight": "48px", "border": "none", "background": "transparent", "color": "var(--blueInk)", "fontSize": "15px", "fontWeight": "600", "cursor": "pointer"}}>{v?.editLabel}</button>
</section>
</>) : null}
{(v?.questions || []).map((L_q, $index) => (<React.Fragment key={$index}>
{L_q?.show ? (<>
<section>
<div className="hk-in" style={{"fontSize": "14px", "fontWeight": "600", "color": "var(--blueInk)"}}>{L_q?.eyebrow}</div>
<h1 className="hk-in d1" style={{"fontSize": "27px", "lineHeight": "1.25", "letterSpacing": "-.02em", "margin": "6px 0 8px"}}>{L_q?.text}</h1>
<p className="hk-in d1" style={{"fontSize": "15px", "color": "var(--muted)", "margin": "0 0 20px"}}>{L_q?.why}</p>
<div style={{"display": "flex", "flexDirection": "column", "gap": "10px"}}>
{(L_q?.opts || []).map((L_o, $index) => (<React.Fragment key={$index}>
<button className="hk-btn hk-card hk-in" onClick={L_o?.pick} style={css(L_o?.style)}>{L_o?.label}<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" style={{"color": "var(--muted2)"}}><path d="M9 6l6 6-6 6"></path></svg></button>
</React.Fragment>))}
</div>
</section>
</>) : null}
</React.Fragment>))}
{v?.sCalc ? (<>
<section style={{"display": "flex", "flexDirection": "column", "alignItems": "center", "textAlign": "center", "paddingTop": "40px"}}>
<div className="hk-spin" style={{"width": "80px", "height": "80px", "borderRadius": "50%", "border": "6px solid var(--blueSoft)", "borderTopColor": "#2563EB", "boxSizing": "border-box"}}></div>
<h1 className="hk-in d1" style={{"fontSize": "26px", "margin": "28px 0 14px"}}>{v?.t?.calc}</h1>
<div style={{"display": "flex", "flexDirection": "column", "gap": "10px", "fontSize": "15px"}}>
{(v?.calcLines || []).map((L_c, $index) => (<React.Fragment key={$index}><div className="hk-in" style={css(L_c?.style)}>{L_c?.text}</div></React.Fragment>))}
</div>
</section>
</>) : null}
{v?.sResult ? (<>
<section>
<div className="hk-in" style={{"background": "var(--card)", "border": "1px solid var(--line)", "borderRadius": "24px", "padding": "24px 20px 18px", "textAlign": "center"}}>
<div style={{"fontSize": "16px", "color": "var(--muted)"}}>{v?.d?.resultLabel}</div>
<div aria-live="polite" style={css(v?.countStyle)}>{v?.countText}</div>
<div style={{"fontSize": "14px", "color": "var(--muted)"}}>{v?.d?.resultSub}</div>
{v?.hasPossible ? (<><div style={{"margin": "12px auto 0", "maxWidth": "460px", "fontSize": "14px", "lineHeight": "1.5", "color": "#78350F", "background": "#FFFBEB", "border": "1px solid #FDE68A", "borderRadius": "12px", "padding": "10px 12px"}}>{v?.possibleNote}</div></>) : null}
<div style={{"marginTop": "16px", "paddingTop": "14px", "borderTop": "1px solid var(--line)", "display": "flex", "flexDirection": "column", "gap": "10px", "alignItems": "center"}}>
<div style={{"display": "flex", "gap": "6px", "flexWrap": "wrap", "justifyContent": "center"}}>
{(v?.voices || []).map((L_vc, $index) => (<React.Fragment key={$index}>
<button className="hk-btn" onClick={L_vc?.play} aria-pressed={L_vc?.on} style={css(L_vc?.style)}>{L_vc?.on ? (<><span style={{"display": "inline-flex", "gap": "2px", "alignItems": "center", "height": "18px"}}><span className="hk-eq" style={{"width": "3px", "background": "currentColor", "borderRadius": "2px"}}></span><span className="hk-eq d2" style={{"width": "3px", "background": "currentColor", "borderRadius": "2px"}}></span><span className="hk-eq d4" style={{"width": "3px", "background": "currentColor", "borderRadius": "2px"}}></span></span></>) : null}{L_vc?.off ? (<><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M11 5L6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"></path></svg></>) : null}{L_vc?.label}</button>
</React.Fragment>))}
</div>
{v?.speaking ? (<><div className="hk-fade" style={{"fontSize": "14px", "color": "var(--ink2)", "lineHeight": "1.55", "maxWidth": "480px"}}>{"“"}{v?.speakText}{"”"}</div></>) : null}
{v?.hasVoiceMsg ? (<><div role="status" style={{"fontSize": "13px", "color": "#92400E", "background": "#FFFBEB", "borderRadius": "10px", "padding": "8px 12px", "maxWidth": "460px"}}>{v?.voiceMsg}</div></>) : null}
<div style={{"fontSize": "12px", "color": "var(--muted2)", "maxWidth": "460px", "lineHeight": "1.5"}}>{v?.t?.listenNote}</div>
</div>
</div>
<p className="hk-in d2" style={{"margin": "18px 2px 12px", "fontSize": "15px", "lineHeight": "1.55", "color": "var(--ink2)"}}>{v?.t?.resultIntro}</p>
{v?.hasEdits ? (<><p className="hk-in d2" style={{"margin": "0 2px 12px", "fontSize": "14px", "lineHeight": "1.5", "color": "#78350F", "background": "#FFFBEB", "border": "1px solid #FDE68A", "borderRadius": "12px", "padding": "10px 12px"}}>{v?.editedNote}</p></>) : null}
<div style={{"display": "flex", "flexDirection": "column", "gap": "10px"}}>
{(v?.items || []).map((L_it, $index) => (<React.Fragment key={$index}>
<button className="hk-in hk-card hk-btn" onClick={L_it?.open} style={css(L_it?.cardStyle)}>
<span style={{"display": "flex", "justifyContent": "space-between", "alignItems": "flex-start", "gap": "12px"}}><span style={{"fontWeight": "700", "fontSize": "16px", "lineHeight": "1.35"}}>{L_it?.title}</span><span style={{"fontWeight": "700", "fontSize": "16px", "whiteSpace": "nowrap"}}>{L_it?.amt}</span></span>
{L_it?.hasPts ? (<><span style={{"display": "flex", "flexDirection": "column", "gap": "7px", "marginTop": "10px"}}>
{(L_it?.pts || []).map((L_pt, $index) => (<React.Fragment key={$index}><span style={{"display": "flex", "gap": "10px", "alignItems": "flex-start", "fontSize": "15px", "lineHeight": "1.45"}}><span aria-hidden="true" style={{"flex": "0 0 20px", "textAlign": "center"}}>{L_pt?.icon}</span><span><span style={{"display": "block", "fontSize": "12px", "fontWeight": "700", "color": "var(--muted)"}}>{L_pt?.label}</span><span style={{"display": "block", "color": "var(--ink)"}}>{L_pt?.text}</span></span></span></React.Fragment>))}
</span></>) : null}
{L_it?.noPts ? (<><span style={{"display": "block", "fontSize": "15px", "color": "var(--ink2)", "marginTop": "6px", "lineHeight": "1.55"}}>{L_it?.how}</span></>) : null}
<span style={{"display": "flex", "justifyContent": "space-between", "alignItems": "center", "gap": "8px", "marginTop": "10px", "flexWrap": "wrap"}}><span style={css(L_it?.badgeStyle)}>{L_it?.tag}</span><span style={{"fontSize": "14px", "fontWeight": "600", "color": "var(--blueInk)"}}>{v?.t?.details}</span></span>
</button>
</React.Fragment>))}
</div>
{v?.showAccident ? (<>
<div className="hk-in d5" style={{"marginTop": "14px", "background": "var(--card)", "border": "1px solid var(--line)", "borderRadius": "18px", "padding": "16px"}}>
<div style={{"display": "flex", "justifyContent": "space-between", "gap": "10px", "alignItems": "baseline"}}><span style={{"fontWeight": "700"}}>{v?.t?.accTitle}</span><span style={{"fontSize": "12px", "fontWeight": "700", "color": "var(--blueInk)", "whiteSpace": "nowrap"}}>{v?.accReady}</span></div>
<div style={{"fontSize": "13px", "color": "var(--muted)", "margin": "4px 0 10px", "lineHeight": "1.45"}}>{v?.t?.accSub}</div>
<div style={{"height": "6px", "background": "var(--soft)", "borderRadius": "99px", "overflow": "hidden", "marginBottom": "8px"}}><div style={css(v?.accBar)}></div></div>
{(v?.accItems || []).map((L_ac, $index) => (<React.Fragment key={$index}>
<button role="checkbox" aria-checked={L_ac?.on} onClick={L_ac?.flip} style={{"font": "inherit", "width": "100%", "textAlign": "left", "display": "flex", "alignItems": "center", "gap": "12px", "minHeight": "46px", "padding": "0 4px", "border": "none", "background": "transparent", "color": "var(--ink)", "cursor": "pointer", "fontSize": "15px"}}><span style={css(L_ac?.box)}>{L_ac?.mark}</span><span style={css(L_ac?.text)}>{L_ac?.label}</span></button>
</React.Fragment>))}
</div>
</>) : null}
<button className="hk-btn hk-in d5" onClick={v?.toAction} style={{"font": "inherit", "marginTop": "20px", "width": "100%", "minHeight": "58px", "borderRadius": "16px", "border": "none", "background": "#2563EB", "color": "#fff", "fontSize": "17px", "fontWeight": "600", "cursor": "pointer", "boxShadow": "0 10px 24px -12px rgba(37,99,235,.8)"}}>{v?.d?.helpLabel}</button>
</section>
</>) : null}
{v?.sAction ? (<>
<section>
<div className="hk-in" style={{"fontSize": "14px", "fontWeight": "600", "color": "var(--blueInk)"}}>{v?.t?.step6}</div>
<h1 className="hk-in d1" style={{"fontSize": "27px", "letterSpacing": "-.02em", "margin": "6px 0 6px"}}>{v?.d?.actionTitle}</h1>
<p className="hk-in d1" style={{"fontSize": "15px", "color": "var(--muted)", "margin": "0 0 16px"}}>{v?.d?.actionSub}</p>
<div className="hk-in d2" style={{"fontSize": "15px", "fontWeight": "700", "color": "var(--ink)", "marginBottom": "8px"}}>{v?.t?.how}</div>
<div role="radiogroup" aria-label={v?.t?.how} className="hk-in d2" style={{"display": "grid", "gridTemplateColumns": "repeat(auto-fit, minmax(150px, 1fr))", "gap": "10px", "marginBottom": "16px"}}>
{(v?.channels || []).map((L_ch, $index) => (<React.Fragment key={$index}><button className="hk-btn" role="radio" aria-checked={L_ch?.on} onClick={L_ch?.pick} style={css(L_ch?.style)}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={L_ch?.icon}></path></svg><span style={{"display": "flex", "flexDirection": "column", "alignItems": "flex-start", "gap": "1px"}}><span style={{"fontWeight": "700", "fontSize": "15px"}}>{L_ch?.label}</span><span style={{"fontSize": "12px", "opacity": ".8"}}>{L_ch?.sub}</span></span></button></React.Fragment>))}
</div>
{v?.notJtk ? (<>
<div className="hk-in d3" style={{"fontSize": "15px", "fontWeight": "700", "color": "var(--ink)", "marginBottom": "8px"}}>{v?.t?.tone}</div>
<div role="radiogroup" aria-label={v?.t?.tone} className="hk-in d3" style={{"display": "flex", "gap": "8px", "marginBottom": "14px", "flexWrap": "wrap"}}>
{(v?.tones || []).map((L_tn, $index) => (<React.Fragment key={$index}><button className="hk-btn" role="radio" aria-checked={L_tn?.on} onClick={L_tn?.pick} style={css(L_tn?.style)}>{L_tn?.label}</button></React.Fragment>))}
</div>
</>) : null}
{v?.chWa ? (<>
<p className="hk-in d3" style={{"margin": "0 0 10px", "fontSize": "15px", "lineHeight": "1.55", "color": "var(--ink2)"}}>{v?.t?.waStep}</p>
<div className="hk-in d4" style={{"background": "var(--card)", "border": "1px solid var(--line)", "borderRadius": "18px", "padding": "18px"}}>
<div style={{"fontSize": "13px", "color": "var(--muted2)", "marginBottom": "10px"}}>{v?.toLine}</div>
<label style={{"display": "block"}}><span style={{"display": "block", "fontSize": "13px", "fontWeight": "700", "color": "var(--muted)", "marginBottom": "6px"}}>{v?.editMsgLabel}</span><textarea aria-label={v?.editMsgLabel} rows="11" value={v?.draft} onChange={v?.editDraft} style={{"font": "inherit", "width": "100%", "boxSizing": "border-box", "fontSize": "15px", "lineHeight": "1.6", "padding": "10px 12px", "borderRadius": "12px", "border": "1px solid var(--line2)", "background": "var(--bg)", "color": "var(--ink)", "resize": "vertical"}}></textarea></label>{v?.draftEdited ? (<><button className="hk-btn" onClick={v?.resetDraft} style={{"font": "inherit", "marginTop": "6px", "minHeight": "44px", "padding": "0 12px", "borderRadius": "12px", "border": "1px solid var(--line2)", "background": "var(--card)", "color": "var(--ink)", "fontSize": "14px", "cursor": "pointer"}}>{v?.resetDraftLabel}</button></>) : null}<p style={{"margin": "10px 0 0", "fontSize": "13px", "lineHeight": "1.5", "color": "var(--muted)"}}>{v?.attachNote}</p>
</div>
<button className="hk-btn hk-in d4" onClick={v?.copy} style={{"font": "inherit", "width": "100%", "minHeight": "56px", "borderRadius": "16px", "fontSize": "17px", "fontWeight": "600", "cursor": "pointer", "display": "flex", "alignItems": "center", "justifyContent": "center", "gap": "8px", "marginTop": "12px", "border": "none", "background": "#15803D", "color": "#fff"}}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 8h12v12H8zM4 16V4h12"></path></svg>{v?.copyLabel}</button>
<div className="hk-in d5" style={{"display": "grid", "gridTemplateColumns": "repeat(2, minmax(0, 1fr))", "gap": "10px", "marginTop": "10px"}}>
<a href={v?.pdfHref} download={v?.pdfName} style={{"minHeight": "48px", "borderRadius": "14px", "border": "1px solid var(--line2)", "background": "var(--card)", "color": "var(--ink)", "fontWeight": "600", "textDecoration": "none", "display": "flex", "alignItems": "center", "justifyContent": "center", "gap": "8px"}}>{v?.t?.pdf}</a>
<button className="hk-btn" onClick={v?.waDone} style={{"font": "inherit", "minHeight": "48px", "borderRadius": "14px", "border": "1px solid var(--line2)", "background": "var(--card)", "color": "var(--ink)", "fontWeight": "600", "cursor": "pointer"}}>{v?.t?.waDone}</button>
</div>
</>) : null}
{v?.chEmail ? (<>
<div className="hk-in d3" style={{"background": "var(--card)", "border": "1px solid var(--line)", "borderRadius": "18px", "overflow": "hidden"}}>
<label style={{"display": "flex", "alignItems": "center", "gap": "10px", "padding": "0 16px", "minHeight": "56px", "borderBottom": "1px solid var(--line)"}}><span style={{"flex": "0 0 auto", "fontSize": "14px", "fontWeight": "700", "color": "var(--muted)"}}>{v?.t?.to}</span><input type="email" inputMode="email" autoComplete="email" aria-label={v?.t?.toEmail} value={v?.emailTo} onChange={v?.typeEmailTo} placeholder={v?.t?.toPh} style={{"font": "inherit", "flex": "1 1 auto", "minWidth": "0", "minHeight": "44px", "border": "none", "outline": "none", "background": "transparent", "color": "var(--ink)", "fontSize": "16px"}} /></label>
<label style={{"display": "flex", "alignItems": "center", "gap": "10px", "padding": "0 16px", "minHeight": "52px", "borderBottom": "1px solid var(--line)"}}><span style={{"flex": "0 0 auto", "fontSize": "14px", "fontWeight": "700", "color": "var(--muted)"}}>{v?.t?.subjectL}</span><input aria-label={v?.t?.subjectL} value={v?.subject} onChange={v?.typeSubject} style={{"font": "inherit", "flex": "1 1 auto", "minWidth": "0", "minHeight": "44px", "border": "none", "outline": "none", "background": "transparent", "color": "var(--ink)", "fontSize": "15px", "fontWeight": "600"}} /></label>
<div style={{"padding": "16px"}}><label style={{"display": "block"}}><span style={{"display": "block", "fontSize": "13px", "fontWeight": "700", "color": "var(--muted)", "marginBottom": "6px"}}>{v?.editMsgLabel}</span><textarea aria-label={v?.editMsgLabel} rows="11" value={v?.draft} onChange={v?.editDraft} style={{"font": "inherit", "width": "100%", "boxSizing": "border-box", "fontSize": "15px", "lineHeight": "1.6", "padding": "10px 12px", "borderRadius": "12px", "border": "1px solid var(--line2)", "background": "var(--bg)", "color": "var(--ink)", "resize": "vertical"}}></textarea></label>{v?.draftEdited ? (<><button className="hk-btn" onClick={v?.resetDraft} style={{"font": "inherit", "marginTop": "6px", "minHeight": "44px", "padding": "0 12px", "borderRadius": "12px", "border": "1px solid var(--line2)", "background": "var(--card)", "color": "var(--ink)", "fontSize": "14px", "cursor": "pointer"}}>{v?.resetDraftLabel}</button></>) : null}<p style={{"margin": "10px 0 0", "fontSize": "13px", "lineHeight": "1.5", "color": "var(--muted)"}}>{v?.attachNote}</p></div>
</div>
{v?.emailBad ? (<><div className="hk-in d4" style={{"marginTop": "10px", "fontSize": "14px", "color": "#B45309"}}>{v?.t?.emailNeed}</div></>) : null}
<a className="hk-btn hk-in d4" href={v?.gmailHref} target="_blank" rel="noopener" aria-disabled={v?.emailBad} style={css(`${v?.emailBtnStyle ?? ''}; margin-top: 12px`)}>{v?.t?.gmail}</a>
<div className="hk-in d5" style={{"display": "grid", "gridTemplateColumns": "repeat(2, minmax(0, 1fr))", "gap": "10px", "marginTop": "10px"}}>
<a href={v?.mailtoHref} aria-disabled={v?.emailBad} style={{"minHeight": "48px", "borderRadius": "14px", "border": "1px solid var(--line2)", "background": "var(--card)", "color": "var(--ink)", "fontWeight": "600", "textDecoration": "none", "display": "flex", "alignItems": "center", "justifyContent": "center", "textAlign": "center", "padding": "0 8px"}}>{v?.t?.otherMail}</a>
<button className="hk-btn" onClick={v?.emailDone} style={{"font": "inherit", "minHeight": "48px", "borderRadius": "14px", "border": "1px solid var(--line2)", "background": "var(--card)", "color": "var(--ink)", "fontWeight": "600", "cursor": "pointer"}}>{v?.t?.emailSent}</button>
</div>
<div className="hk-in d5" style={{"marginTop": "10px", "fontSize": "13px", "color": "var(--muted)", "textAlign": "center"}}>{v?.t?.emailNote}</div>
</>) : null}
{v?.chJtk ? (<>
<div className="hk-in d3" style={{"background": "var(--card)", "border": "2px solid #2563EB", "borderRadius": "20px", "padding": "20px", "display": "flex", "flexDirection": "column", "gap": "12px"}}>
<div style={{"display": "flex", "gap": "12px", "alignItems": "center"}}><span style={{"flex": "0 0 48px", "height": "48px", "borderRadius": "14px", "background": "var(--blueSoft)", "color": "var(--blueInk)", "display": "flex", "alignItems": "center", "justifyContent": "center"}}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 21h18M5 21V10l7-5 7 5v11M9 21v-6h6v6"></path></svg></span><span style={{"fontWeight": "700", "fontSize": "18px"}}>{v?.t?.jtkTitle}</span></div>
<p style={{"margin": "0", "fontSize": "15px", "lineHeight": "1.6", "color": "var(--ink2)"}}>{v?.t?.jtkText}</p>
<button className="hk-btn" onClick={v?.openReport} style={{"font": "inherit", "width": "100%", "minHeight": "56px", "borderRadius": "16px", "fontSize": "17px", "fontWeight": "600", "cursor": "pointer", "display": "flex", "alignItems": "center", "justifyContent": "center", "gap": "8px", "border": "none", "background": "#2563EB", "color": "#fff"}}>{v?.t?.jtkOpen}{" ›"}</button>
</div>
</>) : null}
<div className="hk-in d5" style={{"marginTop": "12px", "fontSize": "13px", "color": "var(--muted2)", "textAlign": "center"}}>{v?.t?.never}</div>
</section>
</>) : null}
{v?.sReport ? (<>
<section>
{v?.repHasRef ? (<>
<div className="hk-in" style={{"background": "#F0FDF4", "border": "1px solid #86EFAC", "borderRadius": "20px", "padding": "20px", "display": "flex", "flexDirection": "column", "alignItems": "center", "gap": "8px", "textAlign": "center", "marginBottom": "16px"}}>
<div className="hk-pop" style={{"width": "60px", "height": "60px", "borderRadius": "50%", "background": "#DCFCE7", "display": "flex", "alignItems": "center", "justifyContent": "center"}}><svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#16A34A" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path className="hk-draw" d="M5 12.5l4.5 4.5L19 7.5"></path></svg></div>
<div style={{"fontWeight": "700", "fontSize": "20px", "color": "#14532D"}}>{v?.t?.repRef}</div>
<div style={{"fontFamily": "ui-monospace, Menlo, monospace", "fontSize": "17px", "fontWeight": "700", "padding": "6px 12px", "borderRadius": "10px", "background": "#fff", "border": "1px solid #BBF7D0", "color": "#14532D"}}>{v?.repRef}</div>
<div style={{"fontSize": "13px", "color": "#166534", "lineHeight": "1.5", "maxWidth": "420px"}}>{v?.t?.repRefNote}</div>
<button className="hk-btn" onClick={v?.repToDash} style={{"font": "inherit", "marginTop": "6px", "width": "100%", "minHeight": "52px", "borderRadius": "14px", "border": "none", "background": "#0F172A", "color": "#fff", "fontSize": "16px", "fontWeight": "600", "cursor": "pointer"}}>{v?.t?.repDash}</button>
</div>
</>) : null}
<div className="hk-in" style={{"fontSize": "14px", "fontWeight": "600", "color": "var(--blueInk)"}}>{v?.t?.step6}</div>
<h1 className="hk-in d1" style={{"fontSize": "26px", "lineHeight": "1.25", "letterSpacing": "-.02em", "margin": "6px 0 6px"}}>{v?.t?.repTitle}</h1>
<p className="hk-in d1" style={{"fontSize": "15px", "color": "var(--muted)", "margin": "0 0 10px", "lineHeight": "1.5"}}>{v?.t?.repSub}</p>
<p className="hk-in d2" style={{"fontSize": "13px", "color": "var(--ink2)", "background": "var(--soft)", "borderRadius": "12px", "padding": "10px 12px", "margin": "0 0 14px", "lineHeight": "1.5"}}>{v?.repDemo}</p>
<div className="hk-in d2" style={{"background": "var(--card)", "border": "1px solid var(--line)", "borderRadius": "20px", "padding": "6px 16px"}}>
{(v?.repFieldList || []).map((L_rf, $index) => (<React.Fragment key={$index}>
<div style={{"padding": "12px 0", "borderBottom": "1px solid var(--line)", "display": "flex", "flexDirection": "column", "gap": "6px"}}>
<div style={{"display": "flex", "justifyContent": "space-between", "alignItems": "center", "gap": "8px"}}><label style={{"fontSize": "14px", "fontWeight": "700"}}>{L_rf?.label}</label><span style={{"display": "flex", "alignItems": "center", "gap": "6px"}}><span style={css(L_rf?.tagStyle)}>{L_rf?.who}</span><button onClick={L_rf?.copy} style={{"font": "inherit", "minHeight": "32px", "padding": "0 10px", "borderRadius": "8px", "border": "1px solid var(--line2)", "background": "var(--card)", "color": "var(--ink)", "fontSize": "12px", "fontWeight": "600", "cursor": "pointer"}}>{L_rf?.copyLabel}</button></span></div>
{L_rf?.short ? (<><input aria-label={L_rf?.label} value={L_rf?.value} onChange={L_rf?.onEdit} style={{"font": "inherit", "minHeight": "46px", "padding": "0 12px", "borderRadius": "10px", "border": "1px solid var(--line2)", "background": "var(--bg)", "color": "var(--ink)", "fontSize": "15px"}} /></>) : null}
{L_rf?.long ? (<><textarea aria-label={L_rf?.label} rows="10" value={L_rf?.value} onChange={L_rf?.onEdit} style={{"font": "inherit", "padding": "10px 12px", "borderRadius": "10px", "border": "1px solid var(--line2)", "background": "var(--bg)", "color": "var(--ink)", "fontSize": "14px", "lineHeight": "1.6", "resize": "vertical"}}></textarea></>) : null}
</div>
</React.Fragment>))}
</div>
{v?.repNoRef ? (<>
<button onClick={v?.flipRepConsent} aria-pressed={v?.repConsent} className="hk-in d3" style={{"font": "inherit", "textAlign": "left", "display": "flex", "gap": "12px", "alignItems": "center", "width": "100%", "minHeight": "56px", "marginTop": "14px", "padding": "0", "border": "none", "background": "transparent", "color": "var(--ink)", "fontSize": "15px", "cursor": "pointer"}}><span style={css(v?.repBox)}>{"✓"}</span>{v?.t?.repConsent}</button>
{v?.repMissing ? (<><div style={{"fontSize": "14px", "color": "#B45309", "marginBottom": "8px"}}>{v?.t?.repMissing}</div></>) : null}
<button className="hk-btn hk-in d3" onClick={v?.repSubmit} aria-disabled={v?.repSubmitDisabled} style={css(v?.repSubmitStyle)}>{v?.t?.repSubmit}</button>
</>) : null}
<a className="hk-in d4" href={v?.repPortalUrl} target="_blank" rel="noopener" style={{"marginTop": "10px", "minHeight": "52px", "borderRadius": "14px", "border": "1px solid var(--line2)", "background": "var(--card)", "color": "var(--blueInk)", "fontSize": "15px", "fontWeight": "600", "textDecoration": "none", "display": "flex", "alignItems": "center", "justifyContent": "center", "gap": "8px"}}>{v?.t?.repOfficial}{" · "}{v?.repPortalName}<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"></path></svg></a>
<div className="hk-in d4" style={{"marginTop": "8px", "fontSize": "13px", "color": "var(--muted)", "textAlign": "center", "lineHeight": "1.5"}}>{v?.t?.repOfficialNote}</div>
</section>
</>) : null}
{v?.sAgent ? (<>
<section style={{"display": "flex", "flexDirection": "column", "gap": "16px"}}>
<div className="hk-in" style={{"alignSelf": "flex-end", "maxWidth": "88%", "background": "#2563EB", "color": "#fff", "borderRadius": "20px 20px 6px 20px", "padding": "12px 16px", "fontSize": "16px", "lineHeight": "1.5", "whiteSpace": "pre-wrap"}}>{v?.ag?.text}</div>
<div className="hk-in d1" style={{"display": "flex", "gap": "8px", "flexWrap": "wrap", "fontSize": "13px", "fontWeight": "600"}}>
<span style={{"padding": "5px 10px", "borderRadius": "999px", "background": "var(--blueSoft)", "color": "var(--blueInk)"}}>{v?.ag?.lang}</span>
{v?.ag?.showCase ? (<><span className="hk-fade" style={{"padding": "5px 10px", "borderRadius": "999px", "background": "var(--card)", "border": "1px solid var(--line)", "color": "var(--ink)"}}>{v?.ag?.kase}</span></>) : null}
</div>
<div className="hk-in d2" style={{"background": "var(--card)", "border": "1px solid var(--line)", "borderRadius": "20px", "padding": "14px 18px"}}>
<div style={{"display": "flex", "alignItems": "center", "gap": "8px", "fontSize": "12px", "fontWeight": "700", "letterSpacing": ".06em", "color": "var(--muted2)", "marginBottom": "4px"}}><span style={{"width": "8px", "height": "8px", "borderRadius": "50%", "background": "#16A34A"}}></span>{v?.ag?.agent}</div>
{(v?.agSteps || []).map((L_st, $index) => (<React.Fragment key={$index}>
<div style={css(L_st?.row)}>
<span style={{"flex": "0 0 22px", "width": "22px", "height": "22px", "display": "flex", "alignItems": "center", "justifyContent": "center"}}>
{L_st?.done ? (<><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#16A34A" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path className="hk-draw" d="M5 12.5l4.5 4.5L19 7.5"></path></svg></>) : null}
{L_st?.now ? (<><span className="hk-spin" style={{"width": "16px", "height": "16px", "borderRadius": "50%", "border": "2.5px solid #BFDBFE", "borderTopColor": "#2563EB", "boxSizing": "border-box"}}></span></>) : null}
{L_st?.wait ? (<><span style={{"width": "20px", "height": "20px", "borderRadius": "50%", "background": "#FEF3C7", "color": "#B45309", "fontSize": "13px", "fontWeight": "700", "display": "flex", "alignItems": "center", "justifyContent": "center"}}>{"?"}</span></>) : null}
{L_st?.idle ? (<><span style={{"width": "10px", "height": "10px", "borderRadius": "50%", "border": "2px solid var(--line2)"}}></span></>) : null}
</span>
<span style={{"flex": "1 1 auto"}}>{L_st?.label}</span>
<span style={{"fontSize": "12px"}}>{L_st?.note}</span>
</div>
</React.Fragment>))}
</div>
{v?.agAsk ? (<>
<div className="hk-in" style={{"background": "var(--card)", "border": "2px solid #F59E0B", "borderRadius": "20px", "padding": "18px", "display": "flex", "flexDirection": "column", "gap": "12px"}}>
<div style={{"fontSize": "18px", "fontWeight": "700", "lineHeight": "1.4"}}>{v?.agAskText}</div>
{v?.agAskNum ? (<>
<form onSubmit={v?.agSubmit} style={{"display": "flex", "gap": "8px"}}>
<label htmlFor="hk-agq" style={{"position": "absolute", "width": "1px", "height": "1px", "overflow": "hidden", "clip": "rect(0 0 0 0)"}}>{v?.agAskText}</label>
<input id="hk-agq" inputMode="decimal" value={v?.agDraft} onChange={v?.agType} placeholder={v?.agT?.typeNum} style={{"font": "inherit", "flex": "1 1 auto", "minWidth": "0", "minHeight": "52px", "padding": "0 16px", "fontSize": "17px", "border": "1px solid var(--line2)", "borderRadius": "14px", "background": "var(--bg)", "color": "var(--ink)"}} />
<button className="hk-btn" type="submit" style={{"font": "inherit", "minHeight": "52px", "padding": "0 20px", "borderRadius": "14px", "border": "none", "background": "#2563EB", "color": "#fff", "fontSize": "16px", "fontWeight": "600", "cursor": "pointer"}}>{v?.agT?.answer}</button>
</form>
</>) : null}
{v?.agHasOpts ? (<>
<div style={{"display": "flex", "flexWrap": "wrap", "gap": "8px"}}>
{(v?.agOpts || []).map((L_o, $index) => (<React.Fragment key={$index}><button className="hk-btn" onClick={L_o?.pick} style={{"font": "inherit", "minHeight": "48px", "padding": "0 18px", "borderRadius": "14px", "border": "1px solid var(--line2)", "background": "var(--bg)", "color": "var(--ink)", "fontSize": "15px", "fontWeight": "600", "cursor": "pointer"}}>{L_o?.label}</button></React.Fragment>))}
</div>
</>) : null}
</div>
</>) : null}
{v?.agNone ? (<><div className="hk-in" style={{"background": "#DCFCE7", "color": "#14532D", "borderRadius": "16px", "padding": "16px", "fontSize": "16px", "fontWeight": "600"}}>{v?.agNoneText}</div></>) : null}
{v?.agSme ? (<><div className="hk-in" style={{"background": "var(--card)", "border": "1px solid var(--line)", "borderRadius": "16px", "padding": "16px", "display": "flex", "flexDirection": "column", "gap": "12px"}}><div style={{"fontSize": "15px", "color": "var(--ink2)"}}>{v?.agSmeText}</div><button className="hk-btn" onClick={v?.agToSme} style={{"font": "inherit", "minHeight": "52px", "borderRadius": "14px", "border": "none", "background": "#2563EB", "color": "#fff", "fontSize": "16px", "fontWeight": "600", "cursor": "pointer"}}>{v?.agSmeGo}</button></div></>) : null}
{v?.agShowCalc ? (<>
<div className="hk-in" style={{"display": "flex", "flexDirection": "column", "gap": "10px"}}>
<div style={{"textAlign": "center", "padding": "6px 0"}}>
<div style={{"fontSize": "14px", "color": "var(--muted)", "fontWeight": "600"}}>{v?.agOwedLabel}</div>
<div className="hk-pop" style={{"fontSize": "46px", "fontWeight": "700", "letterSpacing": "-.03em", "color": "#DC2626", "lineHeight": "1.15"}}>{v?.agTotal}</div>
<div style={{"fontSize": "12px", "color": "var(--muted2)"}}>{v?.agFromEngine}</div>
</div>
{(v?.agFindings || []).map((L_fi, $index) => (<React.Fragment key={$index}>
<div className="hk-in" style={css(L_fi?.card)}>
<div style={{"display": "flex", "alignItems": "center", "gap": "8px"}}><span style={css(L_fi?.badge)}>{L_fi?.tag}</span><span style={{"flex": "1 1 auto", "fontWeight": "600", "fontSize": "15px"}}>{L_fi?.title}</span><span style={{"fontWeight": "700", "color": "#DC2626"}}>{L_fi?.amt}</span></div>
<div style={{"fontSize": "14px", "color": "var(--ink2)", "lineHeight": "1.5"}}>{L_fi?.work}</div>
<div style={{"fontSize": "12px", "color": "var(--muted2)"}}>{L_fi?.cite}</div>
</div>
</React.Fragment>))}
</div>
</>) : null}
{v?.agShowReport ? (<>
<article className="hk-in" lang="ms" style={{"background": "var(--card)", "border": "1px solid var(--line)", "borderRadius": "20px", "overflow": "hidden"}}>
<div style={{"display": "flex", "alignItems": "center", "gap": "8px", "padding": "12px 18px", "background": "var(--blueSoft)", "color": "var(--blueInk)", "fontSize": "13px", "fontWeight": "700"}}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 3H6v18h12V7zM14 3v4h4M9 13h6M9 17h6"></path></svg>{v?.agRepTitle}</div>
<div style={{"padding": "16px 18px", "display": "flex", "flexDirection": "column", "gap": "12px"}}>
<div style={{"fontSize": "15px"}}><b>{v?.agPerkaraL}{":"}</b>{" "}<b style={{"textDecoration": "underline"}}>{v?.agPerkara}</b></div>
<div style={{"fontSize": "14px", "lineHeight": "1.65", "color": "var(--ink2)", "whiteSpace": "pre-wrap", "maxHeight": "280px", "overflow": "auto", "borderTop": "1px solid var(--line)", "paddingTop": "12px"}}>{v?.agBody}</div>
<div style={{"fontSize": "13px", "color": "var(--ink2)"}}><b>{v?.agLampL}{":"}</b>
{(v?.agLamp || []).map((L_lp, $index) => (<React.Fragment key={$index}><div>{L_lp?.n}{". "}{L_lp?.x}</div></React.Fragment>))}
</div>
<div style={{"display": "flex", "gap": "8px"}}>
<button className="hk-btn" onClick={v?.agCopy} style={{"font": "inherit", "flex": "1 1 0", "minHeight": "48px", "borderRadius": "12px", "border": "1px solid var(--line2)", "background": "var(--card)", "color": "var(--ink)", "fontSize": "15px", "fontWeight": "600", "cursor": "pointer"}}>{v?.agCopyLabel}</button>
<a className="hk-btn" href={v?.agPdfHref} download={v?.agPdfName} style={{"flex": "1 1 0", "minHeight": "48px", "borderRadius": "12px", "border": "1px solid var(--line2)", "background": "var(--card)", "color": "var(--ink)", "fontSize": "15px", "fontWeight": "600", "display": "flex", "alignItems": "center", "justifyContent": "center", "textDecoration": "none"}}>{v?.agPdfLabel}</a>
</div>
</div>
</article>
</>) : null}
{v?.agShowForm ? (<>
<div className="hk-in" style={{"background": "var(--card)", "border": "1px solid var(--line)", "borderRadius": "20px", "overflow": "hidden"}}>
<div style={{"display": "flex", "alignItems": "center", "gap": "8px", "padding": "10px 14px", "background": "var(--bg)", "borderBottom": "1px solid var(--line)"}}>
<span style={{"display": "flex", "gap": "5px"}}><span style={{"width": "9px", "height": "9px", "borderRadius": "50%", "background": "#F87171"}}></span><span style={{"width": "9px", "height": "9px", "borderRadius": "50%", "background": "#FBBF24"}}></span><span style={{"width": "9px", "height": "9px", "borderRadius": "50%", "background": "#34D399"}}></span></span>
<span style={{"flex": "1 1 auto", "display": "flex", "alignItems": "center", "gap": "6px", "minHeight": "30px", "padding": "0 10px", "borderRadius": "8px", "background": "var(--card)", "border": "1px solid var(--line)", "fontSize": "13px", "color": "var(--muted)", "overflow": "hidden", "whiteSpace": "nowrap"}}><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#16A34A" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"></rect><path d="M8 11V7a4 4 0 0 1 8 0v4"></path></svg>{v?.agHost}</span>
</div>
<div style={{"padding": "14px", "display": "flex", "flexDirection": "column", "gap": "8px"}}>
<div style={{"display": "flex", "justifyContent": "space-between", "alignItems": "baseline", "gap": "10px"}}><div><div style={{"fontSize": "16px", "fontWeight": "700"}}>{v?.agFormTitle}</div><div style={{"fontSize": "13px", "color": "var(--muted)"}}>{v?.agAgency}</div></div><span style={{"fontSize": "12px", "fontWeight": "700", "color": "var(--blueInk)", "whiteSpace": "nowrap"}}>{v?.agFilledLine}</span></div>
{(v?.agFields || []).map((L_fd, $index) => (<React.Fragment key={$index}>
<div style={css(L_fd?.row)}>
<span style={{"fontSize": "13px", "color": "var(--muted)", "display": "flex", "alignItems": "center", "gap": "6px"}}>{L_fd?.user ? (<><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"></rect><path d="M8 11V7a4 4 0 0 1 8 0v4"></path></svg></>) : null}{L_fd?.label}</span>
<span className="hk-fade" style={css(L_fd?.val)}>{L_fd?.value}{L_fd?.typing ? (<><span style={{"display": "inline-block", "width": "40px", "height": "8px", "borderRadius": "4px", "background": "var(--line)"}}></span></>) : null}</span>
</div>
</React.Fragment>))}
</div>
</div>
</>) : null}
{v?.agShowHand ? (<>
<div className="hk-in" style={{"background": "var(--card)", "border": "2px solid #2563EB", "borderRadius": "20px", "padding": "18px", "display": "flex", "flexDirection": "column", "gap": "12px"}}>
<div style={{"fontSize": "17px", "fontWeight": "700"}}>{v?.agHand?.title}</div>
<div style={{"display": "flex", "gap": "12px", "alignItems": "center", "fontSize": "15px"}}><span style={{"flex": "0 0 28px", "height": "28px", "borderRadius": "50%", "background": "#2563EB", "color": "#fff", "fontWeight": "700", "display": "flex", "alignItems": "center", "justifyContent": "center"}}>{"1"}</span>{v?.agHand?.u1}</div>
<div style={{"display": "flex", "gap": "12px", "alignItems": "center", "fontSize": "15px"}}><span style={{"flex": "0 0 28px", "height": "28px", "borderRadius": "50%", "background": "#2563EB", "color": "#fff", "fontWeight": "700", "display": "flex", "alignItems": "center", "justifyContent": "center"}}>{"2"}</span>{v?.agHand?.u2}</div>
<div style={{"display": "flex", "gap": "12px", "alignItems": "center", "fontSize": "15px"}}><span style={{"flex": "0 0 28px", "height": "28px", "borderRadius": "50%", "background": "#2563EB", "color": "#fff", "fontWeight": "700", "display": "flex", "alignItems": "center", "justifyContent": "center"}}>{"3"}</span>{v?.agHand?.u3}</div>
<a className="hk-btn" href={v?.agHand?.url} target="_blank" rel="noopener" style={{"minHeight": "56px", "borderRadius": "14px", "background": "#2563EB", "color": "#fff", "fontSize": "17px", "fontWeight": "600", "display": "flex", "alignItems": "center", "justifyContent": "center", "gap": "8px", "textDecoration": "none"}}>{v?.agHand?.open}<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"></path></svg></a>
<div style={{"fontSize": "13px", "color": "var(--muted)", "lineHeight": "1.5"}}>{v?.agHand?.why}</div>
{v?.agNoRef ? (<>
<div style={{"borderTop": "1px solid var(--line)", "paddingTop": "12px", "display": "flex", "flexDirection": "column", "gap": "10px"}}>
<div style={{"fontSize": "14px", "fontWeight": "700", "color": "var(--muted)"}}>{v?.agHand?.mirror}</div>
<button onClick={v?.agFlipConsent} aria-pressed={v?.agConsent} style={{"font": "inherit", "textAlign": "left", "display": "flex", "gap": "12px", "alignItems": "center", "minHeight": "48px", "padding": "0", "border": "none", "background": "transparent", "color": "var(--ink)", "fontSize": "14px", "cursor": "pointer"}}><span style={css(v?.agBox)}>{"✓"}</span>{v?.agHand?.consent}</button>
<button className="hk-btn" onClick={v?.agDemoSubmit} aria-disabled={v?.agNoConsent} style={css(v?.agSubmitStyle)}>{v?.agHand?.submit}</button>
</div>
</>) : null}
{v?.agHasRef ? (<>
<div className="hk-in" style={{"borderTop": "1px solid var(--line)", "paddingTop": "14px", "display": "flex", "flexDirection": "column", "alignItems": "center", "gap": "8px", "textAlign": "center"}}>
<div className="hk-pop" style={{"width": "56px", "height": "56px", "borderRadius": "50%", "background": "#DCFCE7", "display": "flex", "alignItems": "center", "justifyContent": "center"}}><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#16A34A" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path className="hk-draw" d="M5 12.5l4.5 4.5L19 7.5"></path></svg></div>
<div style={{"fontWeight": "700", "fontSize": "16px"}}>{v?.agRefT?.title}</div>
<div style={{"fontFamily": "ui-monospace, Menlo, monospace", "fontSize": "16px", "fontWeight": "700", "padding": "6px 12px", "borderRadius": "10px", "background": "var(--bg)", "border": "1px solid var(--line)"}}>{v?.agRef}</div>
<div style={{"fontSize": "12px", "color": "var(--muted2)"}}>{v?.agRefT?.note}</div>
<button className="hk-btn" onClick={v?.agSave} style={{"font": "inherit", "width": "100%", "minHeight": "52px", "borderRadius": "14px", "border": "none", "background": "#0F172A", "color": "#fff", "fontSize": "16px", "fontWeight": "600", "cursor": "pointer", "marginTop": "4px"}}>{v?.agRefT?.save}</button>
</div>
</>) : null}
</div>
<button className="hk-btn" onClick={v?.agAgain} style={{"font": "inherit", "minHeight": "48px", "borderRadius": "14px", "border": "1px solid var(--line2)", "background": "transparent", "color": "var(--ink)", "fontSize": "15px", "fontWeight": "600", "cursor": "pointer"}}>{v?.agRefT?.again}</button>
</>) : null}
</section>
</>) : null}
{v?.sDone ? (<>
<section style={{"display": "flex", "flexDirection": "column", "alignItems": "center", "textAlign": "center", "paddingTop": "24px"}}>
<div className="hk-pop" style={{"width": "100px", "height": "100px", "borderRadius": "50%", "background": "#DCFCE7", "display": "flex", "alignItems": "center", "justifyContent": "center"}}><svg width="54" height="54" viewBox="0 0 24 24" fill="none" stroke="#16A34A" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path className="hk-draw" d="M5 12.5l4.5 4.5L19 7.5"></path></svg></div>
<h1 className="hk-in d1" style={{"fontSize": "30px", "letterSpacing": "-.02em", "margin": "24px 0 8px"}}>{v?.t?.doneTitle}</h1>
<p className="hk-in d2" style={{"fontSize": "16px", "color": "var(--muted)", "margin": "0 0 20px", "maxWidth": "440px"}}>{v?.t?.doneSub}</p>
<div className="hk-in d3" style={{"width": "100%", "background": "var(--card)", "border": "1px solid var(--line)", "borderRadius": "20px", "padding": "18px 20px", "textAlign": "left", "display": "flex", "flexDirection": "column", "gap": "12px"}}>
<div style={{"display": "flex", "justifyContent": "space-between", "gap": "10px"}}><span style={{"fontWeight": "600"}}>{v?.d?.caseTitle}</span><span style={{"fontWeight": "700", "color": "#DC2626"}}>{v?.amountText}</span></div>
<div style={{"display": "flex", "gap": "10px", "fontSize": "14px", "color": "var(--ink2)"}}><span style={{"color": "#16A34A", "fontWeight": "700"}}>{"✓"}</span>{v?.sentLine}</div>
<div style={{"display": "flex", "gap": "10px", "fontSize": "14px", "color": "var(--ink2)"}}><span style={{"color": "#2563EB", "fontWeight": "700"}}>{"◷"}</span>{v?.d?.reminder}</div>
<div style={{"display": "flex", "gap": "10px", "fontSize": "14px", "color": "var(--ink2)"}}><span style={{"color": "var(--muted2)", "fontWeight": "700"}}>{"→"}</span>{v?.d?.escalate}</div>
</div>
<button className="hk-btn hk-in d4" onClick={v?.toDash} style={{"font": "inherit", "marginTop": "22px", "width": "100%", "minHeight": "58px", "borderRadius": "16px", "border": "none", "background": "#2563EB", "color": "#fff", "fontSize": "17px", "fontWeight": "600", "cursor": "pointer"}}>{v?.t?.toDash}</button>
</section>
</>) : null}
</main>
</div>
{v?.showFab ? (<>
<button className="hk-btn hk-mob" onClick={v?.openAsk} aria-label={v?.t?.ask} style={{"font": "inherit", "position": "fixed", "right": "16px", "bottom": "16px", "zIndex": "20", "minHeight": "58px", "padding": "0 22px 0 8px", "borderRadius": "999px", "border": "none", "background": "linear-gradient(135deg, #1D4ED8, #3B82F6)", "color": "#fff", "fontWeight": "700", "fontSize": "16px", "display": "flex", "alignItems": "center", "gap": "10px", "cursor": "pointer", "boxShadow": "0 14px 30px -10px rgba(37,99,235,.85)"}}><span style={{"position": "relative", "width": "42px", "height": "42px"}}><span className="hk-ring" style={{"position": "absolute", "inset": "0", "borderRadius": "50%", "background": "rgba(255,255,255,.4)"}}></span><span style={{"position": "absolute", "inset": "0", "borderRadius": "50%", "background": "#fff", "color": "#2563EB", "display": "flex", "alignItems": "center", "justifyContent": "center"}}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3"></path></svg></span></span>{v?.t?.ask}</button>
</>) : null}
{v?.navOpen ? (<>
<div className="hk-fade" style={{"position": "fixed", "inset": "0", "zIndex": "40", "background": "rgba(2,6,23,.5)", "display": "flex"}}>
<nav className="hk-drawer" aria-label={v?.t?.steps} style={{"width": "290px", "maxWidth": "86vw", "height": "100%", "background": "var(--bg)", "padding": "14px 12px", "boxSizing": "border-box", "display": "flex", "flexDirection": "column", "gap": "4px", "overflowY": "auto"}}>
<div style={{"display": "flex", "justifyContent": "space-between", "alignItems": "center", "padding": "0 4px 10px"}}><span style={{"fontWeight": "700", "fontSize": "17px"}}>{v?.t?.steps}</span><button onClick={v?.closeNav} aria-label={v?.t?.close} style={{"width": "44px", "height": "44px", "borderRadius": "999px", "border": "none", "background": "var(--soft)", "color": "var(--ink)", "cursor": "pointer", "display": "flex", "alignItems": "center", "justifyContent": "center"}}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"></path></svg></button></div>
{(v?.navItems || []).map((L_n, $index) => (<React.Fragment key={$index}>
<button onClick={L_n?.go} aria-current={L_n?.current} aria-disabled={L_n?.off} style={css(L_n?.style)}><span style={css(L_n?.dot)}>{L_n?.num}</span><span style={{"flex": "1 1 auto"}}>{L_n?.label}</span></button>
</React.Fragment>))}
<div style={{"marginTop": "12px", "padding": "0 12px", "fontSize": "12px", "color": "var(--muted2)", "lineHeight": "1.5"}}>{v?.t?.noLogin}</div>
</nav>
<button onClick={v?.closeNav} aria-label={v?.t?.close} style={{"flex": "1 1 auto", "border": "none", "background": "transparent", "cursor": "default"}}></button>
</div>
</>) : null}
{v?.detailOpen ? (<>
<div className="hk-fade" style={{"position": "fixed", "inset": "0", "zIndex": "30", "background": "rgba(2,6,23,.5)", "display": "flex", "alignItems": "flex-end", "justifyContent": "center"}}>
<div className="hk-sheet" role="dialog" aria-label={v?.det?.title} style={{"width": "100%", "maxWidth": "620px", "maxHeight": "90vh", "background": "var(--card)", "borderRadius": "24px 24px 0 0", "display": "flex", "flexDirection": "column", "boxSizing": "border-box"}}>
<div style={{"display": "flex", "alignItems": "flex-start", "justifyContent": "space-between", "gap": "12px", "padding": "18px 18px 6px"}}>
<div style={{"minWidth": "0"}}><span style={css(v?.det?.badgeStyle)}>{v?.det?.tag}</span><div style={{"fontWeight": "700", "fontSize": "21px", "letterSpacing": "-.02em", "marginTop": "8px"}}>{v?.det?.title}</div></div>
<button onClick={v?.closeDetail} aria-label={v?.t?.close} style={{"flex": "0 0 44px", "width": "44px", "height": "44px", "borderRadius": "999px", "border": "none", "background": "var(--soft)", "color": "var(--ink)", "cursor": "pointer", "display": "flex", "alignItems": "center", "justifyContent": "center"}}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"></path></svg></button>
</div>
<div style={{"overflowY": "auto", "padding": "4px 18px 18px", "display": "flex", "flexDirection": "column", "gap": "16px"}}>
<div style={{"fontSize": "32px", "fontWeight": "700", "color": "#DC2626", "letterSpacing": "-.02em"}}>{v?.det?.amt}</div>
<div>
<div style={{"fontSize": "16px", "fontWeight": "700", "color": "var(--ink)", "marginBottom": "8px"}}>{v?.t?.howWorked}</div>
<ol style={{"margin": "0", "padding": "0", "listStyle": "none", "display": "flex", "flexDirection": "column", "gap": "8px"}}>
{(v?.det?.steps || []).map((L_st, $index) => (<React.Fragment key={$index}><li className="hk-in" style={css(L_st?.style)}><span style={{"flex": "0 0 24px", "width": "24px", "height": "24px", "borderRadius": "50%", "background": "var(--blueSoft)", "color": "var(--blueInk)", "fontSize": "12px", "fontWeight": "700", "display": "flex", "alignItems": "center", "justifyContent": "center"}}>{L_st?.n}</span><span>{L_st?.text}</span></li></React.Fragment>))}
</ol>
</div>
{v?.det?.hasConfirm ? (<><div className="hk-in d3" style={{"background": "#FFFBEB", "color": "#78350F", "border": "1px solid #FDE68A", "borderRadius": "14px", "padding": "12px 14px", "fontSize": "14px", "lineHeight": "1.5"}}><b>{v?.t?.toConfirm}</b>{" "}{v?.det?.confirm}</div></>) : null}
<div className="hk-in d3">
<div style={{"display": "flex", "justifyContent": "space-between", "alignItems": "center", "gap": "8px", "flexWrap": "wrap", "marginBottom": "8px"}}><span style={{"fontSize": "16px", "fontWeight": "700", "color": "var(--ink)"}}>{v?.t?.fromDoc}</span><span style={{"fontSize": "11px", "fontWeight": "700", "color": "#15803D", "background": "#DCFCE7", "borderRadius": "999px", "padding": "3px 9px"}}>{v?.t?.badge}</span></div>
<div style={{"background": "#fff", "color": "#27272A", "border": "1px solid #E4E4E7", "borderRadius": "10px", "padding": "10px 12px", "fontFamily": "ui-monospace, Menlo, Consolas, monospace", "fontSize": "12.5px", "lineHeight": "1.8"}}>
<div style={{"color": "#71717A"}}>{v?.det?.docName}</div>
{(v?.det?.snip || []).map((L_sn, $index) => (<React.Fragment key={$index}><div style={css(L_sn?.rowStyle)}><span>{L_sn?.k}</span><span style={css(L_sn?.vStyle)}>{L_sn?.v}</span></div></React.Fragment>))}
</div>
</div>
<div>
<div style={{"fontSize": "16px", "fontWeight": "700", "color": "var(--ink)", "marginBottom": "8px"}}>{v?.t?.lawSays}</div>
<div style={{"display": "flex", "flexDirection": "column", "gap": "10px"}}>
{(v?.det?.laws || []).map((L_lw, $index) => (<React.Fragment key={$index}>
<div className="hk-in d4" style={{"border": "1px solid var(--line)", "borderRadius": "16px", "padding": "14px 16px"}}>
<div style={{"fontWeight": "700"}}>{L_lw?.act}</div>
<div style={{"fontSize": "13px", "color": "var(--blueInk)", "fontWeight": "600", "marginTop": "2px"}}>{L_lw?.section}</div>
<p style={{"margin": "8px 0 0", "fontSize": "15px", "lineHeight": "1.6", "color": "var(--ink2)"}}>{L_lw?.says}</p>
<div style={{"fontSize": "13px", "fontWeight": "700", "color": "var(--muted)", "marginTop": "12px"}}>{v?.t?.readIt}</div>
<div style={{"display": "flex", "flexDirection": "column", "gap": "6px", "marginTop": "6px"}}>
{(L_lw?.links || []).map((L_lk, $index) => (<React.Fragment key={$index}><a href={L_lk?.url} target="_blank" rel="noopener" style={{"display": "flex", "justifyContent": "space-between", "alignItems": "center", "gap": "8px", "minHeight": "48px", "padding": "8px 12px", "borderRadius": "10px", "background": "var(--soft)", "textDecoration": "none", "fontSize": "14px", "fontWeight": "600", "lineHeight": "1.4", "color": "var(--blueInk)"}}>{L_lk?.label}<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"></path></svg></a></React.Fragment>))}
</div>
</div>
</React.Fragment>))}
</div>
</div>
<div style={{"fontSize": "12px", "color": "var(--muted2)", "lineHeight": "1.5"}}>{v?.t?.engineNote}</div>
</div>
<div style={{"padding": "12px 18px 18px", "borderTop": "1px solid var(--line)"}}><button className="hk-btn" onClick={v?.closeDetail} style={{"font": "inherit", "width": "100%", "minHeight": "52px", "borderRadius": "14px", "border": "none", "background": "#2563EB", "color": "#fff", "fontSize": "16px", "fontWeight": "600", "cursor": "pointer"}}>{v?.t?.gotIt}</button></div>
</div>
</div>
</>) : null}
{v?.askOpen ? (<>
<div className="hk-fade" style={{"position": "fixed", "inset": "0", "zIndex": "30", "background": "rgba(2,6,23,.5)", "display": "flex", "alignItems": "flex-end", "justifyContent": "center"}}>
<div className="hk-sheet" role="dialog" aria-label={v?.t?.ask} style={{"width": "100%", "maxWidth": "620px", "maxHeight": "88vh", "background": "var(--card)", "borderRadius": "24px 24px 0 0", "display": "flex", "flexDirection": "column", "boxSizing": "border-box"}}>
<div style={{"display": "flex", "alignItems": "center", "justifyContent": "space-between", "padding": "14px 16px 10px"}}><span style={{"fontWeight": "700", "fontSize": "17px"}}>{v?.t?.ask}</span><button onClick={v?.closeAsk} aria-label={v?.t?.close} style={{"width": "44px", "height": "44px", "borderRadius": "999px", "border": "none", "background": "var(--soft)", "color": "var(--ink)", "cursor": "pointer", "display": "flex", "alignItems": "center", "justifyContent": "center"}}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"></path></svg></button></div>
<div style={{"overflowY": "auto", "padding": "4px 16px 12px", "display": "flex", "flexDirection": "column", "gap": "12px", "fontSize": "15px", "lineHeight": "1.55", "minHeight": "240px"}}>
{(v?.msgs || []).map((L_m, $index) => (<React.Fragment key={$index}><div className="hk-in" style={css(L_m?.style)}><span style={{"whiteSpace": "pre-line"}}>{L_m?.text}</span>{(L_m?.btns || []).map((L_b, $index) => (<React.Fragment key={$index}><button className="hk-btn" onClick={L_b?.pick} style={css(L_b?.style)}>{L_b?.label}</button></React.Fragment>))}</div></React.Fragment>))}
{v?.typing ? (<><div className="hk-fade" style={{"alignSelf": "flex-start", "background": "var(--soft)", "borderRadius": "16px", "padding": "12px 16px", "display": "flex", "gap": "5px"}}><span className="hk-bob" style={{"width": "7px", "height": "7px", "borderRadius": "50%", "background": "var(--muted2)"}}></span><span className="hk-bob d2" style={{"width": "7px", "height": "7px", "borderRadius": "50%", "background": "var(--muted2)"}}></span><span className="hk-bob d4" style={{"width": "7px", "height": "7px", "borderRadius": "50%", "background": "var(--muted2)"}}></span></div></>) : null}
{v?.showSamples ? (<><div style={{"display": "flex", "flexDirection": "column", "gap": "8px", "marginTop": "4px"}}><span style={{"fontSize": "12px", "color": "var(--muted2)", "fontWeight": "700"}}>{v?.t?.tryOne}</span>{(v?.samples || []).map((L_x, $index) => (<React.Fragment key={$index}><button className="hk-btn hk-in" onClick={L_x?.pick} style={css(L_x?.style)}>{L_x?.text}</button></React.Fragment>))}</div></>) : null}
</div>
<form onSubmit={v?.sendChat} style={{"padding": "10px 14px 16px", "borderTop": "1px solid var(--line)", "margin": "0"}}>
<div style={{"border": "1px solid var(--line2)", "borderRadius": "16px", "padding": "6px 6px 6px 14px", "display": "flex", "alignItems": "center", "gap": "4px"}}>
<input aria-label={v?.t?.ask} value={v?.chatDraft} onChange={v?.typeChat} placeholder={v?.t?.chatPh} style={{"font": "inherit", "flex": "1 1 auto", "minWidth": "0", "border": "none", "outline": "none", "fontSize": "16px", "background": "transparent", "color": "var(--ink)"}} />
<button type="button" aria-label={v?.t?.attach} style={{"width": "42px", "height": "42px", "border": "none", "background": "transparent", "borderRadius": "999px", "color": "var(--muted)", "display": "flex", "alignItems": "center", "justifyContent": "center", "cursor": "pointer"}}><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 11.5l-8.6 8.6a5 5 0 0 1-7.1-7.1l8.6-8.6a3.3 3.3 0 0 1 4.7 4.7l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9"></path></svg></button>
<button type="button" aria-label={v?.t?.speak} style={{"width": "42px", "height": "42px", "border": "none", "background": "transparent", "borderRadius": "999px", "color": "var(--muted)", "display": "flex", "alignItems": "center", "justifyContent": "center", "cursor": "pointer"}}><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3"></path></svg></button>
<button type="submit" aria-label={v?.t?.send} style={{"width": "42px", "height": "42px", "border": "none", "background": "#2563EB", "borderRadius": "999px", "color": "#fff", "display": "flex", "alignItems": "center", "justifyContent": "center", "cursor": "pointer"}}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"></path></svg></button>
</div>
</form>
</div>
</div>
</>) : null}
</div>
    </div>
  );
}
