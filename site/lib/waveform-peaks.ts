import type { TrackAnalysis } from "@/lib/loudness";
export type WaveformPeaks=Pick<TrackAnalysis,"waveform">;
export function peakColumns(wave:TrackAnalysis["waveform"],start:number,end:number,columns:number){
 const count=wave.minL.length,output=new Float32Array(columns*4);
 for(let x=0;x<columns;x++){
  const first=Math.max(0,Math.min(count-1,Math.floor((start+(end-start)*x/columns)*count)));
  const last=Math.max(first+1,Math.min(count,Math.ceil((start+(end-start)*(x+1)/columns)*count)));
  let minL=Infinity,maxL=-Infinity,minR=Infinity,maxR=-Infinity;
  for(let i=first;i<last;i++){minL=Math.min(minL,wave.minL[i]);maxL=Math.max(maxL,wave.maxL[i]);minR=Math.min(minR,wave.minR[i]);maxR=Math.max(maxR,wave.maxR[i]);}
  output[x*4]=minL;output[x*4+1]=maxL;output[x*4+2]=minR;output[x*4+3]=maxR;
 }
 return output;
}
/** RMS and clipping per pixel column, or null when the waveform holds peaks only. */
export function levelColumns(wave:TrackAnalysis["waveform"],start:number,end:number,columns:number){
 const {rmsL,rmsR,clip}=wave;if(!rmsL||!rmsR)return null;
 const count=rmsL.length,rms=new Float32Array(columns*2),clipped=new Uint8Array(columns);
 for(let x=0;x<columns;x++){
  const first=Math.max(0,Math.min(count-1,Math.floor((start+(end-start)*x/columns)*count)));
  const last=Math.max(first+1,Math.min(count,Math.ceil((start+(end-start)*(x+1)/columns)*count)));
  let left=0,right=0,flags=0;
  for(let i=first;i<last;i++){left+=rmsL[i]*rmsL[i];right+=rmsR[i]*rmsR[i];if(clip)flags|=clip[i];}
  rms[x*2]=Math.sqrt(left/(last-first));rms[x*2+1]=Math.sqrt(right/(last-first));clipped[x]=flags;
 }
 return{rms,clip:clipped};
}
export function decodePeakLevel(bytes:ArrayBuffer,binBytes:16|28=16):WaveformPeaks{
 if(!bytes.byteLength||bytes.byteLength%binBytes||bytes.byteLength>16_777_216)throw Error("Invalid waveform peak data");
 const data=new DataView(bytes),count=bytes.byteLength/binBytes,minL=new Float32Array(count),maxL=new Float32Array(count),minR=new Float32Array(count),maxR=new Float32Array(count);
 for(let i=0;i<count;i++){
  const at=i*binBytes;
  const l0=data.getFloat32(at,true),l1=data.getFloat32(at+4,true),r0=data.getFloat32(at+8,true),r1=data.getFloat32(at+12,true);
  if(!Number.isFinite(l0)||!Number.isFinite(l1)||!Number.isFinite(r0)||!Number.isFinite(r1))throw Error("Invalid waveform sample");
  minL[i]=l0;maxL[i]=l1;minR[i]=r0;maxR[i]=r1;
 }
 if(binBytes===16)return{waveform:{minL,maxL,minR,maxR}};
 const rmsL=new Float32Array(count),rmsR=new Float32Array(count),clip=new Uint8Array(count);
 for(let i=0;i<count;i++){
  const left=data.getFloat32(i*28+16,true),right=data.getFloat32(i*28+20,true),flags=data.getFloat32(i*28+24,true);
  if(!Number.isFinite(left)||left<0||!Number.isFinite(right)||right<0||!Number.isInteger(flags)||flags<0||flags>3)throw Error("Invalid waveform level");
  rmsL[i]=left;rmsR[i]=right;clip[i]=flags;
 }
 return{waveform:{minL,maxL,minR,maxR,rmsL,rmsR,clip}};
}
export function waveformRecordingId(url:string){
 const match=/^\/(?:api\/listening-audio|__local-listening-pool)\/([a-zA-Z0-9_-]+)$/.exec(url);
 if(match)return match[1];
 const shantae=/^\/music\/shantae\/([a-zA-Z0-9_-]+)\.[a-zA-Z0-9]+$/.exec(url);
 return shantae?"shantae-"+shantae[1]:null;
}
