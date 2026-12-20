#!/usr/bin/env python3
"""Build peak-preserving multiresolution waveform assets from unchanged protected recordings.
Generated files remain outside Git. No network, database or audio rewriting.

Format version 2 stores seven little-endian floats per bin: low and high peak for the
left and right channel, RMS for each channel, and clipping flags (1 left, 2 right).
A bin is marked clipped when a decoded sample exceeds full scale, or when three or
more consecutive samples of a channel sit at full scale (a flattened peak). A single
full-scale sample is a normal loud peak and is not marked.
"""
import concurrent.futures,hashlib,json,math,subprocess,tempfile
from pathlib import Path
import numpy as np
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'artifacts/waveform-peaks/public/__waveform-peaks'
BLOCK=64
COLUMNS=7
FULL_SCALE=.9999
MAX_BINS=524288
MAX_ASSET_BYTES=16_777_216

def reduce_peaks(peaks,group,last_bin_weight=1):
    count=len(peaks); padded=math.ceil(count/group)*group
    lows=np.full((padded,2),np.inf,dtype='<f4'); highs=np.full((padded,2),-np.inf,dtype='<f4')
    lows[:count]=peaks[:,[0,2]];highs[:count]=peaks[:,[1,3]]
    low=lows.reshape(-1,group,2).min(axis=1);high=highs.reshape(-1,group,2).max(axis=1)
    base=np.column_stack((low[:,0],high[:,0],low[:,1],high[:,1]))
    if peaks.shape[1]==4:return base.astype('<f4')
    squares=np.zeros((padded,2));squares[:count]=peaks[:,4:6].astype('f8')**2
    present=np.zeros(padded);present[:count]=1
    present[count-1]=last_bin_weight;squares[count-1]*=last_bin_weight
    rms=np.sqrt(squares.reshape(-1,group,2).sum(axis=1)/present.reshape(-1,group).sum(axis=1)[:,None])
    flags=np.zeros(padded,dtype='u1');flags[:count]=peaks[:,6].astype('u1')
    clip=np.bitwise_or.reduce(flags.reshape(-1,group),axis=1)
    return np.column_stack((base,rms,clip)).astype('<f4')

def measure(samples,before=None,after=None):
    """samples: (bins, frames per bin, 2) float32. Returns (bins, 7)."""
    low=samples.min(axis=1);high=samples.max(axis=1)
    rms=np.sqrt((samples.astype('f8')**2).mean(axis=1))
    level=np.abs(samples).reshape(-1,2)
    preceding=0 if before is None else len(before)
    hot=level>=FULL_SCALE
    if before is not None:hot=np.concatenate((np.abs(before)>=FULL_SCALE,hot))
    if after is not None:hot=np.concatenate((hot,np.abs(after)>=FULL_SCALE))
    flat=np.zeros_like(hot)
    if len(hot)>=3:
        run=hot[:-2]&hot[1:-1]&hot[2:];flat[:-2]|=run;flat[1:-1]|=run;flat[2:]|=run
    clipped=(flat[preceding:preceding+len(level)]|(level>1)).reshape(samples.shape).any(axis=1)
    return np.column_stack((low[:,0],high[:,0],low[:,1],high[:,1],rms[:,0],rms[:,1],clipped[:,0]+2*clipped[:,1]))

def fits_asset(count):
    total=count
    while count>512:
        count=math.ceil(count/4)
        total+=count
    return total*COLUMNS*4+1024<=MAX_ASSET_BYTES

