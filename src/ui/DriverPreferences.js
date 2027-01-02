const commands = {KeyW:'Forward',ArrowDown:'Reverse',KeyA:'Left',KeyD:'Right',ShiftLeft:'Boost',Space:'Brake',KeyP:'Photo',KeyS:'Sample',KeyC:'Confirm'}
export const paints={Ceramic:0xf7edda,Ochre:0xd99743,Graphite:0x68727b,Glacier:0x98c3cc}
const original=Object.keys(commands)
const defaults=()=>({keys:original.slice(),paint:'Ceramic',contrast:false,accessible:false})
export const preferences=defaults()
try{
  const stored=JSON.parse(localStorage.getItem('axis.driver')||'null')
  if(stored&&Object.hasOwn(paints,stored.paint)&&stored.keys?.length===original.length&&
     original.every(k=>stored.keys.includes(k)))Object.assign(preferences,stored)
}catch{}
export function mappedKey(code){
  const index=preferences.keys.indexOf(code)
  return index>=0?original[index]:code
}
export function driverPreferences(){
  const root=document.querySelector('#driver-preferences')
  const save=()=>{
    document.body.classList.toggle('solid-instruments',!!preferences.contrast)
    try{localStorage.setItem('axis.driver',JSON.stringify(preferences))}catch{}
  }
  const label=(name,control)=>{
    const el=document.createElement('label')
    el.append(name,control);root.append(el);return control
  }
  const select=(name,options,value)=>{
    const el=label(name,document.createElement('select'))
    for(const option of options)el.add(new Option(option.replace(/^Key/,''),option))
    el.value=value
    return el
  }
  const paint=select('Local rover paint',Object.keys(paints),preferences.paint)
  paint.onchange=()=>{preferences.paint=paint.value;save()}
  for(const [key,title] of [['contrast','Solid instruments'],['accessible','Color-blind palette']]){
    const check=label(title,document.createElement('input'))
    check.type='checkbox';check.checked=preferences[key]
    check.onchange=()=>{preferences[key]=check.checked;save()}
  }
  const controls=original.map((key,index)=>{
    const input=select(commands[key],original,preferences.keys[index])
    input.onchange=()=>{
      const other=preferences.keys.indexOf(input.value)
      preferences.keys[other]=preferences.keys[index]
      controls[other].value=preferences.keys[index]
      preferences.keys[index]=input.value
      save()
    }
    return input
  })
  const reset=document.createElement('button')
  reset.textContent='Reset controls'
  reset.onclick=()=>{
    preferences.keys=original.slice()
    controls.forEach((el,i)=>el.value=original[i])
    save()
  }
  root.append(reset)
  save()
}
