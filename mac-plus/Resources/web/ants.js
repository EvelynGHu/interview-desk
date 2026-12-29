// 偷取一枚标点. Ranges are paint-only. Never split a text node, move the
// selection or attach an attribute to anything inside the editor.
(()=>{
  'use strict';
  const {TAU,rnd,ease,clamp,still}=deskSeason.kit;
  const marks=window.CSS?.highlights&&window.Highlight?new Highlight():null;
  if(marks)marks.priority=16;
  const key='ants-carry';
  function borrow(range){
    if(!marks||!range||still.matches)return;
    marks.add(range);CSS.highlights.set(key,marks);
  }
  function restore(range){
    if(!marks||!range)return;
    marks.delete(range);if(!marks.size)CSS.highlights.delete(key);
  }
  function ant(g,x,y,a,k,t,colour){
    g.save();g.translate(x,y);g.rotate(a);g.scale(k,k);
    g.lineCap='round';g.strokeStyle=colour.foot;g.lineWidth=.88;
    g.beginPath();
    for(const side of [-1,1]){
      for(let i=-1;i<=1;i++){
        const gait=t+i*Math.PI+(side===1?Math.PI:0),push=Math.cos(gait),lift=Math.max(0,Math.sin(gait));
        g.moveTo(i*1.15,0);g.lineTo(i*2.8+push*.65,side*2.6);
        g.lineTo(i*4.6+push*1.6,side*(4.6-lift*1.5));
      }
      g.moveTo(4,side*.85);
      g.quadraticCurveTo(5.6,side*3.6,7.3+Math.cos(t*.5)*.8,side*3.5);
    }
    g.stroke();
    for(const [x,rx,ry] of [[-4.3,3,2.12],[-.2,1.92,1.52],[3.3,2.08,1.9]]){
      g.fillStyle=colour.body;g.beginPath();g.ellipse(x,0,rx,ry,0,0,TAU);g.fill();
    }
    g.restore();
  }
  function ants(s){
    const page=s.host.querySelector('.lib-body');
    let prize=null,state='wait',age=0,delay=rnd(.3,2),length=0,origin=0,direction=1,travel=0,grab=null;
    let crew=[],lead=null,palette,finished=false,span=0;
    // Bound layout reads on a long interview. If the visible lines contain
    // no punctuation, play with a loose punctuation mark in the margin.
    function find(){
      if(!page||!marks||!page.isConnected||still.matches)return;
      const view=s.canvas.getBoundingClientRect(),box=page.getBoundingClientRect();
      const mid=Math.max(4,Math.min(view.bottom,box.bottom)-view.top);
      const walker=document.createTreeWalker(page,NodeFilter.SHOW_TEXT);
      const h=Math.max(12,parseFloat(getComputedStyle(page).lineHeight)||28);
      const approx=clamp(Math.floor((view.top-box.top)/h),0,12000);
      let seen=0,probes=0,node,found=null;
      while((node=walker.nextNode())&&seen<approx+90&&probes<42){
        if(++seen<approx*.15||!node.length||node.parentElement.closest('[contenteditable=false],button,rt,[hidden]'))continue;
        const runs=node.data.matchAll(/[。！？，、；：…!?]/g);
        for(const match of runs){
          if(++probes>42)break;
          const range=document.createRange();
          range.setStart(node,match.index);range.setEnd(node,match.index+1);
          const r=range.getBoundingClientRect(),x=r.left-view.left+r.width/2,y=r.top-view.top+r.height/2;
          if(r.width<=1||x<16||x>s.w-20||y<18||y>mid-20||y>s.h-25)continue;
          const score=Math.abs(y-s.h*.62)*.38+Math.abs(Math.min(x,s.w-x)-Math.min(121,s.w*.4))+rnd(36);
          if(!found||score<found.score)found={range,x,y,w:r.width,ch:match[0],score};
        }
      }
      if(!found)return;
      const cs=getComputedStyle(found.range.startContainer.parentElement);
      found.font=cs.fontStyle+' '+cs.fontWeight+' '+cs.fontSize+' '+cs.fontFamily;
      found.colour=cs.color;
      return found;
    }
    function done(completed=false){
      restore(prize?.range);
      state='wait';age=0;prize=null;lead=null;grab=null;crew=[];
      finished=completed;delay=rnd(17,28);
    }
    function start(){
      prize=find()||{x:s.w*.65,y:s.h-24,w:17,font:'18px serif',ch:'。',colour:palette.body};
      origin=prize.x<s.w*.5?-12:s.w+12;
      direction=origin<0?1:-1;
      length=Math.abs(prize.x-origin);
      travel=clamp(.8+length/105,1.3,4);
      finished=false;
      // Just one file of ants. The middle pair carry the mark between them.
      const n=s.w<146?3:4,gap=clamp((s.w-20)/(n+1),12,22);
      span=(n-1)*gap/2;
      crew=Array.from({length:n},(_,i)=>({
        x:origin-direction*i*gap,y:prize.y+12,k:clamp(gap/23,.57,.86)*rnd(.91,1.04),
        offset:span-i*gap,phase:i*2.32,a:0
      }));
      lead={x:prize.x,y:prize.y,r:0};
      state='march';age=0;
    }
    function runAway(fright){
      if(!prize||state==='wait'||state==='scatter')return;
      state='scatter';age=0;grab={...lead};
      for(const m of crew){
        m.dx=-direction*rnd(82,107);
        m.dy=(m.offset/span)*rnd(55,98);
        m.a=Math.atan2(m.dy,m.dx);
      }
      if(!fright)restore(prize.range);
    }
    function retreat(){
      runAway(false);
      restore(prize?.range);
    }
    function point(x,y){
      if(crew.some(m=>Math.hypot(x-m.x,y-m.y)<27))runAway(true);
    }
    function step(dt){
      age+=dt;
      if(s.leaving||s.busy){
        if(!prize)return false;
        if(state!=='scatter')retreat();
      }
      if(state==='wait'){if(age>=delay)start();else return false}
      if(prize.range&&(!prize.range.startContainer.isConnected||prize.range.toString()!==prize.ch)){done();return}
      if(state==='march'&&age>=travel+.68){
        state='lift';age=0;borrow(prize.range);
      }else if(state==='lift'&&age>.55){state='carry';age=0}
      else if(state==='carry'&&age>4.1)runAway(true);
      if(state==='scatter'){
        const u=clamp(age/.94),a=ease(u);
        lead.x=grab.x+(prize.x-grab.x)*a;lead.y=grab.y+(prize.y-grab.y)*a-Math.abs(Math.sin(u*Math.PI*2.3))*(1-u)*13;
        lead.r=(grab.r+TAU*direction)*(1-a);
        if(u>=1)restore(prize.range);
        for(const m of crew){m.x+=m.dx*dt;m.y+=m.dy*dt}
        if(age>=1.46)done(true);
        return;
      }
      const hold=state==='lift'?ease(age/.55):state==='carry'?1:0;
      const haul=state==='carry'?ease(age/4.1):0;
      // Approach along the line gap. Pause under the mark, lift it and
      // turn around before the long walk home. The load bobs with each step.
      const u=state==='march'?clamp(age/travel):1,progress=u*(2-u);
      const lift=hold*(2+Math.sin(s.t*8)*.7)+Math.sin(hold*Math.PI)*3;
      lead.x=prize.x-direction*haul*clamp(length-25,4,130);
      lead.y=prize.y-lift+haul*3;
      lead.r=hold*(Math.sin(s.t*3.7)*.12-direction*.15);
      const centre=clamp(lead.x,span+9,s.w-span-9);
      for(const m of crew){
        const from=origin+direction*(m.offset-span);
        const to=centre+direction*m.offset;
        m.x=from+(to-from)*progress+Math.sin(s.t*3+m.phase)*1.1;
        m.y=lead.y+12+Math.sin(s.t*4.7+m.phase)*.65+(1-progress)*Math.sin(u*7+m.phase)*3.2;
        m.a=(direction<0?Math.PI:0)+Math.PI*hold+.1*Math.sin(s.t*4+m.phase);
      }
    }
    return {
      size(){done();delay=rnd(.35,1.3)},
      paint(v){const c=window.deskCut.palette(v);palette={body:c.deep(.46,2.4),foot:c.deep(.4,2.6)}},
      begin(){
        start();borrow(prize.range);state='carry';age=1.1;step(0);
      },
      readyToMove:()=>finished&&!still.matches,
      point,stir:point,step,leave:retreat,work:retreat,dispose:done,
      rest(on){
        if(!on)return;
        done();s.canvas.getContext('2d').clearRect(0,0,s.w,s.h);
      },
      draw(g){
        if(!prize)return;
        g.save();
        const scatter=state==='scatter';
        if(scatter)g.globalAlpha=1-ease((age-.55)/.9);
        for(const m of crew)ant(g,m.x,m.y,m.a,m.k,s.t*(scatter?30:17)+m.phase,palette);
        if(!prize.range||state!=='march'&&(!scatter||age<.94)&&marks?.has(prize.range)){
          g.save();g.translate(lead.x,lead.y);g.rotate(lead.r);g.textAlign='center';g.textBaseline='middle';
          g.font=prize.font;g.fillStyle=prize.colour;g.fillText(prize.ch,0,0);g.restore();
        }
        g.restore();
      },
      test:{state:()=>({state,x:crew[0]?.x,y:crew[0]?.y,count:crew.length,borrowed:!!prize?.range&&marks?.has(prize.range)})}
    };
  }
  deskSeason.add({ants});
})();
