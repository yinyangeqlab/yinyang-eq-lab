import importlib.util
from pathlib import Path
import numpy as np
spec=importlib.util.spec_from_file_location('peaks',Path('scripts/prepare-waveform-peaks.py'));module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
peaks=np.zeros((65,4),dtype='<f4');peaks[3,1]=.999999;peaks[64,2]=-.987654
for group in [2,4,16,128]:
 reduced=module.reduce_peaks(peaks,group)
 assert reduced[:,1].max()==peaks[3,1]
 assert reduced[:,2].min()==peaks[64,2]
 assert np.isfinite(reduced).all()
 reduced=module.reduce_peaks(reduced,4)
 assert reduced[:,1].max()==peaks[3,1] and reduced[:,2].min()==peaks[64,2]
# Version 2: RMS combines by energy, clipping flags combine by OR, peaks stay exact.
v2=np.zeros((65,7),dtype='<f4');v2[:,4]=.5;v2[:,5]=.25;v2[3,1]=.999999;v2[10,6]=1;v2[64,6]=2
for group in [2,4,16,128]:
 reduced=module.reduce_peaks(v2,group)
 assert reduced.shape[1]==7 and reduced[:,1].max()==v2[3,1]
 assert np.allclose(reduced[:,4],.5) and np.allclose(reduced[:,5],.25),'RMS of a steady level is unchanged by reduction'
 assert int(np.bitwise_or.reduce(reduced[:,6].astype('u1')))==3,'Clipping in any bin survives every level'
mixed=np.zeros((2,7),dtype='<f4');mixed[0,4]=1;assert abs(module.reduce_peaks(mixed,2)[0,4]-np.sqrt(.5))<1e-6,'RMS combines by energy, not by averaging levels'
# Clipping rule: one full-scale sample is a loud peak; three in a row, or a sample beyond full scale, is clipping.
def frames(left):
 block=np.zeros((1,64,2),dtype='<f4');block[0,:len(left),0]=left;return module.measure(block)[0]
assert frames([1.0])[6]==0,'A single full-scale sample is not clipping'
assert frames([1.0,1.0])[6]==0,'Two full-scale samples are not clipping'
assert frames([1.0,-1.0,1.0])[6]==1,'Three consecutive full-scale samples clip the left channel'
assert frames([0,1.02])[6]==1,'A sample beyond full scale clips'
steady=np.full((1,64,2),.5,dtype='<f4');row=module.measure(steady)[0];assert abs(row[4]-.5)<1e-6 and abs(row[5]-.5)<1e-6 and row[6]==0
print('PASS version 2 levels: RMS by energy, clipping flags survive reduction, single full-scale peaks are not clipping.')
print('PASS native-float waveform pyramid: positive/negative single-bin peaks, incomplete final bucket and multiple resolution levels preserve extrema exactly.')

# A flattened peak spanning two decoder reads marks both sides of the boundary.
before=np.zeros((64,2),dtype='<f4');after=before.copy()
before[-1:,0]=1;after[:2,0]=1
assert module.measure(before.reshape(1,64,2),after=after[:2])[0,6]==1
assert module.measure(after.reshape(1,64,2),before=before[-2:])[0,6]==1
assert abs(module.reduce_peaks(mixed,2,last_bin_weight=.25)[0,4]-np.sqrt(1/1.25))<1e-6
assert not module.fits_asset(524288) and module.fits_asset(262144)
print('PASS decoder read boundaries, partial-bin RMS weighting and v2 asset size limit.')
