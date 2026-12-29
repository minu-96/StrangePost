// 낯선 우체국: 기획할 때 숫자를 맞춘 코드. 게임의 규칙은 기획서를 보고 새로 짜고, 이 파일은 견주는 데만 쓴다.
//   node postsim.js 4000                     기획서 RISK-03의 표
//   const G=require("./postsim.js")          G.newGame(씨앗), G.startDay(s), G.send(s, 구멍, 도구) → ok place wet break loose stuck
// 이름: 편지 {to 받는 곳, from 보낸 곳, handle 다루는 표시, back 돌리는 표시}, s.twist 돌리는 표시의 뜻(back 돌려보냄, across 건너보냄)
//       s.run 이어 맞힘, s.lit 켜진 글자와 날. 무작위 방법은 게임과 달라도 된다. 견줄 때는 s.days[날]에 같은 편지를 넣는다.
"use strict";
// ---- 규칙
const D={ version:1,
  places:["sea","mount","wood","town"], joined:{isle:["mount","sea"],cabin:["wood","town"]},
  across:{sea:"mount",mount:"sea",wood:"town",town:"wood",isle:"cabin",cabin:"isle"},
  handles:["wet","break","loose"], tool:{wet:"oil",break:"pad",loose:"string"},
  words:["sea","mount","wood","town","wet","break","loose","turn"], shapes:16,
  days:[ // 받는 곳 / 표시. x,y: 그날 처음 나오는 곳 둘, *: 배운 곳 아무 데나, c1,c2: 포갠 곳 둘
    ["sea","mount","mount","sea","mount"],
    ["mount","x","y","x","sea","y","mount","x"],
    ["*","* wet","* wet","*","* break","* break","* wet","*","* break"],
    ["* loose","*","* loose","* wet","* break","* loose","* wet","*","* break"],
    ["*","* turn","* wet","* turn","*","* break","* turn","* loose","* turn wet","*"],
    ["c1","* loose","c2","* turn","c1 wet","* break","c2","* turn loose","c1","c2 break"] ],
  chutes:[["sea","mount"],["sea","mount","wood","town"],["sea","mount","wood","town"],["sea","mount","wood","town"],["sea","mount","wood","town"],["sea","mount","wood","town","isle","cabin"]],
  tools:[[],[],["oil","pad"],["oil","pad","string"],["oil","pad","string"],["oil","pad","string"]],
  lit:2, // 이어서 이만큼 한 번에 맞히면 벽의 편지에 켜짐
  vows:{clean:[1,2,0],closed:[2,3,1],streak:[6,5,8]} /* 4, 5, 6일째 */ };