def write_peaks(target,fine,metadata):
    frames=metadata['frames'];bin_width=metadata['samplesPerFinestBin']
    def reduce_level(level,group,width):
        tail_weight=(frames-(len(level)-1)*width)/width
        return reduce_peaks(level,group,tail_weight)
    while len(fine)>MAX_BINS or not fits_asset(len(fine)):
        fine=reduce_level(fine,2,bin_width);bin_width*=2
    metadata['samplesPerFinestBin']=bin_width
    levels=[fine]
    while len(levels[-1])>512:
        levels.append(reduce_level(levels[-1],4,bin_width));bin_width*=4
    offset=1024;entries=[]
    for level in reversed(levels):
        entries.append({'offset':offset,'count':len(level),'bytes':level.nbytes});offset+=level.nbytes
    metadata['levels']=entries
    header=json.dumps(metadata,separators=(',',':')).encode()
    if len(header)>1024:raise ValueError('Peak header overflow')
    OUT.mkdir(parents=True,exist_ok=True);temp=target.with_suffix('.tmp')
    with temp.open('wb') as stream:
        stream.write(header.ljust(1024,b' '))
        for level in reversed(levels):stream.write(level.tobytes())
    temp.replace(target)

def prepare(item):
    key,asset=item;target=OUT/(asset['sha256']+'.bin')
    if target.exists():
        with target.open('rb') as stream:
            metadata=json.loads(stream.read(1024));level=metadata['levels'][-1]
            current=(metadata.get('version')==2 and metadata.get('binBytes')==COLUMNS*4
                     and metadata.get('sourceSha256')==asset['sha256'])
            size=target.stat().st_size
            if current and level['count']<=MAX_BINS and size==level['offset']+level['bytes']<=MAX_ASSET_BYTES:
                return size
        # Version 1 files lack RMS and clipping. Regenerate stale or oversized files from the original.
    digest=hashlib.sha256()
    with tempfile.TemporaryDirectory(prefix='waveform-source-') as folder:
        source=Path(folder)/'source.audio'
        with source.open('wb') as stream:
            for part in asset['parts']:
                data=(ROOT/'public'/part['path'].lstrip('/')).read_bytes()
                if len(data)!=part['bytes']:raise ValueError('Incomplete protected source')
                digest.update(data);stream.write(data)
        if digest.hexdigest()!=asset['sha256']:raise ValueError('Protected source hash mismatch')
        info=json.loads(subprocess.check_output(['ffprobe','-v','error','-select_streams','a:0','-show_entries','stream=sample_rate,channels','-of','json',str(source)]))['streams'][0]
        if info['channels']!=2:raise ValueError('Stereo source required')
        rate=int(info['sample_rate']);chunks=[];frames=0;pending=b'';before=None
        process=subprocess.Popen(['ffmpeg','-v','error','-i',str(source),'-map','0:a:0','-f','f32le','-acodec','pcm_f32le','pipe:1'],stdout=subprocess.PIPE,stderr=subprocess.PIPE)
        while True:
            data=process.stdout.read(BLOCK*8*4096)
            pending+=data
            # Keep two frames of lookahead so flat peaks spanning reads mark both sides.
            available=max(0,len(pending)-16) if data else len(pending)
            size=available//(BLOCK*8)*(BLOCK*8)
            if size:
                samples=np.frombuffer(pending[:size],dtype='<f4').reshape(-1,BLOCK,2)
                after=np.frombuffer(pending[size:size+16],dtype='<f4').reshape(-1,2)
                chunks.append(measure(samples,before,after))
                before=samples[-1,-2:].copy()
                frames+=samples.shape[0]*BLOCK
                pending=pending[size:]
            if not data:break
        error=process.stderr.read();code=process.wait()
        if code:raise ValueError('Audio decode failed: '+key)
        if pending:
            samples=np.frombuffer(pending,dtype='<f4').reshape(1,-1,2);frames+=samples.shape[1]
            chunks.append(measure(samples,before))
        fine=np.concatenate(chunks).astype('<f4')
        metadata={'version':2,'binBytes':COLUMNS*4,'sourceSha256':asset['sha256'],'sampleRate':rate,'frames':frames,'samplesPerFinestBin':BLOCK}
        write_peaks(target,fine,metadata)
    return target.stat().st_size

if __name__=='__main__':
    manifest=json.loads((ROOT/'site/data/listening-pool-audio-manifest.json').read_text())
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:sizes=list(pool.map(prepare,manifest.items()))
    print(json.dumps({'recordings':len(sizes),'bytes':sum(sizes),'samplesPerFinestBin':BLOCK,'audioUnchanged':True}))
