export async function transcribeWav(wav,language='en') {
  const res=await fetch('api/transcribe?language='+encodeURIComponent(language),{method:'POST',headers:{'Content-Type':'audio/wav'},body:wav,
    signal:AbortSignal.timeout(20000)});
  const payload=await res.json();
  if (!res.ok) throw Error(payload.detail || 'Speech was unclear. Try again.');
  return payload.text;
}

function encodePCM(chunks, rate) {
  const length=chunks.reduce((n,c)=>n+c.length,0), full=new Float32Array(length);
  let start=0; for(const part of chunks){full.set(part,start);start+=part.length;}
  const frames=Math.min(320000,Math.floor(length*16000/rate));
  const buffer=new ArrayBuffer(44+frames*2), v=new DataView(buffer);
  const tag=(offset,text)=>[...text].forEach((c,i)=>v.setUint8(offset+i,c.charCodeAt(0)));
  tag(0,'RIFF');v.setUint32(4,36+frames*2,true);tag(8,'WAVE');tag(12,'fmt ');
  v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);
  v.setUint32(24,16000,true);v.setUint32(28,32000,true);v.setUint16(32,2,true);
  v.setUint16(34,16,true);tag(36,'data');v.setUint32(40,frames*2,true);
  for(let i=0;i<frames;i++){
    const at=i*rate/16000, left=Math.floor(at), frac=at-left;
    const x=full[left]*(1-frac)+(full[Math.min(left+1,length-1)]??0)*frac;
    v.setInt16(44+2*i,Math.round(Math.max(-1,Math.min(1,x))*(x<0?32768:32767)),true);
  }
  return buffer;
}

export async function captureNote({onText,onError,language='en'}) {
  if(!navigator.mediaDevices?.getUserMedia)throw Error('Microphone access needs localhost or HTTPS.');
  const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true}});
  let context, source, processor, silence, finished=false, timer, heard=false, quiet=0;
  const chunks=[];
  function clean(){
    clearTimeout(timer);stream.getTracks().forEach(track=>track.stop());
    processor?.disconnect();source?.disconnect();silence?.disconnect();
    if(context && context.state!=='closed')void context.close();
  }
  async function finish(){
    if(finished)return;finished=true;
    const rate=context.sampleRate;clean();
    try{onText(await transcribeWav(encodePCM(chunks,rate),language));}
    catch(e){onError(e.message);}
  }
  try {
    context=new AudioContext();
    await context.audioWorklet.addModule(new URL('./mic-worklet.js',import.meta.url));
    await context.resume();
    source=context.createMediaStreamSource(stream);
    processor=new AudioWorkletNode(context,'wage-mic');
    silence=context.createGain();silence.gain.value=0;
    source.connect(processor).connect(silence).connect(context.destination);
    processor.port.onmessage=({data})=>{
      if(finished)return;chunks.push(data);
      let power=0;for(const v of data)power+=v*v;
      if(Math.sqrt(power/data.length)>0.018){heard=true;quiet=0;}else quiet+=data.length;
      if(heard && quiet>context.sampleRate*1.45)void finish();
    };
    timer=setTimeout(finish,19000);
    return {finish,cancel(){finished=true;clean();}};
  }catch(e){clean();throw e;}
}
