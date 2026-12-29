const roverAwards=['First Tracks','Mars Explorer','Team Spirit','Sample Collector','Photographer','Martian Champion','Four-Way Champion'];
const quizAwards=['First Contact','Quick Thinker','Perfect Orbit','Streak Master','Podium Arrival','First Crown','King of All Quiz','Quiz Veteran','Ultimate Champion'];
export async function matchHistory(id) {
  const root=document.getElementById('tab-matches');
  const awards=document.getElementById('match-awards');
  root.textContent='Loading results…';
  awards.replaceChildren();
  try {
    const res=await fetch('/api/profile/'+encodeURIComponent(id));
    const {user={}}=await res.json();
    const {quizHistory:quizzes=[],roverHistory:races=[],quizBadges={},roverBadges={}}=user;
    const sum=(arr,key)=>arr.reduce((s,v)=>s+(Number(v[key])||0),0);
    const stats=(title,values)=>{
      const section=document.createElement('section');
      const heading=document.createElement('h2');
      heading.textContent=title;section.append(heading);
      const list=document.createElement('div');list.className='result-grid';
      for(const [label,value] of Object.entries(values)){
        const item=document.createElement('article'),number=document.createElement('strong');
        number.textContent=value;item.append(label,number);list.append(item);
      }
      section.append(list);root.append(section);
    };
    root.replaceChildren();
    stats('Mars rover',{Races:races.length,'Solo wins':races.filter(x=>x.win&&!x.team).length,'Team wins':races.filter(x=>x.win&&x.team).length,
      Photos:sum(races,'photos'),Samples:sum(races,'samples')});
    stats('K.O.A.Q.',{Quizzes:quizzes.length,Wins:sum(quizzes,'win'),Points:sum(quizzes,'score'),
      Accuracy:sum(quizzes,'total')?Math.round(100*sum(quizzes,'correct')/sum(quizzes,'total'))+'%':'—',
      'Best streak':Math.max(0,...quizzes.map(q=>q.best))});
    const all=[...quizzes,...races].sort((a,b)=>b.date-a.date);
    const title=document.createElement('h2');
    title.textContent=all.length?'Recent results':'No results yet';root.append(title);
    for(const match of all.slice(0,20)){
      const row=document.createElement('p');
      row.textContent=[new Date(match.date).toLocaleDateString(),match.title||match.team||'Individual','#'+match.rank,match.score+' pts'].join(' · ');
      root.append(row);
    }
    for(const key of [...roverAwards,...quizAwards]){
      const date=quizBadges[key]||roverBadges[key];
      const badge=document.createElement('article');
      badge.classList.toggle('earned',!!date);
      badge.textContent=(date?'★ ':'◇ ')+key;
      const status=document.createElement('strong');
      status.textContent=date?new Date(date).toLocaleDateString():'Locked';
      badge.append(status);awards.append(badge);
    }
    const earned=awards.querySelectorAll('.earned').length;
    const total=awards.childElementCount;
    document.getElementById('earned-count').textContent=earned+' of '+total+' earned';
    Object.assign(document.getElementById('earned-progress'),{max:total,value:earned});
    const filter=document.getElementById('award-filter');
    filter.onclick=e=>{
      if(!e.target.matches('button'))return;
      for(const btn of filter.children)btn.setAttribute('aria-pressed',btn===e.target);
      awards.dataset.filter=e.target.textContent;
      document.getElementById('earned-count').textContent=earned===0&&awards.dataset.filter==='Earned'?'No awards earned yet':earned+' of '+total+' earned';
    };
  } catch {root.textContent='Results unavailable. Reopen your profile when connected.'}
}
