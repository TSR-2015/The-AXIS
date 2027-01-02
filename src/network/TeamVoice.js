// Opt-in browser audio only. Signaling stays in the current match.
// No external relay, recording, storage or implicit microphone access.
export function voiceControl(parent,send,match){
  let stream,closed=false
  const peers=new Map()
  const button=document.createElement('button')
  const mute=document.createElement('button')
  const status=document.createElement('span')
  status.setAttribute('role','status')
  button.textContent='Join voice'
  button.title='Allow microphone for team voice on this network'
  mute.textContent='Mute'
  mute.hidden=true
  parent.append(button,mute,status)
  const signal=(kind,to,description)=>send({type:'TEAM_VOICE',kind,to,description,match})
  function remove(n){
    const peer=peers.get(n)
    if(!peer)return
    peer.pc.close()
    peer.audio.remove()
    peers.delete(n)
  }
  function stop(){
    if(stream)signal('leave')
    stream?.getTracks().forEach(t=>t.stop())
    stream=null
    for(const n of peers.keys())remove(n)
    button.textContent='Join voice'
    mute.hidden=true
    status.textContent=''
  }
  button.onclick=async()=>{
    if(stream)return stop()
    button.disabled=true
    try{
      if(!window.RTCPeerConnection)throw Error()
      const mic=await navigator.mediaDevices.getUserMedia({audio:true,video:false})
      if(closed){mic.getTracks().forEach(t=>t.stop());return}
      stream=mic
      mute.hidden=false
      mute.textContent='Mute'
      button.textContent='Leave voice'
      status.textContent='Mic on'
      signal('join')
    }catch{status.textContent='Voice unavailable · use Ping'}
    finally{button.disabled=false}
  }
  mute.onclick=()=>{
    const track=stream?.getAudioTracks()[0]
    if(!track)return
    track.enabled=!track.enabled
    mute.textContent=track.enabled?'Mute':'Unmute'
    status.textContent=track.enabled?'Mic on':'Muted'
  }
  async function receive({kind,from,description}){
    if(!stream||closed)return
    if(kind==='leave')return remove(from)
    try{
      if(kind==='answer'){
        await peers.get(from)?.pc.setRemoteDescription(description)
        return
      }
      remove(from)
      const pc=new RTCPeerConnection({iceServers:[]})
      const audio=new Audio()
      peers.set(from,{pc,audio})
      pc.ontrack=e=>{audio.srcObject=e.streams[0];audio.play().catch(()=>{status.textContent='Audio blocked · use Ping'})}
      pc.onconnectionstatechange=()=>{if(pc.connectionState==='failed')status.textContent='No voice link · use Ping'}
      pc.onicecandidate=e=>{
        if(!e.candidate&&stream&&!closed&&peers.get(from)?.pc===pc)
          signal(pc.localDescription.type,from,pc.localDescription.toJSON())
      }
      for(const track of stream.getTracks())pc.addTrack(track,stream)
      if(kind==='offer')await pc.setRemoteDescription(description)
      await pc.setLocalDescription()
    }catch{remove(from);status.textContent='Voice unavailable · use Ping'}
  }
  const dispose=()=>{
    stop();closed=true
    window.removeEventListener('pagehide',dispose)
    for(const el of [mute,button,status])el.remove()
  }
  window.addEventListener('pagehide',dispose)
  return {receive,dispose}
}
