// Inner markup of the desk scene SVG (from design/app-v6.html). Static, authored by the team.
export const SCENE_SVG = `
<defs><linearGradient id="wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f8ff"/><stop offset=".6" stop-color="#e2ecff"/><stop offset="1" stop-color="#cddcfd"/></linearGradient><linearGradient id="deskF" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2456e0"/><stop offset="1" stop-color="#0f2f95"/></linearGradient><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fb0ff"/><stop offset="1" stop-color="#dbe7ff"/></linearGradient><linearGradient id="suit" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3e6bf0"/><stop offset="1" stop-color="#1a45c4"/></linearGradient>
<radialGradient id="glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#9fc0ff" stop-opacity=".22"/><stop offset="1" stop-color="#9fc0ff" stop-opacity="0"/></radialGradient></defs>
<rect width="900" height="340" fill="url(#wall)"/>
<rect x="0" y="196" width="900" height="60" fill="#c3d5fb" opacity=".55"/><rect x="0" y="194" width="900" height="3" fill="#aac2f7" opacity=".7"/><rect x="690" y="34" width="140" height="92" rx="12" fill="url(#sky)" stroke="#bcd0f7" stroke-width="3"/><circle cx="800" cy="58" r="10" fill="#fff" opacity=".8"/><path d="M690 112 q30 -22 60 -6 q30 -20 80 4 v12 h-140z" fill="#5b84f5" opacity=".55"/>
<line x1="760" y1="34" x2="760" y2="126" stroke="#bcd0f7" stroke-width="3"/><line x1="690" y1="80" x2="830" y2="80" stroke="#bcd0f7" stroke-width="3"/>
<g><circle cx="290" cy="70" r="24" fill="#fff" stroke="#bcd0f7" stroke-width="3"/><circle cx="290" cy="70" r="2.5" fill="#0a1b45"/><line id="hrH" x1="290" y1="70" x2="290" y2="58" stroke="#0a1b45" stroke-width="3" stroke-linecap="round"/><line id="minH" x1="290" y1="70" x2="290" y2="52" stroke="#1f4fd8" stroke-width="2" stroke-linecap="round"/></g>
<rect x="108" y="44" width="144" height="70" rx="12" fill="#fff" stroke="#bcd0f7" stroke-width="3"/>
<text x="180" y="73" text-anchor="middle" font-size="16" font-weight="800" fill="#1f4fd8">Hakku</text>
<text x="180" y="95" text-anchor="middle" font-size="10.5" fill="#4f5f85" data-t="sign">not a government agency</text>
<g id="body">
<path d="M386 300 Q386 196 450 192 Q514 196 514 300 Z" fill="url(#suit)"/>
<path d="M430 196 L450 226 L470 196" fill="#fff"/>
<rect x="432" y="229" width="36" height="15" rx="4" fill="#fff"/>
<text x="450" y="239.5" text-anchor="middle" font-size="8.5" font-weight="800" fill="#1f4fd8">Hakku</text>
</g>
<g id="head">
<rect x="440" y="168" width="20" height="26" fill="#c98b5f"/>
<circle cx="450" cy="134" r="42" fill="#e0a678"/>
<circle class="glowface" cx="480" cy="140" r="34" fill="url(#glow)"/>
<path d="M408 128 Q412 86 452 90 Q490 90 492 128 Q480 108 452 110 Q428 110 408 128Z" fill="#0a1b45"/>
<g id="eyes"><g id="blink"><circle cx="435" cy="136" r="4.5" fill="#0a1b45"/><circle cx="465" cy="136" r="4.5" fill="#0a1b45"/></g></g>
<path id="smile" d="M438 154 Q450 162 462 154" fill="none" stroke="#0a1b45" stroke-width="3" stroke-linecap="round"/>
<ellipse id="mo" cx="450" cy="156" rx="8" ry="6" fill="#0a1b45"/>
</g>
<g class="pp p-listen"><path class="wave" d="M502 122 q10 13 0 26 M514 114 q16 21 0 42" fill="none" stroke="#1f4fd8" stroke-width="3" stroke-linecap="round"/></g>
<g class="pp p-ask"><circle cx="404" cy="86" r="18" fill="#1f4fd8"/><text x="404" y="93" text-anchor="middle" font-size="20" font-weight="800" fill="#fff">?</text></g>
<rect x="0" y="262" width="900" height="78" fill="url(#deskF)"/>
<rect x="0" y="256" width="900" height="10" fill="#143aa8"/><rect x="0" y="256" width="900" height="2" fill="#5b84f5"/><rect x="0" y="300" width="900" height="40" fill="#0d2a8a" opacity=".25"/>
<g><path class="leaf" d="M742 222 q-18 -20 -6 -40 q14 16 6 40z" fill="#5b84f5"/><path class="leaf l2" d="M748 222 q2 -30 22 -38 q4 22 -22 38z" fill="#3e6bf0"/><path class="leaf l3" d="M745 224 q-26 -8 -30 -26 q22 0 30 26z" fill="#8fb0ff"/><path d="M728 222 h36 l-5 34 h-26z" fill="#fff" stroke="#0a1b45" stroke-width="2"/></g>
<!-- mug -->
<g><rect x="292" y="232" width="24" height="24" rx="4" fill="#fff" stroke="#0a1b45" stroke-width="2"/><path d="M316 238 q9 0 9 7 q0 7 -9 7" fill="none" stroke="#0a1b45" stroke-width="2"/>
<path class="steam" d="M298 226 q-4 -7 0 -13 q4 -6 0 -12" fill="none" stroke="#9fb6e6" stroke-width="2.5" stroke-linecap="round"/>
<path class="steam s2" d="M309 226 q-4 -7 0 -13 q4 -6 0 -12" fill="none" stroke="#9fb6e6" stroke-width="2.5" stroke-linecap="round"/></g>
<!-- monitor, turned so the visitor can see it -->
<g id="mon" transform="translate(-14, 0)">
<rect x="590" y="204" width="10" height="46" fill="#8fa6d9"/>
<rect x="568" y="248" width="54" height="8" rx="3" fill="#8fa6d9"/>
<rect x="528" y="110" width="134" height="96" rx="9" fill="#0a1b45"/>
<rect x="534" y="116" width="122" height="78" rx="4" fill="#fff"/>
<rect x="534" y="116" width="122" height="12" rx="4" fill="#1f4fd8"/>
<text x="540" y="125" font-size="7.5" font-weight="800" fill="#fff">Hakku</text>
<circle class="rec" cx="648" cy="122" r="2.6" fill="#ff8a80"/>
<g class="scr s-listen"><g fill="#1f4fd8">
<rect class="bar" x="560" y="146" width="6" height="26" rx="3"/><rect class="bar e2" x="572" y="146" width="6" height="26" rx="3"/><rect class="bar e3" x="584" y="146" width="6" height="26" rx="3"/><rect class="bar e4" x="596" y="146" width="6" height="26" rx="3"/><rect class="bar e2" x="608" y="146" width="6" height="26" rx="3"/><rect class="bar" x="620" y="146" width="6" height="26" rx="3"/></g></g>
<g class="scr s-ask"><text x="542" y="144" font-size="8" font-weight="700" fill="#0a1b45" data-t="askQ">Quick question…</text>
<rect x="542" y="152" width="104" height="16" rx="4" fill="#fff" stroke="#1f4fd8" stroke-width="1.5"/><line class="cursor" x1="548" y1="155" x2="548" y2="165" stroke="#1f4fd8" stroke-width="1.5"/>
<rect x="542" y="174" width="44" height="12" rx="6" fill="#dbe7ff"/><rect x="590" y="174" width="44" height="12" rx="6" fill="#dbe7ff"/></g>
<g class="scr s-law"><rect x="542" y="134" width="106" height="13" rx="6" fill="#eef3ff" stroke="#bcd0f7"/><text x="548" y="143.5" font-size="7" fill="#0a1b45">Akta Kerja 1955</text>
<rect class="hit" x="542" y="152" width="106" height="12" rx="3" fill="#dbe7ff"/><text x="546" y="161" font-size="7" font-weight="800" fill="#1f4fd8">Seksyen 19 · Gaji</text>
<rect x="542" y="168" width="90" height="5" rx="2.5" fill="#e3e9f7"/><rect x="542" y="177" width="74" height="5" rx="2.5" fill="#e3e9f7"/><rect x="542" y="186" width="84" height="4" rx="2" fill="#e3e9f7"/></g>
<g class="scr s-calc"><text x="646" y="145" text-anchor="end" font-size="8" fill="#4f5f85">2 × 2,100.00</text><text x="646" y="157" text-anchor="end" font-size="8" fill="#4f5f85">+ 2,100.00</text>
<line x1="590" y1="162" x2="646" y2="162" stroke="#bcd0f7" stroke-width="1.5"/><text id="calcTxt" x="646" y="180" text-anchor="end" font-size="13" font-weight="800" fill="#1f4fd8">RM 6,300</text></g>
<g class="scr s-write"><text x="542" y="141" font-size="7" font-weight="800" fill="#0a1b45" data-t="writeH">COMPLAINT DRAFT</text>
<rect class="wl l1" x="542" y="147" width="104" height="5" rx="2.5" fill="#1f4fd8"/><rect class="wl l2" x="542" y="156" width="90" height="5" rx="2.5" fill="#8fa6d9"/><rect class="wl l3" x="542" y="165" width="100" height="5" rx="2.5" fill="#8fa6d9"/><rect class="wl l4" x="542" y="174" width="70" height="5" rx="2.5" fill="#8fa6d9"/><rect class="wl l5" x="542" y="183" width="86" height="5" rx="2.5" fill="#8fa6d9"/></g>
<g class="scr s-read"><rect x="556" y="133" width="78" height="57" rx="3" fill="#fff" stroke="#bcd0f7"/><rect x="562" y="140" width="40" height="5" rx="2.5" fill="#1f4fd8"/><rect x="562" y="150" width="64" height="4" rx="2" fill="#dbe7ff"/><rect x="562" y="158" width="56" height="4" rx="2" fill="#dbe7ff"/><rect x="562" y="166" width="62" height="4" rx="2" fill="#dbe7ff"/><rect x="562" y="174" width="44" height="4" rx="2" fill="#dbe7ff"/><rect class="scan" x="556" y="133" width="78" height="3" fill="#1f4fd8" opacity=".55"/></g>
<g class="scr s-confirm"><circle cx="595" cy="152" r="15" fill="#1f4fd8"/><path d="M587 152 l6 6 l11 -12" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
<text x="595" y="183" text-anchor="middle" font-size="8.5" font-weight="800" fill="#0a1b45" data-t="b3">Please check</text></g>
</g>
<!-- keyboard -->
<g id="kb"><rect x="416" y="246" width="80" height="10" rx="3" fill="#fff" stroke="#0a1b45" stroke-width="1.8"/>
<g fill="#bcd0f7"><rect class="key k1" x="422" y="249" width="8" height="4" rx="1"/><rect class="key k2" x="433" y="249" width="8" height="4" rx="1"/><rect class="key k3" x="444" y="249" width="14" height="4" rx="1"/><rect class="key k1" x="461" y="249" width="8" height="4" rx="1"/><rect class="key k2" x="472" y="249" width="8" height="4" rx="1"/><rect class="key k3" x="483" y="249" width="8" height="4" rx="1"/></g></g>
<!-- props on the left of the desk -->
<g class="pp p-law">
<path d="M324 258 L370 250 L416 258 L416 234 L370 226 L324 234Z" fill="#fff" stroke="#0a1b45" stroke-width="2.5"/>
<line x1="370" y1="226" x2="370" y2="250" stroke="#0a1b45" stroke-width="2.5"/>
<path id="page" d="M370 226 L412 234 L412 254 L370 248Z" fill="#dbe7ff" stroke="#0a1b45" stroke-width="2"/>
<rect x="312" y="198" width="116" height="20" rx="10" fill="#fff"/>
<text x="370" y="212" text-anchor="middle" font-size="11" font-weight="700" fill="#1f4fd8">Akta Kerja 1955</text>
</g>
<g class="pp p-calc">
<rect x="350" y="212" width="58" height="46" rx="7" fill="#0a1b45"/>
<rect x="356" y="218" width="46" height="12" rx="3" fill="#dbe7ff"/>
<text class="calcnum" x="398" y="227.5" text-anchor="end" font-size="8" font-weight="800" fill="#0a1b45">4200</text>
<g fill="#6d93ff"><rect x="358" y="235" width="9" height="6" rx="1"/><rect x="372" y="235" width="9" height="6" rx="1"/><rect x="386" y="235" width="9" height="6" rx="1"/><rect x="358" y="245" width="9" height="6" rx="1"/><rect x="372" y="245" width="9" height="6" rx="1"/><rect x="386" y="245" width="9" height="6" rx="1"/></g>
</g>
<g class="pp p-read"><g transform="rotate(-7 524 204)"><rect x="500" y="170" width="48" height="64" rx="3" fill="#fff" stroke="#0a1b45" stroke-width="2"/><rect x="506" y="178" width="26" height="4" rx="2" fill="#1f4fd8"/><rect x="506" y="188" width="36" height="3" rx="1.5" fill="#bcd0f7"/><rect x="506" y="195" width="30" height="3" rx="1.5" fill="#bcd0f7"/><rect x="506" y="202" width="34" height="3" rx="1.5" fill="#bcd0f7"/><rect x="506" y="214" width="22" height="6" rx="2" fill="#dbe7ff"/></g></g>
<!-- arms on top -->
<g id="armL" class="arm"><path d="M410 205 Q380 232 410 262" fill="none" stroke="#1f4fd8" stroke-width="20" stroke-linecap="round"/><circle class="hand" cx="410" cy="264" r="10" fill="#e0a678"/></g>
<g id="armR" class="arm"><path d="M490 205 Q520 232 490 262" fill="none" stroke="#1f4fd8" stroke-width="20" stroke-linecap="round"/><circle class="hand" cx="490" cy="264" r="10" fill="#e0a678"/></g>
`;
