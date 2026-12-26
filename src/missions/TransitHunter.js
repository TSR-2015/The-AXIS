import { createScope, inTransit } from '../scene/TransitScope.js';

const systems = ['Ember', 'Solace', 'Vesper'];
const colors = ['#ff8d43','#ffcc6e','#61b8ff'];
const periods = [3,4,5,6,7,8];

function chart(days, color) {
  const points = Array.from({length:241}, (_,i) => {
    const dip = days.some(d => Math.abs(d-i/10)<.3);
    return i*1.5+','+(12+Math.random()*3+(dip?30:0));
  });
  return `<svg viewBox="0 0 360 54" aria-hidden="true">
    <path d="M0 27H360 M90 0V54 M180 0V54 M270 0V54" stroke="#ffffff20"/>
    <polygon points="0,54 ${points.join(' ')} 360,54" fill="${color}" opacity=".11"/>
    <polyline fill="none" stroke="${color}" stroke-width="2" points="${points.join(' ')}"/>
    </svg>`;
}

export function startSurvey(root, exit, progress) {
  let round=0, mistakes=0, score=0, frame, started;
  root.innerHTML=`<div class="survey">
    <header><button data-exit>‹ Missions</button><b>06 &nbsp; / &nbsp; TRANSIT HUNTER</b><span></span></header>
    <main><canvas width="840" height="560" aria-label="Telescope field of view"></canvas>
    <section><small></small><h2></h2><p></p><div class="choices"></div><output role="status"></output></section></main>
  </div>`;
  const find = selector => root.querySelector(selector);
  const canvas=find('canvas');
  const choices=find('.choices'), feedback=find('output');
  find('[data-exit]').onclick=exit;

  function stage(title, hint) {
    find('header span').textContent=score.toLocaleString()+' pts';
    find('small').textContent='SYSTEM 0'+(round+1)+' / 03   ·   '+systems[round].toUpperCase();
    find('h2').textContent=title;
    find('p').textContent=hint;
    choices.replaceChildren();
    find('section').scrollTop=0;
    feedback.textContent='';
  }
  function action(content,callback) {
    const button=document.createElement('button');
    button.innerHTML=content;
    button.onclick=()=>callback(button);
    choices.append(button);
  }
  function miss(button,message) {
    mistakes++;
    if(button) button.disabled=true;
    feedback.textContent=message;
  }
  function survey() {
    if(!round) started=performance.now();
    const period=periods[Math.floor(Math.random()*periods.length)];
    const offset=1+Math.floor(Math.random()*4);
    const days=[offset,offset+period,offset+period*2];
    const target=Math.floor(Math.random()*3);
    const color=colors[round], render=createScope(canvas,round,color);
    root.style.setProperty('--star', color);
    let observing=false, phase=0, captured=false, last=performance.now();
    function paint(now) {
      if(observing) phase=(phase+Math.min(100,now-last)/(5900-round*1050))%1;
      last=now;
      const ready=render(now,phase,observing,captured);
      if(observing) choices.firstElementChild.classList.toggle('ready',ready);
      if(!captured) frame=requestAnimationFrame(paint);
    }
    paint(last);
    stage('Find the signal','Select the star with three evenly spaced dips in brightness. Each graph covers 24 days.');
    const noise=[[2,5,17],[4,15]];
    for(let i=0;i<3;i++){
      const dips=i===target?days:noise.pop();
      action('<b>'+systems[round]+' '+String.fromCharCode(65+i)+'</b>'+chart(dips,color),button=>{
        if(i!==target) return miss(button,'The dips are irregular or incomplete. Compare the gaps.');
        stage('Capture the transit','Take an exposure when the reticle turns green and the planet is fully inside the star. The crossing repeats.');
        observing=true;
        action('Take exposure',()=>{
          if(!inTransit(phase,round))
            return miss(null,'Outside the disk. Wait for the next crossing.');
          captured=true;
          observing=false;
          cancelAnimationFrame(frame);
          render(last,phase,false,true);
          stage('Measure the orbit','Dips on days '+days.join(', ')+'. How many days pass between consecutive dips?');
          choices.insertAdjacentHTML('beforeend',chart(days,color));
          const answers=[period,period+2,period-1].sort((a,b)=>a-b);
          // Rotate the options so position alone cannot identify the period.
          answers.push(...answers.splice(0,Math.floor(Math.random()*3)));
          for(const answer of answers) action(answer+' days',option=>{
            if(answer!==period) return miss(option,'Subtract the first observation day from the second.');
            score+=Math.max(500,2000-mistakes*200);
            mistakes=0;
            const final=round===2;
            stage(final?'Survey complete':'Planet detected',systems[round]+' b crosses its star every '+period+' days. '+(final?'Three planets confirmed.':'Your next target has a faster crossing.'));
            if(final) {
              const elapsed=(performance.now()-started)/1000;
              const time=String(Math.floor(elapsed/60)).padStart(2,'0')+':'+(elapsed%60).toFixed(2).padStart(5,'0');
              progress.completeMission('mission_6',score,score>=5400?3:score>=3900?2:1,time);
              action('View missions',exit);
              action('Survey again',()=>{round=score=0;survey()});
            } else action('Next system',()=>{round++;survey()});
          });
        });
      });
      choices.lastChild.setAttribute('aria-label',choices.lastChild.textContent.trim()+' · Dips on days '+dips.join(', '));
    }
  }
  survey();
  return ()=>{cancelAnimationFrame(frame);root.replaceChildren()};
}
