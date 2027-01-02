// Keep buttons mounted across snapshots so touch and keyboard focus survive.
export function crewControls(parent,crew,send){
  if(!parent)return
  let row=parent.querySelector('.crew-controls')
  if(!crew?.tools.length){row?.remove();return}
  const signature=crew.tools.map(t=>t[0]).join('/')
  if(row?.dataset.actions===signature)return
  row?.remove()
  row=document.createElement('div')
  row.className='crew-controls'
  row.dataset.actions=signature
  for(const [action,name] of crew.tools){
    const button=document.createElement('button')
    button.type='button'
    button.textContent=name
    button.onclick=()=>send(action)
    row.append(button)
  }
  parent.prepend(row)
}