function rng(seed){ let a=seed>>>0; return ()=>{ a=(a+0x6D2B79F5)|0; let t=a; t=Math.imul(t^(t>>>15),t|1); t^=t+Math.imul(t^(t>>>7),t|61); return ((t^(t>>>14))>>>0)/4294967296; }; }
function shuffle(R,a){ a=a.slice(); for(let i=a.length-1;i>0;i--){ const j=Math.floor(R()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; } return a; }
function newGame(seed){ const R=rng(seed); const shape={}; const sh=shuffle(R,[...Array(D.shapes).keys()]); D.words.forEach((w,i)=>shape[w]=sh[i]);
  const xy=shuffle(R,["wood","town"]), cc=shuffle(R,["isle","cabin"]); const days=D.days.map((day,di)=>{ let prev=null,prev2=null; const bag=[]; return day.map(t=>{ let [p,...m]=t.split(" ");
      if(p==="x") p=xy[0]; if(p==="y") p=xy[1]; if(p==="c1") p=cc[0]; if(p==="c2") p=cc[1];
      if(p==="*"){ if(!bag.length) bag.push(...shuffle(R,D.places)); let i=bag.findIndex(q=>q!==prev); if(i<0) i=0; p=bag.splice(i,1)[0]; }
      const back=m.includes("turn"), handle=m.find(x=>x!=="turn")||null; let from=null; if(di>=1){ const c=D.places.filter(q=>q!==p&&!(D.joined[p]||[]).includes(q)&&!(back&&q===D.across[p])); from=c[Math.floor(R()*c.length)]; }
      prev=p; return {to:p,from,handle,back,tried:[],returns:0}; }); });
  return {seed,version:D.version,shape,twist:R()<.5?"back":"across",days,sender:cc[Math.floor(R()*2)],reply:D.handles[Math.floor(R()*3)],day:0,pile:null,run:{},lit:{sea:0},log:[],done:false}; }
function startDay(s){ s.pile=s.days[s.day].map(x=>x); s.today={returns:0,first:0,streak:0,best:0,opened:0}; }
const target=(s,l)=>!l.back?l.to:s.twist==="back"?l.from:D.across[l.to]; const wordsOf=(s,l)=>{ const w=[]; const t=l.back&&s.twist==="back"?l.from:l.to; w.push(...(D.joined[t]||[t])); if(l.handle) w.push(l.handle); if(l.back) w.push("turn"); return w; };
function send(s,place,tool){ const l=s.pile[0]; let r="ok"; if(place!==target(s,l)) r="place"; else if((l.handle?D.tool[l.handle]:null)!==(tool||null)) r=l.handle?l.handle:"stuck";
  s.pile.shift(); if(r==="ok"){ const clean=l.returns===0; if(clean){ s.today.first++; s.today.streak++; s.today.best=Math.max(s.today.best,s.today.streak); }
      if(clean) for(const w of wordsOf(s,l)){ s.run[w]=(s.run[w]||0)+1; if(s.run[w]>=D.lit&&!(w in s.lit)) s.lit[w]=s.day+1; } }
  else { l.returns++; l.tried.push({place,tool,r}); s.today.returns++; s.today.streak=0; const bad=r==="place"?wordsOf(s,l).filter(w=>!D.handles.includes(w)):r==="stuck"?[]:[l.handle]; for(const w of bad) s.run[w]=0; s.pile.push(l); }
  return r; }
const G={D,rng,shuffle,newGame,startDay,send,target,wordsOf};

// ---- 배우는 사람을 흉내 내 되돌아오는 편지를 셈.
// '지워 나감', '다 눌러 봄', '찍기'는 고르는 방법이 분명해 다른 코드로 짜도 같은 값이 나와야 한다.
// 나머지의 잊는 빠르기(hold, grow)와 알아볼 확률(see, think, join)은 정한 값이다. 사람을 잰 것이 아니다.
const KIND={ // hold: 처음 외운 것이 남는 길이(통), grow: 다시 맞힐 때마다 몇 배, see: 작은 표시를 알아볼 확률(다루는 표시, 돌려보냄), book: 잊었을 때 공책을 볼 확률, think: 모순에서 바로 짐작할 확률
  "꼼꼼":{hold:14,grow:2.4,see:[.98,.9],book:.9,think:.7,join:.85}, "보통":{hold:7,grow:2,see:[.9,.6],book:.7,think:.35,join:.55}, "잘 잊음":{hold:3.5,grow:1.6,see:[.85,.5],book:.5,think:.25,join:.4},
  "큰 글자만 봄":{hold:7,grow:2,see:[.35,.1],book:.6,think:.05,join:.4}, "지워 나감":{logic:true}, "찍기":{guess:true}, "다 눌러 봄":{press:true}, "두 번째 판":{hold:7,grow:2,see:[1,1],book:.7,think:1,join:.95,knows:true} };
function play(seed,kind,opt={}){ const K=KIND[kind],s=G.newGame(seed),R=G.rng(seed*7+13); const hints=opt.hints!==false;
  const mem={sea:{S:99,last:0}}; let n=0,time=0; const no={}; const idea={back:!!K.knows}; const seen={back:!!K.knows,handle:!!K.knows}; const wrongBack={n:0}, wrongJoin={n:0}; let joinIdea=null; const stat={days:[],hint:{},concept:{},opened:0};
  const con=(c)=>stat.concept[c]||(stat.concept[c]={met:null,got:null,wrong:0,hint:0,later:null,laterAll:[]});
  const keep=(w)=>{ const m=mem[w]; if(!m) mem[w]={S:K.hold,last:n}; else { m.S*=K.grow; m.last=n; } };
  const recall=(w)=>{ const m=mem[w]; return !!m&&R()<Math.exp(-(n-m.last)/m.S); };
  for(s.day=0;s.day<D.days.length;s.day++){ G.startDay(s); const t0=time; let opened=0,sent=0; const vow=opt.vow; 
    while(s.pile.length){ const l=s.pile[0]; n++; let t=3.2; const chutes=D.chutes[s.day],tools=D.tools[s.day]; let place,tool=null;
      const T=G.target(s,l), joined=D.joined[T]; const cs=joined?["join"]:[T]; if(l.handle) cs.push(l.handle); if(l.back) cs.push("turn"); for(const c of cs) if(con(c).met==null) con(c).met=time;
      if(K.guess){ place=chutes[Math.floor(R()*chutes.length)]; tool=tools.length&&R()<.5?tools[Math.floor(R()*tools.length)]:null; t=2; }
      else if(K.press){ const tr=l.tried.filter(x=>x.r==="place").map(x=>x.place),ok=l.tried.find(x=>x.r!=="place"); const c=chutes.filter(p=>!tr.includes(p)); place=ok?ok.place:c[Math.floor(R()*c.length)]; tool=ok&&l.handle?D.tool[l.handle]:null; t=2; }
      else if(K.logic){ // 잊지 않고, 아닌 것을 지워 나감
        const L=stat.L||(stat.L={place:{},tool:{},twist:null,not:{},met:false,no:[]}); L.place.sea="sea"; const tried=l.tried.filter(x=>x.r==="place").map(x=>x.place), ok=l.tried.find(x=>x.r!=="place"); t=3;
        const known=(g)=>D.joined[g]?g:L.place[g]; const any=(g)=>{ const used=Object.values(L.place); const c=chutes.filter(p=>D.places.includes(p)&&!used.includes(p)&&!(L.not[g]||[]).includes(p)); return c[Math.floor(R()*c.length)]; };
        if(ok) place=ok.place; else if(!l.back) place=known(l.to)||any(l.to); else { const by={back:known(l.from),across:D.across[known(l.to)]}; if(L.twist) place=by[L.twist]; else if(!L.met) place=known(l.to); else { const c=["back","across"].filter(w=>!L.no.includes(w)); L.guess=c[Math.floor(R()*c.length)]; place=by[L.guess]; } }
        if(l.handle){ const d=l.tried.find(x=>x.r===l.handle); if(d) L.tool[l.handle]=D.tool[l.handle]; tool=L.tool[l.handle]; if(!tool){ const c=tools.filter(x=>!Object.values(L.tool).includes(x)); tool=c[Math.floor(R()*c.length)]; } } }
      else { // 돌려보냄을 아는가
        const useBack=l.back&&seen.back&&idea.back; let g=useBack?T:l.to; const tried=l.tried.filter(x=>x.r==="place").map(x=>x.place); const okPlace=l.tried.find(x=>x.r!=="place");
        const look=(w)=>{ if(recall(w)) return w; t+=1.5; if(mem[w]&&!(opt.vow==="closed")&&(s.day>=1)&&R()<K.book){ opened++; t+=3.5; return w; } return null; };
        if(okPlace) place=okPlace.place;
        else if(D.joined[g]){ if(joinIdea===null) joinIdea=R()<K.join; if(joinIdea&&!tried.includes(g)){ const a=D.joined[g].map(look); place=a.every(Boolean)||R()<.6?g:null; } }
        else place=look(g)||null;
        if(!place||tried.includes(place)){ t+=3; const known=Object.keys(mem).filter(w=>D.places.includes(w)); let c=chutes.filter(p=>!tried.includes(p)&&!(no[g]&&no[g].has(p)));
          if(!mem[g]&&!l.back) c=c.filter(p=>!known.includes(p)||p===g).length?c.filter(p=>!known.includes(p)||p===g):c; if(!c.length) c=chutes.filter(p=>!tried.includes(p)); if(!c.length) c=chutes; place=c[Math.floor(R()*c.length)]; }
        if(l.handle&&tools.length){ const dmg=l.tried.find(x=>x.r===l.handle); if(dmg){ tool=D.tool[l.handle]; t+=2; } else if(seen.handle||R()<K.see[0]){ seen.handle=true; t+=1.5; if(mem[l.handle]&&look(l.handle)) tool=D.tool[l.handle]; else { const c=tools.filter(x=>!Object.keys(mem).some(w=>D.tool[w]===x&&w!==l.handle)); tool=R()<.5&&c.length?c[Math.floor(R()*c.length)]:null; } } }
      }
      const back=l.back,first=l.returns===0; const r=G.send(s,place,tool); time+=t; sent++;
      if(K.logic&&r!=="place"){ const L=stat.L; if(!l.back&&!joined) L.place[l.to]=l.to; if(l.back) L.twist=s.twist; if(l.handle) L.tool[l.handle]=D.tool[l.handle]; }
      if(K.logic&&r==="place"){ const L=stat.L; if(l.back){ if(L.met&&L.guess) L.no.push(L.guess); L.met=true; } else { (L.not[l.to]=L.not[l.to]||[]).push(place); const left=chutes.filter(q=>!Object.values(L.place).includes(q)&&!L.not[l.to].includes(q)); if(left.length===1) L.place[l.to]=left[0]; } }
      if(r==="ok"){ time+=.8; for(const c of cs){ const k=con(c); if(k.got==null) k.got=time; else if(s.day>=4||true) k.laterAll.push(first?1:0); } if(!K.guess&&!K.press&&!K.logic){ const w=G.wordsOf(s,l); for(const x of w) if(x!=="turn") keep(x); if(back&&(seen.back||R()<K.see[1])){ seen.back=true; if(R()<.35+K.think*.6) idea.back=true; } if(joined) joinIdea=true; } }
      else { time+=2.2; for(const c of cs) if(r==="place"?(c===T||c==="join"||c==="turn"):c===r) con(c).wrong++;
        if(!K.guess&&!K.press&&!K.logic){ if(r==="place"){ if(l.back&&!idea.back){ wrongBack.n++; if(R()<K.see[1]) seen.back=true; if(seen.back&&R()<K.think) idea.back=true;
              if(hints){ if(wrongBack.n>=2&&!seen.back){ seen.back=true; stat.hint.back1=1; con("turn").hint=1; } if(wrongBack.n>=3&&R()<.5){ idea.back=true; stat.hint.back2=1; con("turn").hint=2; } if(wrongBack.n>=4){ idea.back=true; stat.hint.back3=1; con("turn").hint=3; } } }
            else if(joined){ wrongJoin.n++; if(hints&&wrongJoin.n>=2){ joinIdea=true; stat.hint.join=1; con("join").hint=1; } } else if(!l.back){ (no[l.to]=no[l.to]||new Set()).add(place); } }
          else seen.handle=true; } }
      if(sent>400) break; }
    s.today.opened=opened; stat.opened+=opened; stat.days.push({letters:s.days[s.day].length,returns:s.today.returns,first:s.today.first,best:s.today.best,opened,time:time-t0}); time+=14; } // 아침과 저녁
  // 벽의 편지: 공책 없이 여덟 글자
  stat.read=D.words.filter(w=>(K.guess||K.press)?R()<1/8:K.logic?true:w==="turn"?idea.back:recall(w)).length; stat.reply=(K.guess||K.press)?R()<1/24:K.logic||(D.joined[s.sender].every(recall)&&recall(s.reply)); time+=60; stat.time=time; stat.lit=s.lit; stat.s=s; return stat; }
module.exports={...G,KIND,play};
if(require.main===module){ const N=+process.argv[2]||500,avg=a=>a.reduce((x,y)=>x+y,0)/a.length,f=x=>x.toFixed(1),pc=x=>Math.round(x*100)+"%";
  for(const k of Object.keys(KIND)){ const g=[...Array(N)].map((_,i)=>play(i+1,k)); console.log("\n## "+k,"시간",f(avg(g.map(x=>x.time))/60)+"분","공책",f(avg(g.map(x=>x.opened))),"읽은 글자",f(avg(g.map(x=>x.read))),"답장 한 번에",pc(avg(g.map(x=>+x.reply))),"켜진 글자",f(avg(g.map(x=>Object.keys(x.lit).length))),"힌트",JSON.stringify(Object.fromEntries(["back1","back2","back3","join"].map(h=>[h,pc(avg(g.map(x=>+!!x.hint[h])))]))));
    console.log(" 되돌아옴/날",[0,1,2,3,4,5].map(d=>f(avg(g.map(x=>x.days[d].returns)))).join(" "),"| 시간/날",[0,1,2,3,4,5].map(d=>Math.round(avg(g.map(x=>x.days[d].time)))).join(" "));
    console.log(" 배울 것마다 틀림",Object.keys(g[0].concept).map(c=>c+" "+f(avg(g.map(x=>x.concept[c]?x.concept[c].wrong:0)))+"/다시 "+pc(avg(g.flatMap(x=>x.concept[c]?x.concept[c].laterAll:[])))).join(", "));
    const V=D.vows,days=[3,4,5]; const c=[...Array(N)].map((_,i)=>play(i+1,k,{vow:"closed"}));
    console.log(" 약속 지킴: 되돌아옴",days.map((d,i)=>`${V.clean[i]}통까지 `+pc(avg(g.map(x=>+(x.days[d].returns<=V.clean[i]))))).join(" / "),"| 공책 덮고",days.map((d,i)=>`${V.closed[i]}통까지 `+pc(avg(c.map(x=>+(x.days[d].returns<=V.closed[i]))))).join(" / "),"| 이어서",days.map((d,i)=>`${V.streak[i]}통 `+pc(avg(g.map(x=>+(x.days[d].best>=V.streak[i]))))).join(" / "));
    console.log(" 글자 켜진 날(가운데)",D.words.map(w=>{ const a=g.map(x=>x.lit[w]==null?9:x.lit[w]).sort((p,q)=>p-q); return w+" "+a[N>>1]+"("+pc(a.filter(v=>v<9).length/N)+")"; }).join(" ")); } }
