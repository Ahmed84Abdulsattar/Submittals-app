/**
 * Inline CSS of the stakeholder walkthrough (build-walkthrough.mjs). Innovo colours from packages/ui/src/tokens.css:
 * slate #122023, ink #0d2a33, aqua #9ef3ee, page #e6f4f7, primary #17708e, steel #6f8695.
 */
export const CSS = String.raw`
*{box-sizing:border-box}
html,body{margin:0;height:100%}
body{font-family:'Poppins',Calibri,'Segoe UI',system-ui,-apple-system,'Helvetica Neue',Arial,sans-serif;color:#0d2a33;
  background:#e6f4f7 radial-gradient(1200px 600px at 70% -10%,#9ef3ee55,transparent 60%);display:flex;flex-direction:column;overflow:hidden}
button{font:inherit;color:inherit}
:focus-visible{outline:2px solid #122023;outline-offset:2px}
.top{flex:none;display:flex;align-items:center;gap:16px;padding:10px 20px;background:#122023;color:#fff;border-bottom:3px solid #9ef3ee}
.top svg{height:22px;width:auto;flex:none}
.top h1{margin:0;font-size:15px;font-weight:500;letter-spacing:.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.top h1 span{color:#9ef3ee}
.top .tag{margin-inline-start:auto;flex:none;font-size:12px;font-weight:500;padding:4px 10px;border-radius:999px;background:#9ef3ee;color:#122023}
.top .count{flex:none;font-size:13px;font-variant-numeric:tabular-nums;color:#ffffffcc;min-width:56px;text-align:end}
.top :focus-visible,.steps :focus-visible{outline-color:#9ef3ee}
.menu{display:none;flex:none;background:transparent;border:1px solid #ffffff55;border-radius:10px;padding:6px 10px;color:#fff;cursor:pointer}
.layout{flex:1;min-height:0;display:flex}
.steps{flex:none;width:248px;overflow:auto;background:#122023;color:#fff;padding:12px 10px 24px}
.steps h2{margin:16px 10px 6px;font-size:11px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:#9ef3eecc}
.steps ol{list-style:none;margin:0;padding:0}
.steps button{display:flex;gap:10px;align-items:baseline;width:100%;text-align:start;background:transparent;border:0;border-radius:10px;
  padding:7px 10px;font-size:13px;color:#ffffffd9;cursor:pointer}
.steps button:hover{background:#ffffff12;color:#fff}
.steps button[aria-current=step]{background:#9ef3ee26;color:#fff;box-shadow:inset 3px 0 0 #9ef3ee}
.steps .n{flex:none;min-width:20px;font-variant-numeric:tabular-nums;color:#9ef3ee;font-weight:600;font-size:12px}
.steps .intro-link{margin-bottom:4px}
.main-col{flex:1;min-width:0;display:flex;flex-direction:column;padding:16px 20px 14px;gap:12px}
.stage{flex:1;min-height:0;display:flex;flex-direction:column}
.panel .text[hidden]+.nav{margin-inline-start:auto}
.view{flex:1;min-height:0;display:flex;align-items:center;justify-content:center}
.shot{position:relative;border-radius:12px;overflow:hidden;background:#fff;box-shadow:0 1px 2px #12202326,0 12px 32px #12202333}
.shot img{display:block;width:100%;height:100%}
.hotspot{position:absolute;border:0;padding:0;margin:0;background:transparent;border-radius:10px;cursor:pointer;
  box-shadow:0 0 0 3px #9ef3ee,0 0 0 5px #122023;animation:pulse 1.6s ease-out infinite}
.hotspot::after{content:attr(data-hint);position:absolute;inset-block-start:calc(100% + 8px);inset-inline-start:50%;transform:translateX(-50%);
  white-space:nowrap;background:#122023;color:#fff;font-size:12px;font-weight:500;padding:4px 10px;border-radius:999px;pointer-events:none}
.hotspot.up::after{inset-block-start:auto;inset-block-end:calc(100% + 8px)}
.hotspot:hover{background:#9ef3ee33}
.hotspot:focus-visible{outline:3px solid #17708e;outline-offset:6px}
@keyframes pulse{0%{box-shadow:0 0 0 3px #9ef3ee,0 0 0 5px #122023,0 0 0 5px #9ef3eeaa}
  70%{box-shadow:0 0 0 3px #9ef3ee,0 0 0 5px #122023,0 0 0 18px #9ef3ee00}100%{box-shadow:0 0 0 3px #9ef3ee,0 0 0 5px #122023,0 0 0 18px #9ef3ee00}}
@media (prefers-reduced-motion:reduce){.hotspot{animation:none}}
.panel{flex:none;display:flex;align-items:center;gap:16px;background:#ffffffd9;border:1px solid #1220231a;border-radius:14px;padding:12px 16px}
.panel .text{flex:1;min-width:0}
.panel .eyebrow{margin:0;font-size:11px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:#17708e}
.panel h3{margin:2px 0 2px;font-size:17px;font-weight:600}
.panel p.caption{margin:0;font-size:14px;line-height:1.5;color:#0d2a33d9}
.nav{flex:none;display:flex;gap:8px}
.btn{border:1px solid #6f8695;background:#fff;border-radius:12px;padding:9px 16px;font-size:14px;font-weight:500;cursor:pointer;min-height:40px}
.btn:hover{background:#f4f6f6}
.btn.primary{background:#122023;border-color:#122023;color:#fff}
.btn.primary:hover{color:#9ef3ee}
.btn[disabled]{opacity:.4;cursor:default}
.intro{flex:1;min-height:0;overflow:auto;display:flex;align-items:center;justify-content:center;padding:8px}
.intro .card{max-width:720px;background:#fff;border-radius:20px;padding:32px 36px;box-shadow:0 12px 32px #12202326;position:relative;overflow:hidden}
.intro .card::before{content:'';position:absolute;inset-block-start:-120px;inset-inline-end:-120px;width:320px;height:320px;border-radius:50%;
  background:repeating-radial-gradient(circle,transparent 0 15px,#9ef3ee66 15px 16px);pointer-events:none}
.intro h2{margin:0 0 8px;font-size:26px;font-weight:600;position:relative}
.intro p,.intro li{font-size:15px;line-height:1.6;color:#0d2a33e0;position:relative}
.intro .note{background:#9ef3ee40;border-inline-start:4px solid #17708e;padding:10px 14px;border-radius:8px;font-weight:500}
.intro ul{padding-inline-start:20px}
.intro kbd{font:600 12px/1 inherit;border:1px solid #6f8695;border-bottom-width:2px;border-radius:6px;padding:2px 6px;background:#f4f6f6}
.intro .start{margin-top:12px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
[hidden]{display:none!important}
@media (max-width:900px){
  .menu{display:inline-block}
  .steps{position:fixed;z-index:5;inset-block:52px 0;inset-inline-start:0;transform:translateX(-105%);visibility:hidden;transition:transform .2s,visibility .2s}
  body.open .steps{transform:none;visibility:visible;box-shadow:8px 0 24px #12202355}
  .top .tag{display:none}
  .top h1{font-size:13px}
  .main-col{padding:10px;gap:10px}
  .stage,.view{flex:none}
  .panel{flex-direction:column;align-items:stretch}
  .nav .btn{flex:1}
  body{overflow:auto}
  .layout{min-height:auto}
  .intro .card{padding:22px 20px}
  .hotspot::after{display:none}
}
`;
